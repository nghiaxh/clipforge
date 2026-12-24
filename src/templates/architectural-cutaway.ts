import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  rainCount: z.number().int().min(50).max(2000).default(450),
  tankEndFill: z.number().min(0.2).max(1).default(0.85),
  seed: z.number().int().default(101),
});

export const architecturalCutawayTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "architectural-cutaway",
  name: "Architectural Cutaway",
  category: "architectural-cutaway",
  description:
    "House cutaway, underground terrain, pipes, rainwater tank, rain, and flow particles",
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
      metadata: {
        title: "Architectural Rainwater Cutaway",
        description: "Illustrative rainwater collection from roof to underground tank",
        category: "architectural-cutaway",
      },
      video: { width: p.width, height: p.height, fps: p.fps, durationSeconds: p.durationSeconds },
      seed: p.seed,
      render: {
        quality: "standard",
        background: "#0f172a",
        hdriAssetId: "hdri.studio",
        toneMapping: "aces",
        exposure: 1.05,
        shadows: true,
      },
      assets: [{ id: "hdri.studio", type: "hdri", ref: "hdri/studio-soft.hdr" }],
      materials: [
        { id: "mat.tank", preset: "glass", color: "#94a3b8", opacity: 0.35, transparent: true },
      ],
      scenes: [
        {
          id: "main",
          startTime: 0,
          duration: p.durationSeconds,
          camera: { type: "perspective", fov: 40, position: [9.5, 6.2, 9.5], target: [0, 0.8, 0] },
          lights: [
            {
              id: "hemi",
              type: "hemisphere",
              skyColor: "#bae6fd",
              groundColor: "#1e293b",
              intensity: 0.9,
            },
            {
              id: "sun",
              type: "directional",
              color: "#ffffff",
              intensity: 2.2,
              position: [10, 16, 8],
              castShadow: true,
            },
          ],
          entities: [
            {
              id: "terrain",
              component: "architecture.terrain-slice",
              props: { width: 10, depth: 8, height: 2.6 },
            },
            {
              id: "house",
              component: "architecture.cutaway-house",
              transform: { position: [-1.1, 0.14, -0.4], rotation: [0, 0, 0], scale: [1, 1, 1] },
              props: {},
            },
            {
              id: "pipe",
              component: "geometry.tube-path",
              props: {
                points: [
                  [0.9, 2.7, 0.2],
                  [1.6, 2.5, 0.2],
                  [1.8, 0.1, 0.2],
                  [2.4, -0.8, 0.2],
                ],
                radius: 0.1,
                color: "#64748b",
              },
            },
            {
              id: "tank-shell",
              geometry: {
                type: "cylinder",
                radiusTop: 0.92,
                radiusBottom: 0.92,
                height: 1.5,
                radialSegments: 28,
              },
              materialId: "mat.tank",
              castShadow: false,
              receiveShadow: false,
              transform: { position: [2.6, -1.3, 0.2], rotation: [0, 0, 0], scale: [1, 1, 1] },
            },
            {
              id: "tank-water",
              component: "effects.water-level",
              transform: { position: [2.6, -2.02, 0.2], rotation: [0, 0, 0], scale: [1, 1, 1] },
              props: { radius: 0.84, maxHeight: 1.4, startFill: 0.15, endFill: p.tankEndFill },
            },
          ],
          effects: [
            {
              id: "rain",
              component: "effects.rain-field",
              props: { count: p.rainCount, areaWidth: 10, areaDepth: 8 },
            },
            {
              id: "flow",
              component: "effects.flow-particles",
              props: {
                points: [
                  [0.9, 2.7, 0.2],
                  [1.6, 2.5, 0.2],
                  [1.8, 0.1, 0.2],
                  [2.4, -0.8, 0.2],
                ],
                count: 28,
                speed: 0.55,
              },
            },
          ],
          animations: [
            {
              target: "camera",
              property: "camera.orbitAngle",
              keyframes: [
                { time: 0, value: -0.25, ease: "power1.inOut" },
                { time: p.durationSeconds, value: 0.45 },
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
              props: { text: "Rainwater Cutaway System" },
            },
            {
              id: "lbl-tank",
              space: "world",
              type: "callout",
              startTime: 0.5,
              worldPosition: [2.6, -0.3, 0.2],
              props: { text: "Underground Tank" },
            },
          ],
        },
      ],
    });
  },
};
