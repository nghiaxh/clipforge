import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { parseSceneDefinition, type SceneDefinition } from "../../shared/schema/scene.schema.js";
import type { QualityPreset, RenderReport } from "../../shared/types/core.js";
import { startLocalServer } from "./LocalServer.js";
import { renderFramesInBrowser } from "./BrowserRenderer.js";
import { encodeImageSequenceToMp4 } from "./FfmpegComposer.js";
import type { GpuBackendOption } from "./GpuDiagnostics.js";

export interface RenderPipelineOptions {
  scene: SceneDefinition;
  outputPath: string;
  quality?: QualityPreset;
  gpuBackend?: GpuBackendOption;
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

  const jobId = `job-${crypto.randomBytes(4).toString("hex")}`;
  const tmpRoot = path.resolve(projectRoot, ".clipforge-tmp", jobId);
  const framesDir = path.join(tmpRoot, "frames");
  const outputPath = path.resolve(options.outputPath);

  const server = await startLocalServer({ webRoot, assetsRoot });

  try {
    const browserResult = await renderFramesInBrowser({
      serverUrl: server.url,
      scene,
      quality,
      framesDir,
      gpuBackend: options.gpuBackend,
      onProgress: options.onProgress,
      signal: options.signal,
    });

    await encodeImageSequenceToMp4({
      framesDir,
      outputPath,
      fps: scene.video.fps,
      quality,
      signal: options.signal,
    });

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
    await server.close();
    if (!options.keepFrames) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  }
}
