import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ItemSchema = z.object({
  name: z.string(),
  height: z.number().positive(),
  color: z.string().default("#38bdf8"),
});

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  spacing: z.number().positive().default(2.6),
  items: z
    .array(ItemSchema)
    .min(2)
    .default([
      { name: "Human (1.8m)", height: 1.8, color: "#38bdf8" },
      { name: "Bus (3.2m)", height: 3.2, color: "#22c55e" },
      { name: "Giraffe (5.5m)", height: 5.5, color: "#f59e0b" },
      { name: "House (8.5m)", height: 8.5, color: "#a855f7" },
    ]),
  seed: z.number().int().default(404),
});

export const sizeComparisonTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "size-comparison",
  name: "Object Size Comparison",
  category: "size-comparison",
  description:
    "Configurable objects arranged by height with animated camera dolly and measurements",
  paramsSchema: ParamsSchema,
  defaultParams: ParamsSchema.parse({}),
  presets: {
    "vertical-9x16": { width: 1080, height: 1920 },
    "landscape-16x9": { width: 1920, height: 1080 },
  },
  buildScene: (rawParams) => {
    const p = ParamsSchema.parse(rawParams);
    const entities = [
      { id: "grid", component: "environment.ground-grid", props: { size: 40, divisions: 40 } },
      ...p.items.map((item, i) => ({
        id: `obj-${i}`,
        geometry: { type: "box" as const, width: 1.1, height: item.height, depth: 1.1 },
        color: item.color,
        transform: {
          position: [i * p.spacing, item.height / 2, 0] as [number, number, number],
          rotation: [0, 0, 0] as [number, number, number],
          scale: [1, 1, 1] as [number, number, number],
        },
      })),
    ];

    const overlays = [
      {
        id: "title",
        space: "screen" as const,
        type: "title" as const,
        startTime: 0,
        position: { x: "50%", y: "9%" },
        props: { text: "Height Comparison" },
      },
      ...p.items.map((item, i) => ({
        id: `lbl-${i}`,
        space: "world" as const,
        type: "label" as const,
        startTime: 0,
        worldPosition: [i * p.spacing, item.height + 0.5, 0] as [number, number, number],
        props: { text: item.name },
      })),
    ];

    const lastX = (p.items.length - 1) * p.spacing;
    return parseSceneDefinition({
      schemaVersion: "1.0",
      metadata: { title: "Object Size Comparison", category: "size-comparison" },
      video: { width: p.width, height: p.height, fps: p.fps, durationSeconds: p.durationSeconds },
      seed: p.seed,
      render: {
        quality: "standard",
        background: "#0f172a",
        toneMapping: "aces",
        exposure: 1.05,
        shadows: true,
      },
      scenes: [
        {
          id: "main",
          startTime: 0,
          duration: p.durationSeconds,
          camera: { type: "perspective", fov: 42, position: [0, 3.2, 9.5], target: [0, 2.0, 0] },
          lights: [
            {
              id: "hemi",
              type: "hemisphere",
              skyColor: "#e0f2fe",
              groundColor: "#1e293b",
              intensity: 0.9,
            },
            {
              id: "sun",
              type: "directional",
              color: "#ffffff",
              intensity: 2.2,
              position: [8, 16, 10],
              castShadow: true,
            },
          ],
          entities,
          animations: [
            {
              target: "camera",
              property: "camera.position",
              keyframes: [
                { time: 0, value: [-1, 2.6, 8.5], ease: "power1.inOut" },
                { time: p.durationSeconds, value: [lastX + 1, 5.8, 13.5] },
              ],
            },
            {
              target: "camera",
              property: "camera.target",
              keyframes: [
                { time: 0, value: [0, 1.2, 0], ease: "power1.inOut" },
                { time: p.durationSeconds, value: [lastX, 4.0, 0] },
              ],
            },
          ],
          overlays,
        },
      ],
    });
  },
};
