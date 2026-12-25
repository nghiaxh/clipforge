import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { parseSceneDefinition, type SceneDefinition } from "../../shared/schema/scene.schema.js";
import type { QualityPreset, RenderReport } from "../../shared/types/core.js";
import { startLocalServer } from "./LocalServer.js";
import { renderFramesInBrowser } from "./BrowserRenderer.js";
import {
  encodeImageSequenceToMp4,
  type CaptionMode,
  type ResolvedAudioTrack,
} from "./FfmpegComposer.js";
import type { GpuBackendOption } from "./GpuDiagnostics.js";
import { AssetManager } from "../assets/AssetManager.js";

export interface RenderPipelineOptions {
  session?: {
    browser: import("playwright").Browser;
    server: Awaited<ReturnType<typeof startLocalServer>>;
  };
  scene: SceneDefinition;
  outputPath: string;
  quality?: QualityPreset;
  gpuBackend?: GpuBackendOption;
  format?: "mp4" | "sequence";
  captionMode?: CaptionMode;
  keepFrames?: boolean;
  webRoot?: string;
  assetsRoot?: string;
  onProgress?: (frameIndex: number, totalFrames: number, frameMs: number) => void;
  signal?: AbortSignal;
}

export async function runRenderPipeline(options: RenderPipelineOptions): Promise<RenderReport> {
  const startedAt = new Date();
  const startMs = performance.now();

  const scene = parseSceneDefinition(options.scene);
  const quality = options.quality ?? scene.render.quality;
  const projectRoot = process.cwd();
  const webRoot = options.webRoot ?? path.resolve(projectRoot, "dist/web");
  const assetsRoot = options.assetsRoot ?? path.resolve(projectRoot, "assets");

  try {
    await fs.access(path.join(webRoot, "index.html"));
  } catch {
    throw new Error(
      `Browser runtime bundle not found at ${webRoot}. Run "npm run build:web" first.`,
    );
  }

  const manifestPath = path.join(assetsRoot, "manifest.json");
  let hasManifest = false;
  try {
    await fs.access(manifestPath);
    hasManifest = true;
  } catch {
    hasManifest = false;
  }
  if (hasManifest) {
    const verifier = new AssetManager(assetsRoot);
    await verifier.loadManifest();
    const check = await verifier.verifyAll();
    if (!check.ok) {
      const details = [
        check.missing.length ? `missing: ${check.missing.join(", ")}` : "",
        check.mismatches.length ? `hash mismatch: ${check.mismatches.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      throw new Error(`Asset integrity check failed (${details}). Run "npm run assets:generate".`);
    }
  }

  const jobId = `job-${crypto.randomBytes(4).toString("hex")}`;
  const tmpRoot = path.resolve(projectRoot, ".clipforge-tmp", jobId);
  const framesDir = path.join(tmpRoot, "frames");
  const outputPath = path.resolve(options.outputPath);

  const server = options.session?.server ?? (await startLocalServer({ webRoot, assetsRoot }));

  try {
    const browserResult = await renderFramesInBrowser({
      browser: options.session?.browser,
      serverUrl: server.url,
      scene,
      quality,
      framesDir,
      gpuBackend: options.gpuBackend,
      onProgress: options.onProgress,
      signal: options.signal,
    });

    options.signal?.throwIfAborted();
    if (options.format === "sequence") {
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      await fs.mkdir(outputPath);
      for (const name of await fs.readdir(framesDir)) {
        options.signal?.throwIfAborted();
        await fs.copyFile(
          path.join(framesDir, name),
          path.join(outputPath, name),
          fs.constants.COPYFILE_EXCL,
        );
      }
    } else {
      const audioTracks: ResolvedAudioTrack[] = [];
      if (scene.audio?.tracks.length) {
        const assetManager = new AssetManager(assetsRoot);
        try {
          await assetManager.loadManifest();
        } catch {
          // Allow direct relative paths even if manifest.json is absent
        }
        for (const track of scene.audio.tracks) {
          const assetRef = scene.assets.find((a) => a.id === track.assetId);
          const ref = assetRef ? assetRef.ref : track.assetId;
          audioTracks.push({
            filePath: assetManager.resolveFilePath(ref),
            startTime: track.startTime,
            volume: track.volume,
            fadeIn: track.fadeIn,
            fadeOut: track.fadeOut,
          });
        }
      }

      await encodeImageSequenceToMp4({
        framesDir,
        outputPath,
        fps: scene.video.fps,
        durationSeconds: scene.video.durationSeconds,
        quality,
        audioTracks,
        captions: scene.captions,
        captionMode: options.captionMode,
        signal: options.signal,
      });
    }

    const finishedAt = new Date();
    const report: RenderReport = {
      jobId,
      sceneVersion: scene.schemaVersion,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: Math.round(performance.now() - startMs),
      resolution: { width: scene.video.width, height: scene.video.height },
      fps: scene.video.fps,
      totalFrames: browserResult.totalFrames,
      renderedFrames: browserResult.renderedFrames,
      skippedResumedFrames: browserResult.skippedResumedFrames,
      qualityPreset: quality,
      gpuInfo: browserResult.gpuInfo,
      outputPath,
      avgFrameMs: browserResult.avgFrameMs,
      warnings: browserResult.warnings,
    };

    const reportPath = `${outputPath}.report.json`;
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2), "utf8");
    return report;
  } finally {
    try {
      if (!options.session) await server.close();
    } finally {
      if (!options.keepFrames || options.signal?.aborted) {
        await fs.rm(tmpRoot, { recursive: true, force: true });
      }
    }
  }
}
