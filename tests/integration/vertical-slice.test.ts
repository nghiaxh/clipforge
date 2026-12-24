import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { parseSceneDefinition } from "../../src/shared/schema/scene.schema.js";
import { runRenderPipeline } from "../../src/node/pipeline/RenderPipeline.js";
import { startLocalServer } from "../../src/node/pipeline/LocalServer.js";
import { renderFramesInBrowser } from "../../src/node/pipeline/BrowserRenderer.js";

const execFileAsync = promisify(execFile);

describe("vertical slice (JSON -> MP4 + determinism)", () => {
  it("exports an overridden PNG sequence from the CLI", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "clipforge-cli-"));
    try {
      const output = path.join(dir, "frames");
      const { stdout } = await execFileAsync(process.execPath, [
        "dist/node/cli.js",
        "render",
        "scenes/hello-cube.json",
        "-o",
        output,
        "--format",
        "sequence",
        "--width",
        "320",
        "--height",
        "180",
        "--fps",
        "4",
        "--duration",
        "0.5",
        "--seed",
        "0",
        "-q",
        "preview",
      ]);
      expect(stdout).toContain("ETA");
      expect((await fs.readdir(output)).sort()).toEqual(["frame_000000.png", "frame_000001.png"]);
      const png = await fs.readFile(path.join(output, "frame_000000.png"));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([320, 180]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("renders a minimal JSON scene to a playable MP4", async () => {
    const raw = await fs.readFile(path.resolve("scenes/hello-cube.json"), "utf8");
    const scene = parseSceneDefinition(JSON.parse(raw));
    scene.assets.push({ id: "studio", type: "hdri", ref: "missing.hdr" });
    scene.render.hdriAssetId = "studio";
    scene.video.width = 320;
    scene.video.height = 180;
    scene.video.fps = 10;
    scene.video.durationSeconds = 0.5;
    scene.scenes[0]!.duration = 0.5;

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipforge-test-"));
    const outFile = path.join(tmpDir, "slice.mp4");

    try {
      const report = await runRenderPipeline({
        scene,
        outputPath: outFile,
        quality: "preview",
      });

      expect(report.warnings.join(" ")).toContain("HDRI studio (missing.hdr)");
      expect(report.totalFrames).toBe(5);
      expect(report.renderedFrames).toBe(5);

      const stat = await fs.stat(outFile);
      expect(stat.size).toBeGreaterThan(1000);

      const { stdout } = await execFileAsync("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_name,width,height,r_frame_rate,pix_fmt",
        "-of",
        "json",
        outFile,
      ]);
      const probe = JSON.parse(stdout) as {
        streams: Array<{
          codec_name: string;
          width: number;
          height: number;
          pix_fmt: string;
        }>;
      };
      expect(probe.streams[0]?.codec_name).toBe("h264");
      expect(probe.streams[0]?.width).toBe(320);
      expect(probe.streams[0]?.height).toBe(180);
      expect(probe.streams[0]?.pix_fmt).toBe("yuv420p");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("renders identical PNG frames across repeated runs", async () => {
    const raw = await fs.readFile(path.resolve("scenes/hello-cube.json"), "utf8");
    const scene = parseSceneDefinition(JSON.parse(raw));
    scene.video.width = 256;
    scene.video.height = 144;
    scene.video.fps = 10;
    scene.video.durationSeconds = 0.5;
    const first = scene.scenes[0]!;
    first.duration = 0.2;
    scene.scenes.push({
      ...first,
      id: "outro",
      startTime: 0.2,
      duration: 0.3,
      transitionIn: { type: "fade", duration: 0.2 },
      entities: [],
      animations: [],
      overlays: [],
    });

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipforge-det-"));
    const runA = path.join(tmpDir, "a");
    const runB = path.join(tmpDir, "b");
    const server = await startLocalServer({
      webRoot: path.resolve("dist/web"),
      assetsRoot: path.resolve("assets"),
    });

    try {
      await renderFramesInBrowser({
        serverUrl: server.url,
        scene,
        quality: "preview",
        framesDir: runA,
      });
      await renderFramesInBrowser({
        serverUrl: server.url,
        scene,
        quality: "preview",
        framesDir: runB,
      });

      const hashes: string[] = [];
      for (let i = 0; i < 5; i++) {
        const name = `frame_${String(i).padStart(6, "0")}.png`;
        const hashA = crypto
          .createHash("sha256")
          .update(await fs.readFile(path.join(runA, name)))
          .digest("hex");
        const hashB = crypto
          .createHash("sha256")
          .update(await fs.readFile(path.join(runB, name)))
          .digest("hex");
        expect(hashA).toBe(hashB);
        hashes.push(hashA);
      }
      expect(new Set(hashes.slice(1)).size).toBe(4);
    } finally {
      await server.close();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
