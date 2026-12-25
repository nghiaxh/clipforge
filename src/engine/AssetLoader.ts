import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import type { ComponentAssetLoader, TextureLoadOptions } from "@shared/types/component.js";
import type { ResourceTracker } from "./ResourceTracker.js";

export class AssetLoader implements ComponentAssetLoader {
  private readonly gltfLoader = new GLTFLoader();
  private readonly rgbeLoader = new RGBELoader();
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly glbCache = new Map<string, THREE.Group>();
  private readonly textureCache = new Map<string, THREE.Texture>();
  private readonly hdriCache = new Map<string, THREE.Texture>();
  private readonly assetBaseUrl: string;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly tracker: ResourceTracker;

  constructor(
    renderer: THREE.WebGLRenderer,
    tracker: ResourceTracker,
    assetBaseUrl = "/clipforge-assets",
  ) {
    this.renderer = renderer;
    this.tracker = tracker;
    this.assetBaseUrl = assetBaseUrl.replace(/\/+$/, "");
  }

  private resolveUrl(refPath: string): string {
    if (refPath.startsWith("http://") || refPath.startsWith("https://")) {
      throw new Error(`External asset URLs are forbidden during offline render: ${refPath}`);
    }
    const clean = refPath.replace(/^\/+/, "");
    return `${this.assetBaseUrl}/${clean}`;
  }

  async loadGlb(refPath: string): Promise<THREE.Group> {
    const cached = this.glbCache.get(refPath);
    if (cached) {
      return cached.clone(true);
    }
    const url = this.resolveUrl(refPath);
    const gltf = await this.gltfLoader.loadAsync(url);
    this.tracker.trackObject(gltf.scene);
    this.glbCache.set(refPath, gltf.scene);
    return gltf.scene.clone(true);
  }

  async loadTexture(refPath: string, options?: TextureLoadOptions): Promise<THREE.Texture> {
    const colorSpace = options?.colorSpace ?? "srgb";
    const wrap = options?.wrap ?? false;
    const cacheKey = `${refPath}|${colorSpace}|${wrap ? "wrap" : "clamp"}`;
    const cached = this.textureCache.get(cacheKey);
    if (cached) return cached;
    const url = this.resolveUrl(refPath);
    const tex = await this.textureLoader.loadAsync(url);
    tex.colorSpace = colorSpace === "linear" ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (wrap) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    this.tracker.track(tex);
    this.textureCache.set(cacheKey, tex);
    return tex;
  }

  async loadHdri(refPath: string): Promise<THREE.Texture> {
    const cached = this.hdriCache.get(refPath);
    if (cached) return cached;
    const url = this.resolveUrl(refPath);
    const raw = await this.rgbeLoader.loadAsync(url);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(raw);
    raw.dispose();
    pmrem.dispose();
    this.tracker.track(envRT);
    this.hdriCache.set(refPath, envRT.texture);
    return envRT.texture;
  }

  clearCache(): void {
    this.glbCache.clear();
    this.textureCache.clear();
    this.hdriCache.clear();
  }
}
