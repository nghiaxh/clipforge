import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DETERMINISTIC_DIRS = ["src/engine", "src/components", "src/templates"];

async function collectTsFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectTsFiles(fullPath)));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("determinism guard", () => {
  it("forbids Math.random() in engine, components and templates", async () => {
    const files: string[] = [];
    for (const dir of DETERMINISTIC_DIRS) {
      files.push(...(await collectTsFiles(path.resolve(dir))));
    }

    expect(files.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const file of files) {
      const source = await fs.readFile(file, "utf8");
      if (/Math\.random\s*\(/.test(source)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
