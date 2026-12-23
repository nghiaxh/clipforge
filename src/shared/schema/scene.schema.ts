import { z } from "zod";

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

export const TransformSchema = z.object({
  position: Vec3Schema.default([0, 0, 0]),
  rotation: Vec3Schema.default([0, 0, 0]),
  scale: Vec3Schema.default([1, 1, 1]),
});

export const QualityPresetSchema = z.enum([
  "preview",
  "standard",
  "high",
  "cinematic",
]);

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
    .enum([
      "standard",
      "matte",
      "metal",
      "glass",
      "concrete",
      "water",
      "emissive",
    ])
    .default("standard"),
  color: z.string().default("#cbd5e1"),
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
  type: z.enum([
    "title",
    "subtitle",
    "label",
    "callout",
    "counter",
    "progress",
    "legend",
    "image",
  ]),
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
  /** Reserved for multi-segment timelines; only the first segment is rendered in v0.1. */
  startTime: z.number().min(0).default(0),
  /** Reserved for multi-segment timelines; video.durationSeconds controls the render length in v0.1. */
  duration: z.number().positive(),
  /** Reserved for multi-segment timelines; transitions are not yet applied in v0.1. */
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

export const SceneDefinitionSchema = z.object({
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
  /** Scene segments. Only the first segment is rendered in v0.1 (see SceneSegmentSchema). */
  scenes: z.array(SceneSegmentSchema).min(1),
  audio: z
    .object({
      tracks: z.array(AudioTrackSchema).default([]),
    })
    .optional(),
  captions: z.array(CaptionSchema).default([]),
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
