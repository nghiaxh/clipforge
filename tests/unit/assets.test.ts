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

it("verifies real assets/manifest.json and validates generated asset quality", async () => {
  const assetsRoot = path.resolve("assets");
  const manager = new AssetManager(assetsRoot);
  const manifest = await manager.loadManifest();
  expect(manifest.assets.length).toBeGreaterThanOrEqual(29);

  const check = await manager.verifyAll();
  expect(check).toEqual({ ok: true, missing: [], mismatches: [] });

  for (const entry of manifest.assets) {
    const buf = await fs.readFile(manager.resolveFilePath(entry.id));
    if (entry.type === "glb") {
      expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
      expect(buf.readUInt32LE(4)).toBe(2);
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
        meshes: Array<{ primitives: Array<{ attributes: Record<string, number> }> }>;
      };
      for (const prim of gltf.meshes[0]!.primitives) {
        expect(prim.attributes.POSITION).toBeTypeOf("number");
        expect(prim.attributes.NORMAL).toBeTypeOf("number");
        expect(prim.attributes.TEXCOORD_0).toBeTypeOf("number");
      }
    } else if (entry.type === "hdri") {
      const header = buf.subarray(0, 96).toString("ascii");
      expect(header).toContain("#?RADIANCE");
      expect(header).toContain("FORMAT=32-bit_rle_rgbe");
      expect(header).toContain("-Y 512 +X 1024");
    } else if (entry.type === "texture") {
      expect(buf.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
      expect(buf.readUInt32BE(16)).toBe(512);
      expect(buf.readUInt32BE(20)).toBe(512);
    } else if (entry.type === "audio") {
      expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(buf.subarray(8, 12).toString("ascii")).toBe("WAVE");
      expect(buf.readUInt16LE(22)).toBe(2); // stereo
      expect(buf.readUInt32LE(24)).toBe(44100);
      expect(buf.readUInt16LE(34)).toBe(16);
    }
  }
});
