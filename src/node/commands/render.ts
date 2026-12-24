import path from "node:path";
import { ZodError } from "zod";
import { formatZodError, QualityPresetSchema } from "../../shared/schema/scene.schema.js";
import type { QualityPreset } from "../../shared/types/core.js";
import { runRenderPipeline, type RenderPipelineOptions } from "../pipeline/RenderPipeline.js";
import type { GpuBackendOption } from "../pipeline/GpuDiagnostics.js";
import { loadAndValidateSceneFile } from "./validate.js";

export interface RenderCommandOptions {
  session?: RenderPipelineOptions["session"];
  signal?: AbortSignal;
  sceneFile: string;
  outputPath?: string;
  quality?: string;
  gpuBackend?: GpuBackendOption;
  keepFrames?: boolean;
}

export async function withCancellation(run: (signal: AbortSignal) => Promise<number>): Promise<number> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  try {
    return await run(controller.signal);
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
  }
}

export async function runRender(options: RenderCommandOptions): Promise<number> {
  if (!options.signal) return withCancellation((signal) => runRender({ ...options, signal }));
  let scene;
  try {
    scene = await loadAndValidateSceneFile(options.sceneFile);
  } catch (err) {
    if (err instanceof ZodError) {
      console.error(`INVALID SCENE: ${options.sceneFile}\n${formatZodError(err)}`);
      return 1;
    }
    console.error(`ERROR loading scene: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }

  let quality: QualityPreset | undefined;
  if (options.quality) {
    const parsed = QualityPresetSchema.safeParse(options.quality);
    if (!parsed.success) {
      console.error(`Invalid --quality value "${options.quality}". Expected: preview|standard|high|cinematic`);
      return 1;
    }
    quality = parsed.data;
  }

  const baseName = path.basename(options.sceneFile, path.extname(options.sceneFile));
  const outputPath = options.outputPath ?? path.resolve("output", `${baseName}.mp4`);

  try {
    console.log(`Rendering "${scene.metadata.title}" -> ${outputPath}`);
    const report = await runRenderPipeline({
      scene,
      outputPath,
      quality,
      gpuBackend: options.gpuBackend,
      keepFrames: options.keepFrames,
      signal: options.signal,
      session: options.session,
      onProgress: (frameIndex, totalFrames, frameMs) => {
        const pct = Math.round(((frameIndex + 1) / totalFrames) * 100);
        if (frameIndex === 0 || (frameIndex + 1) % 10 === 0 || frameIndex + 1 === totalFrames) {
          console.log(
            `  Frame ${frameIndex + 1}/${totalFrames} (${pct}%) - ${frameMs.toFixed(1)} ms`,
          );
        }
      },
    });

    console.log(`\nDone in ${(report.durationMs / 1000).toFixed(2)}s`);
    console.log(`  Output: ${report.outputPath}`);
    console.log(`  GPU:    ${report.gpuInfo.renderer} (${report.gpuInfo.backend})`);
    console.log(`  Avg:    ${report.avgFrameMs} ms/frame`);
    if (report.warnings.length > 0) {
      console.log(`  Warnings:\n    - ${report.warnings.join("\n    - ")}`);
    }
    return 0;
  } catch (err) {
    console.error(`Render failed: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}
