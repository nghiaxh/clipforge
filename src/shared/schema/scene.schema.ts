import { z } from "zod";

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

export const TransformSchema = z.object({
  position: Vec3Schema.default([0, 0, 0]),
  rotation: Vec3Schema.default([0, 0, 0]),
  scale: Vec3Schema.default([1, 1, 1]),
});

export const QualityPresetSchema = z.enum(["preview", "standard", "high", "cinematic"]);

export const ToneMappingSchema = z.enum(["aces", "agx", "neutral", "linear"]);

export const GeometrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("box"),
    width: z.number().positive().default(1),
    height: z.number().positive().default(1),
    depth: z.number().positive().default(1),
  }),
  z.object({
    type: z.literal("sphere"),
    radius: z.number().positive().default(0.5),
    widthSegments: z.number().int().min(8).max(128).default(32),
    heightSegments: z.number().int().min(6).max(128).default(24),
  }),
  z.object({
    type: z.literal("cylinder"),
    radiusTop: z.number().min(0).default(0.5),
    radiusBottom: z.number().min(0).default(0.5),
    height: z.number().positive().default(1),
    radialSegments: z.number().int().min(6).max(128).default(32),
  }),
  z.object({
    type: z.literal("cone"),
    radius: z.number().positive().default(0.5),
    height: z.number().positive().default(1),
    radialSegments: z.number().int().min(6).max(128).default(32),
  }),
  z.object({
    type: z.literal("plane"),
    width: z.number().positive().default(10),
    height: z.number().positive().default(10),
  }),
  z.object({
    type: z.literal("torus"),
    radius: z.number().positive().default(1),
    tube: z.number().positive().default(0.3),
    radialSegments: z.number().int().min(6).max(64).default(24),
    tubularSegments: z.number().int().min(12).max(128).default(48),
  }),
]);

export const MaterialDefinitionSchema = z.object({
  id: z.string().min(1),
  preset: z
    .enum(["standard", "matte", "metal", "glass", "concrete", "water", "emissive", "toon"])
    .default("standard"),
  color: z.string().default("#cbd5e1"),
  toonSteps: z.number().int().min(2).max(8).optional(),
  roughness: z.number().min(0).max(1).optional(),
  metalness: z.number().min(0).max(1).optional(),
  opacity: z.number().min(0).max(1).optional(),
  transparent: z.boolean().optional(),
  emissive: z.string().optional(),
  emissiveIntensity: z.number().min(0).optional(),
  wireframe: z.boolean().optional(),
});

export const LightSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1),
    type: z.literal("ambient"),
    color: z.string().default("#ffffff"),
    intensity: z.number().min(0).default(0.5),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal("hemisphere"),
    skyColor: z.string().default("#dbeafe"),
    groundColor: z.string().default("#334155"),
    intensity: z.number().min(0).default(0.8),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal("directional"),
    color: z.string().default("#ffffff"),
    intensity: z.number().min(0).default(2.0),
    position: Vec3Schema.default([8, 12, 8]),
    castShadow: z.boolean().default(true),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal("point"),
    color: z.string().default("#ffffff"),
    intensity: z.number().min(0).default(10),
    distance: z.number().min(0).default(0),
    position: Vec3Schema.default([0, 4, 0]),
    castShadow: z.boolean().default(false),
  }),
]);

export const CameraSchema = z.object({
  type: z.enum(["perspective", "orthographic", "isometric"]).default("perspective"),
  fov: z.number().min(10).max(120).default(45),
  near: z.number().positive().default(0.1),
  far: z.number().positive().default(1000),
  zoom: z.number().positive().default(1),
  position: Vec3Schema.default([6, 5, 8]),
  target: Vec3Schema.default([0, 0, 0]),
});

export const EntitySchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  component: z.string().min(1).optional(),
  geometry: GeometrySchema.optional(),
  materialId: z.string().min(1).optional(),
  color: z.string().optional(),
  castShadow: z.boolean().default(true),
  receiveShadow: z.boolean().default(true),
  visible: z.boolean().default(true),
  outline: z
    .object({
      enabled: z.boolean().default(true),
      color: z.string().default("#2c2420"),
      thickness: z.number().positive().max(0.5).default(0.025),
    })
    .optional(),
  toon: z
    .object({
      enabled: z.boolean().default(true),
      steps: z.number().int().min(2).max(8).default(4),
    })
    .optional(),
  transform: TransformSchema.default({
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  }),
  props: z.record(z.string(), z.unknown()).optional(),
});

export const KeyframeValueSchema = z.union([z.number(), Vec3Schema, z.boolean()]);

