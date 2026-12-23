import fs from "node:fs/promises";
import path from "node:path";
import { getTemplateRegistry } from "../src/templates/registry.js";

/**
 * Exports all built-in templates to `examples/<template-id>.json`.
 *
 * Usage:
 *   tsx scripts/export-examples.ts [--preset landscape-16x9|vertical-9x16] [outDir]
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let preset: string | undefined;
  let outDirArg: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--preset") {
      preset = args[i + 1];
      i += 1;
    } else if (arg) {
      outDirArg = arg;
    }
  }

  const registry = getTemplateRegistry();
  const templates = registry.list();
  if (templates.length === 0) {
    throw new Error("No templates registered");
  }

  if (preset) {
    const first = templates[0]!;
    if (!first.presets || !(preset in first.presets)) {
      const available = Object.keys(first.presets ?? {}).join(", ");
      throw new Error(`Unknown preset "${preset}". Available presets: ${available}`);
    }
  }

  const outDir = path.resolve(outDirArg ?? "examples");
  await fs.mkdir(outDir, { recursive: true });

  for (const tpl of templates) {
    const presetParams = preset ? (tpl.presets?.[preset] ?? {}) : {};
    const params = { ...tpl.defaultParams, ...presetParams };
    const scene = tpl.buildScene(params);
    const outFile = path.join(outDir, `${tpl.id}.json`);
    await fs.writeFile(outFile, `${JSON.stringify(scene, null, 2)}\n`, "utf8");
    console.log(`Exported ${tpl.id} -> ${path.relative(process.cwd(), outFile)}`);
  }

  console.log(`\nExported ${templates.length} example scenes to ${outDir}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
