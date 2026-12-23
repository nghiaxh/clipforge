import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getTemplateRegistry } from "../../src/templates/registry.js";
import { parseSceneDefinition } from "../../src/shared/schema/scene.schema.js";
import { AssetManager } from "../../src/node/assets/AssetManager.js";

describe("MVP templates & asset manifest", () => {
  it("registers all 8 MVP demonstration templates", () => {
    const registry = getTemplateRegistry();
    const list = registry.list();
    expect(list.length).toBeGreaterThanOrEqual(8);

    const expectedIds = [
      "architectural-cutaway",
      "mechanical-exploded",
      "scientific-solar",
      "size-comparison",
      "product-showcase",
      "data-visualization",
      "process-workflow",
      "construction-animation",
    ];
    for (const id of expectedIds) {
      expect(registry.get(id)).toBeDefined();
    }
  });

  it("generates Zod-valid scenes for all 8 templates and their presets", () => {
    const registry = getTemplateRegistry();
    for (const tpl of registry.list()) {
      const baseScene = tpl.buildScene(tpl.defaultParams);
      expect(() => parseSceneDefinition(baseScene)).not.toThrow();

      if (tpl.presets) {
        for (const presetParams of Object.values(tpl.presets)) {
          const merged = { ...tpl.defaultParams, ...presetParams };
          const presetScene = tpl.buildScene(merged);
          expect(() => parseSceneDefinition(presetScene)).not.toThrow();
        }
      }
    }
  });

  it("ships committed examples that match the default template output", async () => {
    const registry = getTemplateRegistry();
    for (const tpl of registry.list()) {
      const examplePath = path.resolve("examples", `${tpl.id}.json`);
      const raw = await fs.readFile(examplePath, "utf8");
      const example = parseSceneDefinition(JSON.parse(raw));
      const expected = parseSceneDefinition(tpl.buildScene(tpl.defaultParams));
      expect(example).toEqual(expected);
    }
  });

  it("verifies local assets/manifest.json entries exist on disk", async () => {
    const manager = new AssetManager();
    const manifest = await manager.loadManifest();
    expect(manifest.assets.length).toBeGreaterThanOrEqual(3);
    const check = await manager.verifyAll();
    expect(check.ok).toBe(true);
    expect(check.missing).toEqual([]);
  });
});
