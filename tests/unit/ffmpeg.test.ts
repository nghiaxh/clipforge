import { describe, expect, it } from "vitest";
import { buildFfmpegArgs } from "../../src/node/pipeline/FfmpegComposer.js";

describe("FfmpegComposer", () => {
  it("builds deterministic H.264 yuv420p arguments", () => {
    const args = buildFfmpegArgs({
      inputPattern: "frames/frame_%06d.png",
      outputPath: "output/test.mp4",
      fps: 30,
      quality: "standard",
    });

    expect(args).toContain("-framerate");
    expect(args[args.indexOf("-framerate") + 1]).toBe("30");
    expect(args).toContain("libx264");
    expect(args).toContain("yuv420p");
    expect(args[args.length - 1]).toBe("output/test.mp4");
  });
});
