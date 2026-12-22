import type { SceneDefinition } from "../schema/scene.schema.js";

export type QualityPreset = "preview" | "standard" | "high" | "cinematic";

export interface FrameContext {
  frameIndex: number;
  totalFrames: number;
  fps: number;
  timeSeconds: number;
  progress: number;
  seed: number;
  width: number;
  height: number;
}

export interface EngineStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  frameRenderMs: number;
  shaderCompileMs: number;
}

export interface GpuInfo {
  vendor: string;
  renderer: string;
  backend: "hardware-gpu" | "swiftshader" | "unknown";
}

export interface RenderReport {
  jobId: string;
  sceneVersion: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  resolution: { width: number; height: number };
  fps: number;
  totalFrames: number;
  renderedFrames: number;
  skippedResumedFrames: number;
  qualityPreset: QualityPreset;
  gpuInfo: GpuInfo;
  outputPath: string;
  avgFrameMs: number;
  warnings: string[];
}

export interface ClipForgeBrowserAPI {
  loadScene(
    scene: SceneDefinition,
    options?: { quality?: QualityPreset },
  ): Promise<{
    totalFrames: number;
    shaderCompileMs: number;
    gpuInfo: GpuInfo;
  }>;
  renderFrame(frameIndex: number): Promise<EngineStats>;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __CLIPFORGE__?: ClipForgeBrowserAPI;
  }
}
