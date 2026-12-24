import { expect, it } from "vitest";
import { renderSize, QUALITY_PRESETS } from "../../src/shared/presets.js";

it.each([
  ["preview", 160, 90, "none", "none"],
  ["standard", 320, 180, "smaa-low", "none"],
  ["high", 320, 180, "smaa-high", "half"],
  ["cinematic", 400, 225, "smaa-ultra", "full"],
] as const)(
  "scales the %s canvas and selects effects",
  (quality, width, height, antialiasing, ao) => {
    expect(renderSize(320, 180, quality)).toEqual({ width, height });
    expect(QUALITY_PRESETS[quality]).toMatchObject({ antialiasing, ao });
  },
);
