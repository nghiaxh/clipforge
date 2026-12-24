import fs from "node:fs/promises";
import path from "node:path";
import type { GpuBackendOption } from "../pipeline/GpuDiagnostics.js";
import { launchBrowser } from "../pipeline/BrowserRenderer.js";
import { startLocalServer } from "../pipeline/LocalServer.js";
import { type RenderCommandOptions, runRender, withCancellation } from "./render.js";

export async function runBatch(options: {
  scenesDir: string;
  outDir?: string;
  keepFrames?: boolean;
  captionMode?: RenderCommandOptions["captionMode"];
  quality?: string;
  gpuBackend?: GpuBackendOption;
}): Promise<number> {
  const dir = path.resolve(options.scenesDir);
  const outDir = path.resolve(options.outDir ?? "output/batch");
  const entries = await fs.readdir(dir);
  const jsonFiles = entries.filter((f) => f.endsWith(".json")).sort();

  if (jsonFiles.length === 0) {
    console.log(`No .json scene files found in ${dir}`);
    return 0;
  }

  console.log(`Batch rendering ${jsonFiles.length} scenes from ${dir} -> ${outDir}\n`);
  return withCancellation(async (signal) => {
    const server = await startLocalServer({
      webRoot: path.resolve("dist/web"),
      assetsRoot: path.resolve("assets"),
    });
    try {
      const browser = await launchBrowser(options.gpuBackend);
      let succeeded = 0;
      try {
        for (const file of jsonFiles) {
          if (signal.aborted) break;
          const code = await runRender({
            sceneFile: path.join(dir, file),
            outputPath: path.join(outDir, path.basename(file, ".json") + ".mp4"),
            captionMode: options.captionMode,
            keepFrames: options.keepFrames,
            quality: options.quality,
            gpuBackend: options.gpuBackend,
            session: { browser, server },
            signal,
          });
          if (code === 0) succeeded++;
        }
      } finally {
        await browser.close();
      }
      console.log(`Batch complete: ${succeeded}/${jsonFiles.length} succeeded.`);
      return !signal.aborted && succeeded === jsonFiles.length ? 0 : 1;
    } finally {
      await server.close();
    }
  });
}
