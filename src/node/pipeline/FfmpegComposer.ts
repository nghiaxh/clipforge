import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { QUALITY_PRESETS } from "../../shared/presets.js";
import type { QualityPreset } from "../../shared/types/core.js";
import { getFfmpegExecutable } from "./GpuDiagnostics.js";

export interface EncodeOptions {
  framesDir: string;
  outputPath: string;
  fps: number;
  quality: QualityPreset;
  signal?: AbortSignal;
}

export function buildFfmpegArgs(options: {
  inputPattern: string;
  outputPath: string;
  fps: number;
  quality: QualityPreset;
}): string[] {
  const preset = QUALITY_PRESETS[options.quality];
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-framerate",
    String(options.fps),
    "-i",
    options.inputPattern,
    "-c:v",
    "libx264",
    "-preset",
    preset.ffmpegPreset,
    "-crf",
    String(preset.ffmpegCrf),
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    options.outputPath,
  ];
}

export async function encodeImageSequenceToMp4(options: EncodeOptions): Promise<void> {
  await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
  const tempOutput = `${options.outputPath}.tmp.mp4`;
  const inputPattern = path.join(options.framesDir, "frame_%06d.png");

  const args = buildFfmpegArgs({
    inputPattern,
    outputPath: tempOutput,
    fps: options.fps,
    quality: options.quality,
  });

  const executable = getFfmpegExecutable();

  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, args, {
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
}
