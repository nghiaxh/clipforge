import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  floors: z.number().int().min(1).max(6).default(3),
  accentColor: z.string().default("#38bdf8"),
  seed: z.number().int().default(808),
});

export const constructionAnimationTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "construction-animation",
  name: "Construction Animation",
  category: "engineering-visualization",
  description: "Sequential multi-floor building construction from foundation to facade",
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
      metadata: { title: "Staged Building Construction", category: "engineering-visualization" },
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
          camera: { type: "perspective", fov: 40, position: [7.5, 5.2, 8.2], target: [0, 2.0, 0] },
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
              intensity: 2.3,
              position: [8, 14, 10],
              castShadow: true,
            },
          ],
          entities: [
            {
              id: "terrain",
              component: "architecture.terrain-slice",
              props: { width: 10, depth: 8, height: 1.4 },
            },
            {
              id: "building",
              component: "architecture.staged-building",
              transform: { position: [0, 0.14, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
              props: { floors: p.floors, accentColor: p.accentColor },
            },
          ],
          animations: [
            {
              target: "camera",
              property: "camera.orbitAngle",
              keyframes: [
                { time: 0, value: -0.35, ease: "sine.inOut" },
                { time: p.durationSeconds, value: 0.65 },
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
              props: { text: "Staged Structural Construction" },
            },
            {
              id: "progress",
              space: "screen",
              type: "progress",
              startTime: 0,
              position: { x: "50%", y: "92%" },
              props: {},
            },
          ],
        },
      ],
    });
  },
};
