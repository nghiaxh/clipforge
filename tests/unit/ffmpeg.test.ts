import { describe, expect, it } from "vitest";
import { buildFfmpegArgs, buildSrtContent } from "../../src/node/pipeline/FfmpegComposer.js";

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

  it("adds multi-track audio filter_complex and burn-in captions", () => {
    const args = buildFfmpegArgs({
      inputPattern: "frame_%06d.png",
      outputPath: "out.mp4",
      fps: 30,
      durationSeconds: 10,
      quality: "high",
      audioTracks: [
        { filePath: "bgm.wav", startTime: 0, volume: 0.3, fadeIn: 1, fadeOut: 1 },
        { filePath: "vo.wav", startTime: 0.5, volume: 1, fadeIn: 0, fadeOut: 0 },
      ],
      srtFileName: "captions.srt",
      captionMode: "burn-in",
    });

    expect(args).toContain("-filter_complex");
    expect(args).toContain("aac");
    expect(args).toContain("-vf");
    expect(args).toContain("subtitles=captions.srt");
  });

  it("omits captions when disabled", () => {
    const args = buildFfmpegArgs({
      inputPattern: "frame_%06d.png",
      outputPath: "out.mp4",
      fps: 30,
      quality: "preview",
      srtFileName: "captions.srt",
      captionMode: "none",
    });
    expect(args.join(" ")).not.toContain("captions.srt");
  });

  it("formats SRT timestamps accurately", () => {
    const srt = buildSrtContent([
      { startTime: 0.5, endTime: 3.25, text: "Hello ClipForge" },
    ]);
    expect(srt).toContain("00:00:00,500 --> 00:00:03,250");
    expect(srt).toContain("Hello ClipForge");
  });
});
