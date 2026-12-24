import fs from "node:fs/promises";
import path from "node:path";
import { getTemplateRegistry } from "../../templates/registry.js";

export async function runTemplates(args: string[]): Promise<number> {
  const registry = getTemplateRegistry();

  if (args[0] === "export") {
    const templateId = args[1];
    if (!templateId) {
      console.error("Usage: clipforge templates export <template-id> [output.json]");
      return 1;
    }
    const tpl = registry.get(templateId);
    if (!tpl) {
      console.error(`Unknown template: ${templateId}`);
      return 1;
    }
    const scene = tpl.buildScene(tpl.defaultParams);
    const outFile = args[2] ?? path.resolve("scenes", `${templateId}.json`);
    await fs.mkdir(path.dirname(outFile), { recursive: true });
    await fs.writeFile(outFile, JSON.stringify(scene, null, 2) + "\n", "utf8");
    console.log(`Exported template "${templateId}" -> ${outFile}`);
    return 0;
  }

  console.log("Available ClipForge Templates:\n");
  for (const tpl of registry.list()) {
    console.log(`  ${tpl.id.padEnd(24)} ${tpl.name} [${tpl.category}]`);
    console.log(`  ${"".padEnd(24)} ${tpl.description}`);
  }
  console.log(
    '\nTip: Run "clipforge templates export <id> [output.json]" to generate a scene JSON.',
  );
  return 0;
}
