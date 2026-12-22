import fs from "node:fs/promises";
import path from "node:path";
import type { GpuBackendOption } from "../pipeline/GpuDiagnostics.js";
import { runRender } from "./render.js";

export async function runBatch(options: {
  scenesDir: string;
  outDir?: string;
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
  let failed = 0;

  for (const file of jsonFiles) {
    const fullIn = path.join(dir, file);
    const outName = `${path.basename(file, ".json")}.mp4`;
    const fullOut = path.join(outDir, outName);
    const code = await runRender({
      sceneFile: fullIn,
      outputPath: fullOut,
      quality: options.quality,
      gpuBackend: options.gpuBackend,
    });
    if (code !== 0) {
      failed += 1;
    }
  }

  console.log(`\nBatch complete: ${jsonFiles.length - failed}/${jsonFiles.length} succeeded.`);
  return failed === 0 ? 0 : 1;
}
