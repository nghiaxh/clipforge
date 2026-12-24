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

  it("applies defaults for optional scene fields", () => {
    const scene = parseSceneDefinition({
      schemaVersion: "1.0",
      metadata: { title: "Defaults" },
      video: { durationSeconds: 2 },
      scenes: [{ id: "main", duration: 2 }],
    });

    expect(scene.video).toEqual({ width: 1920, height: 1080, fps: 30, durationSeconds: 2 });
    expect(scene.seed).toBe(42);
    expect(scene.render.quality).toBe("standard");
    expect(scene.render.toneMapping).toBe("aces");
    expect(scene.render.shadows).toBe(true);
    expect(scene.scenes[0]?.camera.type).toBe("perspective");
    expect(scene.scenes[0]?.startTime).toBe(0);
    expect(scene.scenes[0]?.entities).toEqual([]);
    expect(scene.scenes[0]?.overlays).toEqual([]);
    expect(scene.assets).toEqual([]);
    expect(scene.fragments).toEqual([]);
    expect(scene.captions).toEqual([]);
  });

  it("validates overlays, audio tracks, captions and multiple segments", () => {
    const scene = parseSceneDefinition({
      schemaVersion: "1.0",
      metadata: { title: "Rich scene", description: "All optional blocks", category: "demo" },
      video: { width: 1080, height: 1920, fps: 30, durationSeconds: 6 },
      render: {
        background: "#000000",
        toneMapping: "agx",
        exposure: 1.2,
        postprocessing: {
          ao: true,
          bloom: { enabled: true, intensity: 0.5, threshold: 0.8 },
          colorGrading: { contrast: 0.1, saturation: 0.2 },
        },
      },
      assets: [{ id: "audio.ambient-bed", type: "audio", ref: "bed.wav" }],
      audio: {
        tracks: [
          {
            id: "bgm",
            assetId: "audio.ambient-bed",
            startTime: 0.5,
            volume: 0.4,
            fadeIn: 0.5,
            fadeOut: 1,
          },
        ],
      },
      captions: [{ startTime: 0, endTime: 2, text: "Hello captions" }],
      scenes: [
        {
          id: "intro",
          duration: 2,
          transitionIn: { type: "fade", duration: 0.4 },
          effects: [{ id: "rain", component: "effects.rain-field", props: { count: 100 } }],
          overlays: [
            {
              id: "title",
              type: "title",
              space: "screen",
              startTime: 0,
              endTime: 2,
              position: { x: "50%", y: "10%" },
              props: { text: "Title" },
            },
          ],
        },
        { id: "outro", startTime: 2, duration: 4 },
      ],
    });

    expect(scene.scenes).toHaveLength(2);
    expect(scene.audio?.tracks[0]?.volume).toBe(0.4);
    expect(scene.captions[0]?.text).toBe("Hello captions");
    expect(scene.render.postprocessing?.bloom?.enabled).toBe(true);
  });

  it("rejects invalid video and scene constraints", () => {
    const base = {
      schemaVersion: "1.0",
      metadata: { title: "Bad" },
      video: { durationSeconds: 2 },
      scenes: [{ id: "s1", duration: 2 }],
    };

    expect(() => parseSceneDefinition({ ...base, video: { durationSeconds: 0 } })).toThrow(
      ZodError,
    );
    expect(() => parseSceneDefinition({ ...base, video: { fps: 0, durationSeconds: 2 } })).toThrow(
      ZodError,
    );
    expect(() => parseSceneDefinition({ ...base, scenes: [] })).toThrow(ZodError);
  });

  const repeated = { id: "a", type: "ambient" };
  const reversed = { startTime: 1, endTime: 1 };
  const track = { target: "a", property: "position", keyframes: [{ time: 0, value: 1 }] };
  it.each([
    ["captions", { captions: [{ ...reversed, text: "a" }] }, {}],
    ["overlay time", {}, { overlays: [{ ...reversed, type: "title", id: "o" }] }],
    ["entity ids", {}, { entities: [repeated, repeated] }],
    ["light ids", {}, { lights: [repeated, repeated] }],
    ["overlay ids", {}, { overlays: [1, 2].map(() => ({ id: "a", type: "title" })) }],
    ["material ids", { materials: [repeated, repeated] }, {}],
    ["material", {}, { entities: [{ id: "a", materialId: "bad" }] }],
    ["HDRI", { render: { hdriAssetId: "bad" } }, {}],
    ["audio", { audio: { tracks: [{ id: "a", assetId: "bad" }] } }, {}],
    ["target", {}, { animations: [{ ...track, property: "material.opacity" }] }],
    ["vector", {}, { animations: [track], entities: [repeated] }],
    ["visibility", {}, { animations: [{ ...track, property: "visible" }], entities: [repeated] }],
    [
      "scalar",
      {},
      {
        animations: [
          { ...track, property: "material.opacity", keyframes: [{ time: 0, value: true }] },
        ],
        entities: [repeated],
      },
    ],
  ])("rejects invalid %s", (_, root, segment) => {
    expect(() =>
      parseSceneDefinition({
        schemaVersion: "1.0",
        metadata: { title: "Test" },
        video: { durationSeconds: 2 },
        scenes: [{ id: "main", duration: 2, ...segment }],
        ...root,
      }),
    ).toThrow(ZodError);
  });

  it.each([
    [0.9, 1, "overlap"],
    [1, 2, "exceeds"],
  ] as const)("checks segment at %s", (startTime, duration, message) => {
    expect(() =>
      parseSceneDefinition({
        schemaVersion: "1.0",
        metadata: { title: "Timeline" },
        video: { durationSeconds: 2 },
        scenes: [
          { id: "a", duration: 1 },
          { id: "b", startTime, duration },
        ],
      }),
    ).toThrow(message);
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
