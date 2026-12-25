import type { z } from "zod";
import type * as THREE from "three";
import type { FrameContext } from "./core.js";

export type ComponentCategory =
  | "geometry"
  | "architecture"
  | "mechanical"
  | "environment"
  | "scientific"
  | "charts"
  | "materials"
  | "effects"
  | "overlays"
  | "cameras"
  | "lighting";

export interface TextureLoadOptions {
  colorSpace?: "srgb" | "linear";
  wrap?: boolean;
}

export interface ComponentAssetLoader {
  loadGlb(refPath: string): Promise<THREE.Group>;
  loadTexture(refPath: string, options?: TextureLoadOptions): Promise<THREE.Texture>;
  loadHdri(refPath: string): Promise<THREE.Texture>;
}

export interface ComponentContext {
  scene: THREE.Scene;
  assets: ComponentAssetLoader;
  getMaterial: (id?: string, fallbackColor?: string) => THREE.Material;
  trackObject: (obj: THREE.Object3D) => void;
  trackDisposable: <T extends { dispose(): void }>(res: T) => T;
  createRng: (salt: string) => () => number;
}

export interface ComponentInstance {
  object3D?: THREE.Object3D;
  update?: (ctx: FrameContext) => void;
  dispose?: () => void;
}

export interface ComponentDefinition<TConfig extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string;
  category: ComponentCategory;
  description?: string;
  schema: TConfig;
  create: (
    config: z.infer<TConfig>,
    ctx: ComponentContext,
  ) => Promise<ComponentInstance> | ComponentInstance;
}
