import path from "node:path";
import { ZodError } from "zod";
import {
  parseSceneDefinition,
  type SceneDefinition,
  formatZodError,
  QualityPresetSchema,
} from "../../shared/schema/scene.schema.js";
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
  captionMode?: RenderPipelineOptions["captionMode"];
  format?: RenderPipelineOptions["format"];
  overrides?: Partial<Record<"width" | "height" | "fps" | "duration" | "seed", string>>;
}

export function applyOverrides(
  scene: SceneDefinition,
  values: RenderCommandOptions["overrides"] = {},
) {
  const video = { ...scene.video };
  let seed = scene.seed;
  for (const [key, raw] of Object.entries(values)) {
    if (raw === undefined) continue;
    const value = Number(raw);
    if (!raw.trim() || !Number.isFinite(value)) throw new Error("Invalid --" + key);
    if (key === "seed") seed = value;
    if (key === "duration") video.durationSeconds = value;
    if (key === "width" || key === "height" || key === "fps") video[key] = value;
  }
  const scenes = scene.scenes
    .filter((s) => s.startTime < video.durationSeconds)
    .map((s) => {
      const duration = Math.min(s.duration, video.durationSeconds - s.startTime);
      return {
        ...s,
        duration,
        transitionIn: s.transitionIn && {
          ...s.transitionIn,
          duration: Math.min(duration, s.transitionIn.duration),
        },
      };
    });
  return parseSceneDefinition({ ...scene, video, seed, scenes });
}

export async function withCancellation(
  run: (signal: AbortSignal) => Promise<number>,
): Promise<number> {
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
  let scene: SceneDefinition;
  try {
    scene = applyOverrides(await loadAndValidateSceneFile(options.sceneFile), options.overrides);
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
      console.error(
        `Invalid --quality value "${options.quality}". Expected: preview|standard|high|cinematic`,
      );
      return 1;
    }
    quality = parsed.data;
  }

  const baseName = path.basename(options.sceneFile, path.extname(options.sceneFile));
  const outputPath =
    options.outputPath ??
    path.resolve("output", options.format === "sequence" ? baseName : baseName + ".mp4");

  try {
    console.log(`Rendering "${scene.metadata.title}" -> ${outputPath}`);
    let elapsed = 0;
    const report = await runRenderPipeline({
      scene,
      outputPath,
      quality,
      gpuBackend: options.gpuBackend,
      format: options.format,
      captionMode: options.captionMode,
      keepFrames: options.keepFrames,
      signal: options.signal,
      session: options.session,
      onProgress: (frameIndex, totalFrames, frameMs) => {
        elapsed += frameMs;
        const eta = Math.ceil(
          ((elapsed / (frameIndex + 1)) * (totalFrames - frameIndex - 1)) / 1000,
        );
        const pct = Math.round(((frameIndex + 1) / totalFrames) * 100);
        if (frameIndex === 0 || (frameIndex + 1) % 10 === 0 || frameIndex + 1 === totalFrames) {
          console.log(
            `  Frame ${frameIndex + 1}/${totalFrames} (${pct}%) - ${frameMs.toFixed(1)} ms ETA ${eta}s`,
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
