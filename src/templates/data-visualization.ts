import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  title: z.string().default("Quarterly Growth (Units)"),
  dataset: z
    .array(
      z.object({
        label: z.string(),
        value: z.number().positive(),
        color: z.string().default("#38bdf8"),
      }),
    )
    .min(1)
    .default([
      { label: "Q1", value: 42, color: "#38bdf8" },
      { label: "Q2", value: 68, color: "#22c55e" },
      { label: "Q3", value: 85, color: "#f59e0b" },
      { label: "Q4", value: 120, color: "#a855f7" },
    ]),
  seed: z.number().int().default(606),
});

export const dataVisualizationTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "data-visualization",
  name: "3D Data Visualization",
  category: "data-visualization",
  description: "Animated 3D bar chart with configurable dataset, numeric counter, and labels",
  paramsSchema: ParamsSchema,
  defaultParams: ParamsSchema.parse({}),
  presets: {
    "vertical-9x16": { width: 1080, height: 1920 },
    "landscape-16x9": { width: 1920, height: 1080 },
  },
  buildScene: (rawParams) => {
    const p = ParamsSchema.parse(rawParams);
    const totalValue = p.dataset.reduce((acc, item) => acc + item.value, 0);
    return parseSceneDefinition({
      schemaVersion: "1.0",
      metadata: { title: p.title, category: "data-visualization" },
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
          camera: { type: "perspective", fov: 40, position: [5.5, 4.8, 7.2], target: [0, 1.8, 0] },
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
              position: [6, 12, 8],
              castShadow: true,
            },
          ],
          entities: [
            {
              id: "grid",
              component: "environment.ground-grid",
              props: { size: 20, divisions: 20 },
            },
            {
              id: "bars",
              component: "charts.bar-chart-3d",
              props: { dataset: p.dataset, maxHeight: 4.2 },
            },
          ],
          animations: [
            {
              target: "camera",
              property: "camera.orbitAngle",
              keyframes: [
                { time: 0, value: -0.2, ease: "sine.inOut" },
                { time: p.durationSeconds, value: 0.35 },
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
              props: { text: p.title },
            },
            {
              id: "total-counter",
              space: "screen",
              type: "counter",
              startTime: 0,
              position: { x: "82%", y: "18%" },
              props: { from: 0, to: totalValue, prefix: "Total: ", suffix: "" },
            },
            {
              id: "legend",
              space: "screen",
              type: "legend",
              startTime: 0,
              position: { x: "50%", y: "90%" },
              props: { text: p.dataset.map((d) => `${d.label}: ${d.value}`).join("  |  ") },
            },
          ],
        },
      ],
    });
  },
};
