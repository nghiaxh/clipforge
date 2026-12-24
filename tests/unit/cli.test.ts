import { expect, it } from "vitest";
import { applyOverrides } from "../../src/node/commands/render.js";
import { parseSceneDefinition } from "../../src/shared/schema/scene.schema.js";

it("validates draft settings and trims segments without changing the input", () => {
  const scene = parseSceneDefinition({
    schemaVersion: "1.0",
    metadata: { title: "Draft" },
    video: { durationSeconds: 2 },
    scenes: [
      { id: "a", duration: 1 },
      { id: "b", startTime: 1, duration: 1 },
    ],
  });
  const draft = applyOverrides(scene, {
    width: "320",
    height: "180",
    fps: "10",
    duration: "0.5",
    seed: "0",
  });
  expect(draft.video).toEqual({ width: 320, height: 180, fps: 10, durationSeconds: 0.5 });
  expect(draft.seed).toBe(0);
  expect(draft.scenes).toMatchObject([{ duration: 0.5 }]);
  expect(scene.scenes).toHaveLength(2);
  expect(() => applyOverrides(scene, { fps: "0" })).toThrow();
  expect(() => applyOverrides(scene, { width: "bad" })).toThrow("--width");
});
