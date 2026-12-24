import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { AssetManager } from "../../src/node/assets/AssetManager.js";

it("distinguishes modified assets from missing files", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "clipforge-"));
  try {
    const file = path.join(root, "sample");
    const asset = {
      id: "logo",
      type: "image",
      path: "sample",
      license: "MIT",
      author: "test",
      sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    };
    await fs.writeFile(
      path.join(root, "manifest.json"),
      JSON.stringify({
        schemaVersion: "1.0",
        assets: [asset],
      }),
    );
    const manager = new AssetManager(root);
    await manager.loadManifest();
    await fs.writeFile(file, "abc");
    expect((await manager.verifyAll()).ok).toBe(true);
    await fs.writeFile(file, "abd");
    expect(await manager.verifyAll()).toEqual({
      ok: false,
      missing: [],
      mismatches: ["logo (sample)"],
    });
    await fs.unlink(file);
    expect(await manager.verifyAll()).toEqual({
      ok: false,
      missing: ["logo (sample)"],
      mismatches: [],
    });
  } finally {
    await fs.rm(root, { recursive: true });
  }
});
