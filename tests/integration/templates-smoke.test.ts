import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getTemplateRegistry } from "../../src/templates/registry.js";
import { startLocalServer } from "../../src/node/pipeline/LocalServer.js";
import { renderFramesInBrowser } from "../../src/node/pipeline/BrowserRenderer.js";

describe("8 MVP templates smoke render", () => {
  it("renders frames cleanly for every registered template without browser errors", async () => {
    const registry = getTemplateRegistry();
    const templates = registry.list();
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipforge-tpl-"));
    const server = await startLocalServer({
      webRoot: path.resolve("dist/web"),
      assetsRoot: path.resolve("assets"),
    });

    try {
      for (const tpl of templates) {
        const scene = tpl.buildScene({
          ...tpl.defaultParams,
          width: 320,
          height: 180,
          fps: 4,
          durationSeconds: 0.5,
        });
        const outDir = path.join(tmpDir, tpl.id);
        const result = await renderFramesInBrowser({
          serverUrl: server.url,
          scene,
          quality: "preview",
          framesDir: outDir,
        });

        expect(result.totalFrames).toBe(2);
        expect(result.renderedFrames).toBe(2);
        const frame0 = await fs.stat(path.join(outDir, "frame_000000.png"));
        expect(frame0.size).toBeGreaterThan(500);
      }
    } finally {
      await server.close();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 180_000);
});
