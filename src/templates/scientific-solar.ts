import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  orbitSpeedScale: z.number().positive().default(1.0),
  seed: z.number().int().default(303),
});

export const scientificSolarTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "scientific-solar",
  name: "Scientific Solar System",
  category: "scientific-visualization",
  description: "Procedural solar system with deterministic planetary orbits and labels",
  illustrative: true,
  paramsSchema: ParamsSchema,
  defaultParams: ParamsSchema.parse({}),
  presets: {
    "vertical-9x16": { width: 1080, height: 1920 },
    "landscape-16x9": { width: 1920, height: 1080 },
  },
  buildScene: (rawParams) => {
    const p = ParamsSchema.parse(rawParams);
    return parseSceneDefinition({
      schemaVersion: "1.0",
      metadata: { title: "Inner Solar System Orbits", category: "scientific-visualization" },
      video: { width: p.width, height: p.height, fps: p.fps, durationSeconds: p.durationSeconds },
      seed: p.seed,
      render: {
        quality: "standard",
        background: "#020617",
        toneMapping: "aces",
        exposure: 1.15,
        shadows: false,
      },
      scenes: [
        {
          id: "main",
          startTime: 0,
          duration: p.durationSeconds,
          camera: { type: "perspective", fov: 42, position: [0, 7.5, 9.5], target: [0, 0, 0] },
          lights: [
            { id: "ambient", type: "ambient", color: "#94a3b8", intensity: 0.45 },
            {
              id: "sun-light",
              type: "point",
              color: "#fef3c7",
              intensity: 40,
              distance: 30,
              position: [0, 0, 0],
              castShadow: false,
            },
          ],
          entities: [
            {
              id: "solar",
              component: "scientific.solar-system",
              props: { orbitSpeedScale: p.orbitSpeedScale },
            },
          ],
          animations: [
            {
              target: "camera",
              property: "camera.orbitAngle",
              keyframes: [
                { time: 0, value: 0, ease: "none" },
                { time: p.durationSeconds, value: 0.85 },
              ],
            },
          ],
          overlays: [
            {
              id: "title",
              space: "screen",
              type: "title",
              startTime: 0,
              position: { x: "50%", y: "9%" },
              props: { text: "Inner Solar System" },
            },
            {
              id: "lbl-sun",
              space: "world",
              type: "label",
              startTime: 0.2,
              worldPosition: [0, 1.2, 0],
              props: { text: "Sun (Illustrative Scale)" },
            },
          ],
        },
      ],
    });
  },
};
