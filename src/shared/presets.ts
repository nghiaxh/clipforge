import type { QualityPreset } from "./types/core.js";

export interface QualityPresetConfig {
  /**
   * Planned internal render scale. The v0.1 renderer always renders at the
   * configured video width/height with pixel ratio 1.
   */
  resolutionScale: number;
  shadows: boolean;
  shadowMapSize: number;
  antialiasing: "none" | "smaa-low" | "smaa-high" | "smaa-ultra";
  ao: "none" | "half" | "full";
  bloom: boolean;
  /** Reserved: depth of field is not yet wired into the post-processing composer. */
  dof: boolean;
  colorGrading: boolean;
  ffmpegCrf: number;
  ffmpegPreset: "veryfast" | "medium" | "slow";
}

export const QUALITY_PRESETS: Record<QualityPreset, QualityPresetConfig> = {
  preview: {
    resolutionScale: 0.5,
    shadows: false,
    shadowMapSize: 512,
    antialiasing: "none",
    ao: "none",
    bloom: false,
    dof: false,
    colorGrading: false,
    ffmpegCrf: 26,
    ffmpegPreset: "veryfast",
  },
  standard: {
    resolutionScale: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    antialiasing: "smaa-low",
    ao: "none",
    bloom: false,
    dof: false,
    colorGrading: true,
    ffmpegCrf: 20,
    ffmpegPreset: "medium",
  },
  high: {
    resolutionScale: 1.0,
    shadows: true,
    shadowMapSize: 2048,
    antialiasing: "smaa-high",
    ao: "half",
    bloom: true,
    dof: false,
    colorGrading: true,
    ffmpegCrf: 17,
    ffmpegPreset: "slow",
  },
  cinematic: {
    resolutionScale: 1.25,
    shadows: true,
    shadowMapSize: 4096,
    antialiasing: "smaa-ultra",
    ao: "full",
    bloom: true,
    dof: true,
    colorGrading: true,
    ffmpegCrf: 14,
    ffmpegPreset: "slow",
  },
};
