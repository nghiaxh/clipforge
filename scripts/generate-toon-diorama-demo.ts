import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

type Vec3 = [number, number, number];

const outline = (thickness = 0.025) => ({
  enabled: true,
  color: "#2c2420",
  thickness,
});

function createDioramaBase() {
  return [
    {
      id: "diorama_grass",
      geometry: { type: "box", width: 5.2, height: 0.36, depth: 4.4 },
      materialId: "grass",
      outline: outline(0.015),
      transform: { position: [0, 0.18, 0] as Vec3, rotation: [0, 0, 0] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
    {
      id: "diorama_topsoil",
      geometry: { type: "box", width: 5.1, height: 1.1, depth: 4.3 },
      materialId: "topsoil",
      outline: outline(0.015),
      transform: { position: [0, -0.55, 0] as Vec3, rotation: [0, 0, 0] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
    {
      id: "diorama_subsoil",
      geometry: { type: "box", width: 5.05, height: 1.1, depth: 4.25 },
      materialId: "subsoil",
      outline: outline(0.015),
      transform: { position: [0, -1.65, 0] as Vec3, rotation: [0, 0, 0] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
    {
      id: "root_main",
      geometry: { type: "cylinder", radiusTop: 0.09, radiusBottom: 0.03, height: 1.4, radialSegments: 10 },
      materialId: "root",
      outline: outline(0.03),
      transform: { position: [-1.1, -0.55, 1.55] as Vec3, rotation: [0, 0, 0.18] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
    {
      id: "root_branch_1",
      geometry: { type: "cylinder", radiusTop: 0.05, radiusBottom: 0.015, height: 0.9, radialSegments: 8 },
      materialId: "root",
      outline: outline(0.03),
      transform: { position: [-1.45, -0.8, 1.6] as Vec3, rotation: [0, 0, 0.7] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
    {
      id: "root_branch_2",
      geometry: { type: "cylinder", radiusTop: 0.05, radiusBottom: 0.015, height: 0.85, radialSegments: 8 },
      materialId: "root",
      outline: outline(0.03),
      transform: { position: [-0.75, -0.95, 1.6] as Vec3, rotation: [0, 0, -0.55] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
  ];
}

function createStrawberryBush(x: number, z: number) {
  return [
    {
      id: "bush_core",
      geometry: { type: "sphere", radius: 0.72, widthSegments: 16, heightSegments: 12 },
      materialId: "leaf_main",
      outline: outline(0.025),
      transform: { position: [x, 0.78, z] as Vec3, rotation: [0, 0, 0] as Vec3, scale: [1.25, 0.85, 1.15] as Vec3 },
    },
    {
      id: "bush_top",
      geometry: { type: "sphere", radius: 0.5, widthSegments: 14, heightSegments: 10 },
      materialId: "leaf_light",
      outline: outline(0.025),
      transform: { position: [x + 0.15, 1.22, z - 0.1] as Vec3, rotation: [0, 0, 0] as Vec3, scale: [1.1, 0.8, 1.0] as Vec3 },
    },
    {
      id: "berry_1",
      geometry: { type: "cone", radius: 0.24, height: 0.44, radialSegments: 12 },
      materialId: "berry_red",
      outline: outline(0.03),
      transform: { position: [x + 0.52, 0.62, z + 0.45] as Vec3, rotation: [3.14, 0, -0.25] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
    {
      id: "berry_2",
      geometry: { type: "cone", radius: 0.22, height: 0.4, radialSegments: 12 },
      materialId: "berry_red",
      outline: outline(0.03),
      transform: { position: [x - 0.42, 0.6, z + 0.48] as Vec3, rotation: [3.14, 0, 0.25] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
    {
      id: "berry_3",
      geometry: { type: "cone", radius: 0.2, height: 0.36, radialSegments: 12 },
      materialId: "berry_red",
      outline: outline(0.03),
      transform: { position: [x + 0.08, 0.85, z + 0.62] as Vec3, rotation: [3.14, 0, 0.05] as Vec3, scale: [1, 1, 1] as Vec3 },
    },
  ];
}

function toonBadge(id: string, startTime: number, endTime: number, text: string, background = "#fde047") {
  return {
    id,
    space: "screen",
    type: "label",
    startTime,
    endTime,
    position: { x: "50%", y: "12%" },
    props: { variant: "toon", text, background, color: "#1c1917" },
  };
}

function toonSub(id: string, startTime: number, endTime: number, text: string, color = "#ffffff") {
  return {
    id,
    space: "screen",
    type: "subtitle",
    startTime,
    endTime,
    position: { x: "50%", y: "82%" },
    props: { variant: "toon", text, color },
  };
}

const scene = {
  schemaVersion: "1.0",
  metadata: {
    title: "Bẫy Sên Dưới Đất - Toon Diorama Demo",
    description: "10-second 9:16 toon diorama cutaway demo with GLB auto-toon and outline",
    category: "toon-diorama",
  },
  video: {
    width: 1080,
    height: 1920,
    fps: 30,
    durationSeconds: 10,
  },
  seed: 2026,
  render: {
    quality: "standard",
    background: "#d8eefc",
    fog: {
      color: "#d8eefc",
      near: 13,
      far: 32,
    },
    toneMapping: "neutral",
    exposure: 1.05,
    shadows: true,
  },
  assets: [
    {
      id: "garden_lamp_glb",
      type: "glb",
      ref: "models/product-lamp.glb",
    },
  ],
  materials: [
    { id: "grass", preset: "toon", color: "#8bc34a", toonSteps: 3 },
    { id: "topsoil", preset: "toon", color: "#8d5b3c", toonSteps: 3 },
    { id: "subsoil", preset: "toon", color: "#6d432b", toonSteps: 3 },
    { id: "root", preset: "toon", color: "#e6ccb2", toonSteps: 3 },
    { id: "leaf_main", preset: "toon", color: "#4caf50", toonSteps: 3 },
    { id: "leaf_light", preset: "toon", color: "#81c784", toonSteps: 3 },
    { id: "berry_red", preset: "toon", color: "#ef5350", toonSteps: 3 },
    { id: "slug_body", preset: "toon", color: "#b59b7c", toonSteps: 3 },
    { id: "cup_wall", preset: "toon", color: "#f1f5f9", toonSteps: 3 },
    { id: "beer_gold", preset: "toon", color: "#f59e0b", toonSteps: 3 },
    { id: "hole_dark", preset: "toon", color: "#3b2314", toonSteps: 2 },
  ],
  scenes: [
    {
      id: "diorama_slug_trap",
      startTime: 0,
      duration: 10,
      camera: {
        type: "perspective",
        fov: 38,
        position: [4.6, 4.4, 7.6] as Vec3,
        target: [0, -0.1, 0] as Vec3,
      },
      lights: [
        {
          id: "hemi",
          type: "hemisphere",
          skyColor: "#f0f9ff",
          groundColor: "#8d5b3c",
          intensity: 1.05,
        },
        {
          id: "sun",
          type: "directional",
          color: "#fffbeb",
          intensity: 1.65,
          position: [7, 11, 8] as Vec3,
          castShadow: true,
        },
      ],
      entities: [
        ...createDioramaBase(),
        ...createStrawberryBush(-1.1, 0.3),
        // Real GLB model with automatic Toon shading + thin outline
        {
          id: "garden_lamp",
          component: "geometry.glb-model",
          props: {
            assetPath: "models/product-lamp.glb",
            scale: 0.85,
          },
          toon: { enabled: true, steps: 3 },
          outline: outline(0.02),
          transform: { position: [-1.85, 0.36, -1.35] as Vec3, rotation: [0, 0.4, 0] as Vec3, scale: [1, 1, 1] as Vec3 },
        },
        // Slug crawling across the grass
        {
          id: "slug",
          geometry: { type: "cylinder", radiusTop: 0.14, radiusBottom: 0.16, height: 0.85, radialSegments: 12 },
          materialId: "slug_body",
          outline: outline(0.03),
          transform: { position: [1.8, 0.5, 1.3] as Vec3, rotation: [0, 0, 1.57] as Vec3, scale: [1, 1, 1] as Vec3 },
        },
        // Cutaway hole & buried beer trap (pop-in at t=5.2s)
        {
          id: "trap_cup",
          geometry: { type: "cylinder", radiusTop: 0.56, radiusBottom: 0.46, height: 1.15, radialSegments: 18 },
          materialId: "cup_wall",
          outline: outline(0.025),
          transform: { position: [0.95, -0.18, 1.65] as Vec3, rotation: [0, 0, 0] as Vec3, scale: [0.001, 0.001, 0.001] as Vec3 },
        },
        {
          id: "trap_beer",
          geometry: { type: "cylinder", radiusTop: 0.48, radiusBottom: 0.42, height: 0.72, radialSegments: 16 },
          materialId: "beer_gold",
          outline: outline(0.02),
          transform: { position: [0.95, -0.35, 1.65] as Vec3, rotation: [0, 0, 0] as Vec3, scale: [0.001, 0.001, 0.001] as Vec3 },
        },
      ],
      animations: [
        // Smooth camera: 3/4 establishing -> zoom in -> cutaway underground side view
        {
          target: "camera",
          property: "camera.position",
          keyframes: [
            { time: 0, value: [4.6, 4.4, 7.6] as Vec3 },
            { time: 4.2, value: [3.2, 3.3, 6.2] as Vec3, ease: "power1.inOut" },
            { time: 6.0, value: [0.3, 0.25, 8.2] as Vec3, ease: "power2.inOut" },
            { time: 10.0, value: [-0.3, 0.1, 7.7] as Vec3, ease: "none" },
          ],
        },
        {
          target: "camera",
          property: "camera.target",
          keyframes: [
            { time: 0, value: [0, 0.1, 0] as Vec3 },
            { time: 4.2, value: [0.2, 0.2, 0.8] as Vec3, ease: "power1.inOut" },
            { time: 6.0, value: [0.2, -0.35, 1.2] as Vec3, ease: "power2.inOut" },
            { time: 10.0, value: [0.35, -0.4, 1.2] as Vec3, ease: "none" },
          ],
        },
        // Slug crawls toward berries, then gets lured into the trap
        {
          target: "slug",
          property: "position",
          keyframes: [
            { time: 0, value: [1.9, 0.5, 1.3] as Vec3 },
            { time: 4.5, value: [0.4, 0.5, 1.3] as Vec3, ease: "none" },
            { time: 6.8, value: [0.85, 0.5, 1.65] as Vec3, ease: "power1.inOut" },
            { time: 8.6, value: [0.95, -0.15, 1.65] as Vec3, ease: "power2.in" },
          ],
        },
        // Pop-in buried cup trap
        {
          target: "trap_cup",
          property: "scale",
          keyframes: [
            { time: 5.0, value: [0.001, 0.001, 0.001] as Vec3 },
            { time: 5.7, value: [1, 1, 1] as Vec3, ease: "back.out(1.7)" },
          ],
        },
        // Fill cup with beer
        {
          target: "trap_beer",
          property: "scale",
          keyframes: [
            { time: 5.8, value: [1, 0.001, 1] as Vec3 },
            { time: 6.8, value: [1, 1, 1] as Vec3, ease: "power2.out" },
          ],
        },
      ],
      overlays: [
        toonBadge("badge_problem", 0.2, 4.6, "VẤN ĐỀ: SÊN ĂN QUẢ", "#fca5a5"),
        toonBadge("badge_solution", 5.0, 9.8, "GIẢI PHÁP: BẪY BIA", "#fde047"),
        toonSub("sub_1", 0.2, 2.4, "Ban đêm sên bò vào"),
        toonSub("sub_2", 2.4, 4.6, "gặm hỏng hết quả dâu", "#fde047"),
        toonSub("sub_3", 5.0, 7.2, "Chôn cốc bia sát mặt đất"),
        toonSub("sub_4", 7.2, 9.8, "Sên theo mùi rơi gọn vào bẫy!", "#86efac"),
      ],
    },
  ],
  captions: [],
};

const outPath = resolve("scenes/toon-diorama-demo.json");
writeFileSync(outPath, `${JSON.stringify(scene, null, 2)}\n`, "utf-8");
console.log(`Generated ${outPath}`);
