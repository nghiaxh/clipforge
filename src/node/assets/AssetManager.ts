import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const AssetEntrySchema = z.object({
  id: z.string().min(1),
  type: z.enum(["glb", "texture", "hdri", "font", "image", "audio"]),
  path: z.string().min(1),
  license: z.string().min(1),
  author: z.string().min(1),
  sourceUrl: z.string().url().optional(),
  attribution: z.string().optional(),
  sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
});

export const AssetManifestSchema = z.object({
  schemaVersion: z.literal("1.0"),
  assets: z.array(AssetEntrySchema),
});

export type AssetEntry = z.infer<typeof AssetEntrySchema>;
export type AssetManifest = z.infer<typeof AssetManifestSchema>;

export class AssetManager {
  private readonly assetsRoot: string;
  private readonly entries = new Map<string, AssetEntry>();

  constructor(assetsRoot = path.resolve("assets")) {
    this.assetsRoot = path.resolve(assetsRoot);
  }

  async loadManifest(): Promise<AssetManifest> {
    const manifestPath = path.join(this.assetsRoot, "manifest.json");
    const raw = await fs.readFile(manifestPath, "utf8");
    const parsed = AssetManifestSchema.parse(JSON.parse(raw));
    this.entries.clear();
    for (const entry of parsed.assets) {
      this.entries.set(entry.id, entry);
    }
    return parsed;
  }

  get(id: string): AssetEntry | undefined {
    return this.entries.get(id);
  }

  list(): AssetEntry[] {
    return Array.from(this.entries.values());
  }

  resolveFilePath(idOrPath: string): string {
    const entry = this.entries.get(idOrPath);
    const rel = entry ? entry.path : idOrPath;
    const resolved = path.resolve(this.assetsRoot, rel);
    if (resolved !== this.assetsRoot && !resolved.startsWith(this.assetsRoot + path.sep)) {
      throw new Error(`Asset path escapes assets root: ${idOrPath}`);
    }
    return resolved;
  }

  async verifyAll(): Promise<{ ok: boolean; missing: string[]; mismatches: string[] }> {
    const mismatches: string[] = [];
    const missing: string[] = [];
    for (const entry of this.entries.values()) {
      const fullPath = this.resolveFilePath(entry.id);
      try {
        if (!entry.sha256) {
          await fs.access(fullPath);
          continue;
        }
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(fullPath)) hash.update(chunk);
        if (hash.digest("hex") !== entry.sha256.toLowerCase()) {
          mismatches.push(`${entry.id} (${entry.path})`);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        missing.push(`${entry.id} (${entry.path})`);
      }
    }
    return { ok: missing.length === 0 && mismatches.length === 0, missing, mismatches };
  }
}
