import { describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { ZodError } from "zod";
import { formatZodError, parseSceneDefinition } from "../../src/shared/schema/scene.schema.js";

describe("scene.schema", () => {
  it("validates scenes/hello-cube.json", async () => {
    const raw = await fs.readFile(path.resolve("scenes/hello-cube.json"), "utf8");
    const parsed = parseSceneDefinition(JSON.parse(raw));
    expect(parsed.schemaVersion).toBe("1.0");
    expect(parsed.video.width).toBe(640);
    expect(parsed.video.fps).toBe(30);
    expect(parsed.scenes).toHaveLength(1);
  });

  it("rejects unsupported schemaVersion", () => {
    expect(() =>
      parseSceneDefinition({
        schemaVersion: "2.0",
        metadata: { title: "Bad" },
        video: { durationSeconds: 2 },
        scenes: [{ id: "s1", duration: 2 }],
      }),
    ).toThrow(ZodError);
  });

  it("formats validation errors cleanly", () => {
    try {
      parseSceneDefinition({ schemaVersion: "1.0", metadata: { title: "" } });
    } catch (err) {
      expect(err).toBeInstanceOf(ZodError);
      const formatted = formatZodError(err as ZodError);
      expect(formatted).toContain("metadata.title");
    }
  });
});
