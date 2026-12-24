import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  modelPath: z.string().default("models/product-speaker.glb"),
  accentColor: z.string().default("#38bdf8"),
  productTitle: z.string().default("ClipForge Studio Speaker"),
  seed: z.number().int().default(505),
});

export const productShowcaseTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "product-showcase",
  name: "Product Showcase (GLB)",
  category: "product-visualization",
  description:
    "Imported local GLB product on a turntable with HDRI lighting, material override, and feature callouts",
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
      metadata: { title: p.productTitle, category: "product-visualization" },
      video: { width: p.width, height: p.height, fps: p.fps, durationSeconds: p.durationSeconds },
      seed: p.seed,
      render: {
        quality: "standard",
        background: "#090d16",
        hdriAssetId: "hdri.studio",
        toneMapping: "aces",
        exposure: 1.15,
        shadows: true,
      },
      assets: [
        { id: "hdri.studio", type: "hdri", ref: "hdri/studio-soft.hdr" },
        { id: "model.product", type: "glb", ref: p.modelPath },
      ],
      materials: [{ id: "mat.pedestal", preset: "matte", color: "#1e293b", roughness: 0.7 }],
      scenes: [
        {
          id: "main",
          startTime: 0,
          duration: p.durationSeconds,
          camera: { type: "perspective", fov: 36, position: [3.2, 2.2, 4.2], target: [0, 1.0, 0] },
          lights: [
            {
              id: "key",
              type: "directional",
              color: "#ffffff",
              intensity: 2.2,
              position: [5, 8, 5],
              castShadow: true,
            },
            {
              id: "rim",
              type: "point",
              color: p.accentColor,
              intensity: 16,
              distance: 12,
              position: [-3, 3, -3],
              castShadow: false,
            },
          ],
          entities: [
            {
              id: "pedestal",
              geometry: {
                type: "cylinder",
                radiusTop: 1.8,
                radiusBottom: 2.0,
                height: 0.24,
                radialSegments: 48,
              },
              materialId: "mat.pedestal",
              castShadow: false,
              receiveShadow: true,
              transform: { position: [0, -0.12, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            },
            {
              id: "product",
              component: "geometry.glb-model",
              transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
              props: {
                assetPath: p.modelPath,
                scale: 1,
                colorOverride: p.accentColor,
                metalnessOverride: 0.72,
                roughnessOverride: 0.26,
              },
            },
          ],
          animations: [
            {
              target: "camera",
              property: "camera.orbitAngle",
              keyframes: [
                { time: 0, value: 0, ease: "none" },
                { time: p.durationSeconds, value: 6.28318 },
              ],
            },
          ],
          overlays: [
            {
              id: "title",
              space: "screen",
              type: "title",
              startTime: 0,
              position: { x: "50%", y: "10%" },
              props: { text: p.productTitle },
            },
            {
              id: "callout-1",
              space: "world",
              type: "callout",
              startTime: 0.6,
              endTime: 4.5,
              worldPosition: [0, 2.05, 0],
              props: { text: "Anodized Aluminum Chassis" },
            },
          ],
        },
      ],
    });
  },
};
