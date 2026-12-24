import type { QualityPreset } from "./types/core.js";

export interface QualityPresetConfig {
  /** Internal canvas scale. The viewport stays at the requested output size. */
  resolutionScale: number;
  shadows: boolean;
  shadowMapSize: number;
  antialiasing: "none" | "smaa-low" | "smaa-high" | "smaa-ultra";
  ao: "none" | "half" | "full";
  bloom: boolean;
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
    colorGrading: true,
    ffmpegCrf: 14,
    ffmpegPreset: "slow",
  },
};

export function renderSize(width: number, height: number, quality: QualityPreset) {
  const scale = QUALITY_PRESETS[quality].resolutionScale;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
