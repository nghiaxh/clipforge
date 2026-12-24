import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { QUALITY_PRESETS } from "../../shared/presets.js";
import type { QualityPreset } from "../../shared/types/core.js";
import type { SceneDefinition } from "../../shared/schema/scene.schema.js";
import { getFfmpegExecutable } from "./GpuDiagnostics.js";

export interface ResolvedAudioTrack {
  filePath: string;
  startTime: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

export type CaptionMode = "burn-in" | "soft" | "none";

export interface EncodeOptions {
  framesDir: string;
  outputPath: string;
  fps: number;
  durationSeconds: number;
  quality: QualityPreset;
  audioTracks?: ResolvedAudioTrack[];
  captions?: SceneDefinition["captions"];
  captionMode?: CaptionMode;
  signal?: AbortSignal;
}

function formatSrtTime(seconds: number): string {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(msTotal / 3_600_000);
  const mins = Math.floor((msTotal % 3_600_000) / 60_000);
  const secs = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  return (
    `${String(hrs).padStart(2, "0")}:` +
    `${String(mins).padStart(2, "0")}:` +
    `${String(secs).padStart(2, "0")},` +
    `${String(ms).padStart(3, "0")}`
  );
}

export function buildSrtContent(captions: SceneDefinition["captions"]): string {
  return captions
    .map(
      (cap, idx) =>
        `${idx + 1}\n${formatSrtTime(cap.startTime)} --> ${formatSrtTime(cap.endTime)}\n${cap.text}\n`,
    )
    .join("\n");
}

export function buildFfmpegArgs(options: {
  inputPattern: string;
  outputPath: string;
  fps: number;
  durationSeconds?: number;
  quality: QualityPreset;
  audioTracks?: ResolvedAudioTrack[];
  srtFileName?: string;
  captionMode?: CaptionMode;
}): string[] {
  const preset = QUALITY_PRESETS[options.quality];
  const audioTracks = options.audioTracks ?? [];
  const captionMode = options.captionMode ?? "burn-in";
  const hasSrt = Boolean(options.srtFileName) && captionMode !== "none";

  const args: string[] = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-framerate",
    String(options.fps),
    "-i",
    options.inputPattern,
  ];

  for (const track of audioTracks) {
    args.push("-i", track.filePath);
  }

  let srtInputIndex = -1;
  if (hasSrt && captionMode === "soft" && options.srtFileName) {
    srtInputIndex = 1 + audioTracks.length;
    args.push("-i", options.srtFileName);
  }

  const filterParts: string[] = [];
  if (audioTracks.length > 0) {
    const labels: string[] = [];
    audioTracks.forEach((track, i) => {
      const idx = i + 1;
      const chain: string[] = [];
      if (track.startTime > 0) {
        const delayMs = Math.round(track.startTime * 1000);
        chain.push(`adelay=${delayMs}|${delayMs}`);
      }
      if (track.volume !== 1) {
        chain.push(`volume=${track.volume}`);
      }
      if (track.fadeIn > 0) {
        chain.push(`afade=t=in:st=${track.startTime}:d=${track.fadeIn}`);
      }
      if (track.fadeOut > 0 && options.durationSeconds) {
        const fadeStart = Math.max(0, options.durationSeconds - track.fadeOut);
        chain.push(`afade=t=out:st=${fadeStart}:d=${track.fadeOut}`);
      }
      const outLabel = `[a${i}]`;
      filterParts.push(`[${idx}:a]${chain.length > 0 ? chain.join(",") : "anull"}${outLabel}`);
      labels.push(outLabel);
    });

    if (labels.length === 1) {
      filterParts.push(`${labels[0]}anull[aout]`);
    } else {
      filterParts.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0[aout]`);
    }
  }

  if (filterParts.length > 0) {
    args.push("-filter_complex", filterParts.join(";"));
  }

  args.push("-map", "0:v:0");
  if (audioTracks.length > 0) {
    args.push("-map", "[aout]");
  }
  if (srtInputIndex >= 0) {
    args.push("-map", `${srtInputIndex}:0`);
  }

  if (hasSrt && captionMode === "burn-in" && options.srtFileName) {
    args.push("-vf", `subtitles=${options.srtFileName}`);
  }

  args.push(
    "-c:v",
    "libx264",
    "-preset",
    preset.ffmpegPreset,
    "-crf",
    String(preset.ffmpegCrf),
    "-pix_fmt",
    "yuv420p",
  );

  if (audioTracks.length > 0) {
    args.push("-c:a", "aac", "-b:a", "192k", "-shortest");
  }
  if (srtInputIndex >= 0) {
    args.push("-c:s", "mov_text");
  }

  args.push("-movflags", "+faststart", options.outputPath);
  return args;
}

export async function encodeImageSequenceToMp4(options: EncodeOptions): Promise<void> {
  await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
  const tempOutput = `${options.outputPath}.tmp.mp4`;
  const inputPattern = path.join(options.framesDir, "frame_%06d.png");

  let srtFileName: string | undefined;
  const captionMode = options.captionMode ?? "burn-in";
  if (options.captions && options.captions.length > 0 && captionMode !== "none") {
    srtFileName = "captions.srt";
    await fs.writeFile(
      path.join(options.framesDir, srtFileName),
      buildSrtContent(options.captions),
      "utf8",
    );
  }

  const args = buildFfmpegArgs({
    inputPattern,
    outputPath: tempOutput,
    fps: options.fps,
    durationSeconds: options.durationSeconds,
    quality: options.quality,
    audioTracks: options.audioTracks,
    srtFileName,
    captionMode,
  });

  const executable = getFfmpegExecutable();

  try {
    options.signal?.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const child = spawn(executable, args, {
        cwd: options.framesDir,
        stdio: ["ignore", "pipe", "pipe"],
      });

      let stderr = "";
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      const onAbort = () => {
        child.kill("SIGTERM");
      };
      options.signal?.addEventListener("abort", onAbort, { once: true });

      child.once("error", (err) => {
        options.signal?.removeEventListener("abort", onAbort);
        reject(new Error(`FFmpeg failed to start: ${err.message}`));
      });

      child.once("close", (code) => {
        options.signal?.removeEventListener("abort", onAbort);
        if (options.signal?.aborted) {
          reject(new Error("FFmpeg encoding aborted"));
          return;
        }
        if (code !== 0) {
          reject(new Error(`FFmpeg exited with code ${code}: ${stderr.trim()}`));
          return;
        }
        resolve();
      });
    });

    await fs.rename(tempOutput, options.outputPath);
  } catch (error) {
    await fs.rm(tempOutput, { force: true });
    throw error;
  }
}