export const KeyframeSchema = z.object({
  time: z.number().min(0),
  value: KeyframeValueSchema,
  ease: z.string().default("power1.inOut"),
});

export const AnimationTrackSchema = z.object({
  target: z.string().min(1),
  property: z.enum([
    "position",
    "rotation",
    "scale",
    "visible",
    "camera.position",
    "camera.target",
    "camera.orbitAngle",
    "material.opacity",
    "material.emissiveIntensity",
  ]),
  keyframes: z.array(KeyframeSchema).min(1),
});

export const OverlaySchema = z.object({
  id: z.string().min(1),
  space: z.enum(["screen", "world"]).default("screen"),
  type: z.enum(["title", "subtitle", "label", "callout", "counter", "progress", "legend", "image"]),
  startTime: z.number().min(0).default(0),
  endTime: z.number().positive().optional(),
  position: z
    .object({
      x: z.union([z.string(), z.number()]).default("50%"),
      y: z.union([z.string(), z.number()]).default("10%"),
    })
    .optional(),
  worldPosition: Vec3Schema.optional(),
  props: z.record(z.string(), z.unknown()).default({}),
});

export const AudioTrackSchema = z.object({
  id: z.string().min(1),
  assetId: z.string().min(1),
  startTime: z.number().min(0).default(0),
  volume: z.number().min(0).max(2).default(1),
  fadeIn: z.number().min(0).default(0),
  fadeOut: z.number().min(0).default(0),
});

export const CaptionSchema = z.object({
  startTime: z.number().min(0),
  endTime: z.number().positive(),
  text: z.string().min(1),
});

export const SceneSegmentSchema = z.object({
  id: z.string().min(1),
  startTime: z.number().min(0).default(0),
  duration: z.number().positive(),
  transitionIn: z
    .object({
      type: z.enum(["none", "fade"]).default("none"),
      duration: z.number().min(0).default(0.5),
    })
    .optional(),
  camera: CameraSchema.default({
    type: "perspective",
    fov: 45,
    near: 0.1,
    far: 1000,
    zoom: 1,
    position: [6, 5, 8],
    target: [0, 0, 0],
  }),
  lights: z.array(LightSchema).default([]),
  entities: z.array(EntitySchema).default([]),
  effects: z
    .array(
      z.object({
        id: z.string().min(1),
        component: z.string().min(1),
        props: z.record(z.string(), z.unknown()).default({}),
      }),
    )
    .default([]),
  animations: z.array(AnimationTrackSchema).default([]),
  overlays: z.array(OverlaySchema).default([]),
});

export const AssetReferenceSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["glb", "texture", "hdri", "font", "image", "audio"]),
  ref: z.string().min(1),
});

