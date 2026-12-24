import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  explodeDistance: z.number().positive().default(2.0),
  accentColor: z.string().default("#f59e0b"),
  showReassembly: z.boolean().default(true),
  seed: z.number().int().default(202),
});

export const mechanicalExplodedTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "mechanical-exploded",
  name: "Mechanical Exploded View",
  category: "mechanical-exploded",
  description:
    "Exploded mechanical assembly with rotating gear, housing separation, labels, and reassembly",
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
      metadata: {
        title: "Mechanical Exploded Assembly",
        category: "mechanical-exploded",
      },
      video: { width: p.width, height: p.height, fps: p.fps, durationSeconds: p.durationSeconds },
      seed: p.seed,
      render: {
        quality: "standard",
        background: "#0b1120",
        hdriAssetId: "hdri.studio",
        toneMapping: "aces",
        exposure: 1.1,
        shadows: true,
      },
      assets: [{ id: "hdri.studio", type: "hdri", ref: "hdri/studio-soft.hdr" }],
      scenes: [
        {
          id: "main",
          startTime: 0,
          duration: p.durationSeconds,
          camera: { type: "perspective", fov: 38, position: [5.5, 3.2, 6.5], target: [0, 1.4, 0] },
          lights: [
            {
              id: "hemi",
              type: "hemisphere",
              skyColor: "#e2e8f0",
              groundColor: "#0f172a",
              intensity: 0.9,
            },
            {
              id: "key",
              type: "directional",
              color: "#ffffff",
              intensity: 2.4,
              position: [6, 10, 8],
              castShadow: true,
            },
          ],
          entities: [
            {
              id: "grid",
              component: "environment.ground-grid",
              props: { size: 18, divisions: 18 },
            },
            {
              id: "assembly",
              component: "mechanical.exploded-assembly",
              transform: { position: [0, 1.6, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
              props: {
                explodeDistance: p.explodeDistance,
                accentColor: p.accentColor,
                showReassembly: p.showReassembly,
              },
            },
          ],
          animations: [
            {
              target: "camera",
              property: "camera.orbitAngle",
              keyframes: [
                { time: 0, value: 0, ease: "sine.inOut" },
                { time: p.durationSeconds, value: 1.2 },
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
              props: { text: "Gearbox Exploded View" },
            },
            {
              id: "lbl-gear",
              space: "world",
              type: "label",
              startTime: 0.4,
              worldPosition: [0, 2.7, 0],
              props: { text: "Drive Gear" },
            },
          ],
        },
      ],
    });
  },
};
