import { z } from "zod";
import { parseSceneDefinition } from "../shared/schema/scene.schema.js";
import type { TemplateDefinition } from "../shared/types/template.js";

const ParamsSchema = z.object({
  width: z.number().int().default(1280),
  height: z.number().int().default(720),
  fps: z.number().int().default(30),
  durationSeconds: z.number().positive().default(6),
  stages: z
    .array(
      z.object({
        title: z.string(),
        color: z.string().default("#38bdf8"),
      }),
    )
    .min(2)
    .default([
      { title: "1. Scene JSON", color: "#38bdf8" },
      { title: "2. 3D Engine", color: "#22c55e" },
      { title: "3. Frame Capture", color: "#f59e0b" },
      { title: "4. MP4 Export", color: "#a855f7" },
    ]),
  seed: z.number().int().default(707),
});

export const processWorkflowTemplate: TemplateDefinition<typeof ParamsSchema> = {
  id: "process-workflow",
  name: "Process & Workflow Pipeline",
  category: "process-visualization",
  description:
    "Connected workflow stages with animated flow particles, progress bar, and stage labels",
  paramsSchema: ParamsSchema,
  defaultParams: ParamsSchema.parse({}),
  presets: {
    "vertical-9x16": { width: 1080, height: 1920 },
    "landscape-16x9": { width: 1920, height: 1080 },
  },
  buildScene: (rawParams) => {
    const p = ParamsSchema.parse(rawParams);
    const spacing = 2.8;
    const offset = ((p.stages.length - 1) * spacing) / 2;
    const points: Array<[number, number, number]> = p.stages.map((_, i) => [
      i * spacing - offset,
      0.7,
      0,
    ]);

    const entities = [
      { id: "grid", component: "environment.ground-grid", props: { size: 24, divisions: 24 } },
      {
        id: "connector",
        component: "geometry.tube-path",
        props: { points, radius: 0.08, color: "#475569" },
      },
      ...p.stages.map((s, i) => ({
        id: `stage-${i}`,
        geometry: { type: "box" as const, width: 1.4, height: 1.0, depth: 1.4 },
        color: s.color,
        transform: {
          position: [i * spacing - offset, 0.55, 0] as [number, number, number],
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
        props: { text: "Automated Pipeline" },
      },
      {
        id: "progress",
        space: "screen" as const,
        type: "progress" as const,
        startTime: 0,
        position: { x: "50%", y: "92%" },
        props: {},
      },
      ...p.stages.map((s, i) => ({
        id: `lbl-${i}`,
        space: "world" as const,
        type: "label" as const,
        startTime: 0,
        worldPosition: [i * spacing - offset, 1.45, 0] as [number, number, number],
        props: { text: s.title },
      })),
    ];

    return parseSceneDefinition({
      schemaVersion: "1.0",
      metadata: { title: "Process Workflow Visualization", category: "process-visualization" },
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
          camera: { type: "perspective", fov: 40, position: [0, 4.2, 9.2], target: [0, 0.8, 0] },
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
          entities,
          effects: [
            {
              id: "flow",
              component: "effects.flow-particles",
              props: { points, count: 24, radius: 0.12, speed: 0.45, color: "#38bdf8" },
            },
          ],
          animations: [
            {
              target: "camera",
              property: "camera.orbitAngle",
              keyframes: [
                { time: 0, value: -0.25, ease: "sine.inOut" },
                { time: p.durationSeconds, value: 0.25 },
              ],
            },
          ],
          overlays,
        },
      ],
    });
  },
};