export const SceneDefinitionSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    metadata: z.object({
      title: z.string().min(1),
      description: z.string().optional(),
      category: z.string().optional(),
    }),
    video: z.object({
      width: z.number().int().min(64).max(7680).default(1920),
      height: z.number().int().min(64).max(4320).default(1080),
      fps: z.number().int().min(1).max(120).default(30),
      durationSeconds: z.number().positive().max(3600),
    }),
    seed: z.number().int().default(42),
    render: z
      .object({
        quality: QualityPresetSchema.default("standard"),
        background: z.string().default("#0f172a"),
        fog: z
          .object({
            color: z.string().default("#e0f2fe"),
            near: z.number().min(0).default(12),
            far: z.number().positive().default(40),
          })
          .optional(),
        hdriAssetId: z.string().optional(),
        toneMapping: ToneMappingSchema.default("aces"),
        exposure: z.number().min(0.1).max(5).default(1.0),
        shadows: z.boolean().default(true),
        postprocessing: z
          .object({
            ao: z.boolean().optional(),
            bloom: z
              .object({
                enabled: z.boolean().default(false),
                intensity: z.number().min(0).max(5).default(0.4),
                threshold: z.number().min(0).max(5).default(0.9),
              })
              .optional(),
            dof: z
              .object({
                enabled: z.boolean().default(false),
                focusDistance: z.number().positive().default(10),
                aperture: z.number().positive().default(0.02),
              })
              .optional()
              .describe("Reserved: parsed by the schema but not applied by the v0.1 renderer."),
            colorGrading: z
              .object({
                contrast: z.number().min(-1).max(1).default(0),
                saturation: z.number().min(-1).max(1).default(0),
              })
              .optional(),
          })
          .optional(),
      })
      .default({
        quality: "standard",
        background: "#0f172a",
        toneMapping: "aces",
        exposure: 1.0,
        shadows: true,
      }),
    assets: z.array(AssetReferenceSchema).default([]),
    materials: z.array(MaterialDefinitionSchema).default([]),
    /** Reserved fragment IDs; fragment resolution is not yet implemented in v0.1. */
    fragments: z.array(z.string()).default([]),
    scenes: z.array(SceneSegmentSchema).min(1),
    audio: z
      .object({
        tracks: z.array(AudioTrackSchema).default([]),
      })
      .optional(),
    captions: z.array(CaptionSchema).default([]),
  })
  .superRefine((scene, ctx) => {
    type Path = (string | number)[];
    function fail(path: Path, message: string) {
      ctx.addIssue({ code: "custom", path, message });
    }
    function ids(items: { id: string }[], path: Path, seen = new Set<string>()) {
      items.forEach(({ id }, i) => {
        if (seen.has(id)) fail([...path, i, "id"], "Duplicate id: " + id);
        seen.add(id);
      });
      return seen;
    }
    function intervals(items: { startTime: number; endTime?: number }[], path: Path) {
      items.forEach(({ startTime, endTime }, i) => {
        if (endTime !== undefined && endTime <= startTime) {
          fail([...path, i, "endTime"], "Must be later than startTime");
        }
      });
    }

    ids(scene.assets, ["assets"]);
    const materials = ids(scene.materials, ["materials"]);
    const assets = new Map(scene.assets.map((asset) => [asset.id, asset.type]));
    const hdri = scene.render.hdriAssetId;
    if (hdri !== undefined && assets.get(hdri) !== "hdri") {
      fail(["render", "hdriAssetId"], "Unknown HDRI: " + hdri);
    }
    scene.audio?.tracks.forEach(({ assetId }, i) => {
      if (assets.get(assetId) !== "audio")
        fail(["audio", "tracks", i, "assetId"], "Unknown audio: " + assetId);
    });
    intervals(scene.captions, ["captions"]);
    const timeline = scene.scenes
      .map((segment, index) => ({ ...segment, index }))
      .sort((a, b) => a.startTime - b.startTime);
    let end = 0;
    for (const { startTime, duration, transitionIn, index } of timeline) {
      if (startTime < end - 1e-9) fail(["scenes", index, "startTime"], "Segments overlap");
      end = startTime + duration;
      if (end > scene.video.durationSeconds + 1e-9) {
        fail(["scenes", index, "duration"], "Segment exceeds video duration");
      }
      if (transitionIn?.type === "fade" && transitionIn.duration > duration) {
        fail(["scenes", index, "transitionIn", "duration"], "Fade exceeds segment duration");
      }
    }
    scene.scenes.forEach((segment, i) => {
      const path = ["scenes", i];
      ids(segment.lights, [...path, "lights"]);
      ids(segment.overlays, [...path, "overlays"]);
      intervals(segment.overlays, [...path, "overlays"]);
      const targets = ids(segment.entities, [...path, "entities"]);
      ids(segment.effects, [...path, "effects"], targets);
      segment.entities.forEach(({ materialId }, j) => {
        if (materialId && !materials.has(materialId)) {
          fail([...path, "entities", j, "materialId"], "Unknown material: " + materialId);
        }
      });
      segment.animations.forEach(({ target, property, keyframes }, j) => {
        const track = [...path, "animations", j];
        if (property.startsWith("camera.") ? target !== "camera" : !targets.has(target)) {
          fail([...track, "target"], "Invalid target for " + property + ": " + target);
        }
        const vector = [
          "position",
          "rotation",
          "scale",
          "camera.position",
          "camera.target",
        ].includes(property);
        const expected = vector ? "vec3" : property === "visible" ? "boolean" : "number";
        keyframes.forEach(({ value }, k) => {
          if (vector ? !Array.isArray(value) : typeof value !== expected) {
            fail([...track, "keyframes", k, "value"], "Expected " + expected + " for " + property);
          }
        });
      });
    });
  });

export type SceneDefinition = z.infer<typeof SceneDefinitionSchema>;
export type SceneSegment = z.infer<typeof SceneSegmentSchema>;
export type EntityDefinition = z.infer<typeof EntitySchema>;
export type AnimationTrack = z.infer<typeof AnimationTrackSchema>;
export type MaterialDefinition = z.infer<typeof MaterialDefinitionSchema>;
export type LightDefinition = z.infer<typeof LightSchema>;
export type CameraDefinition = z.infer<typeof CameraSchema>;

export function parseSceneDefinition(input: unknown): SceneDefinition {
  return SceneDefinitionSchema.parse(input);
}

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "<root>";
      return `  - ${path}: ${issue.message}`;
    })
    .join("\n");
}
