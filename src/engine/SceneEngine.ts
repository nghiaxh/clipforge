import * as THREE from "three";
import {
  parseSceneDefinition,
  type EntityDefinition,
  type MaterialDefinition,
  type SceneDefinition,
  type SceneSegment,
} from "@shared/schema/scene.schema.js";
import { createPrng } from "@shared/prng.js";
import type { ComponentInstance } from "@shared/types/component.js";
import type { EngineStats, FrameContext, GpuInfo, QualityPreset } from "@shared/types/core.js";
import { ComponentRegistry } from "@components/registry.js";
import { registerBuiltinComponents } from "@components/builtin/coreComponents.js";
import { ResourceTracker } from "./ResourceTracker.js";
import { AnimationEngine } from "./AnimationEngine.js";
import { RenderingEngine } from "./RenderingEngine.js";
import { AssetLoader } from "./AssetLoader.js";
import { OverlayEngine } from "./OverlayEngine.js";

export class SceneEngine {
  readonly registry = new ComponentRegistry();
  private readonly rendering: RenderingEngine;
  private readonly animation = new AnimationEngine();
  private readonly tracker = new ResourceTracker();
  private readonly assets: AssetLoader;
  private readonly overlays: OverlayEngine | null;

  private scene: THREE.Scene | null = null;
  private camera: THREE.Camera | null = null;
  private sceneDef: SceneDefinition | null = null;
  private componentInstances: ComponentInstance[] = [];
  private activeSegment?: SceneSegment;
  private quality?: QualityPreset;
  private totalFrames = 0;
  private lastShaderCompileMs = 0;

  constructor(canvas: HTMLCanvasElement, overlayRoot?: HTMLElement | null) {
    this.rendering = new RenderingEngine(canvas);
    this.assets = new AssetLoader(this.rendering.renderer, this.tracker);
    this.overlays = overlayRoot ? new OverlayEngine(overlayRoot) : null;
    registerBuiltinComponents(this.registry);
  }

  async loadScene(
    rawScene: SceneDefinition,
    options?: { quality?: QualityPreset },
  ): Promise<{ totalFrames: number; shaderCompileMs: number; gpuInfo: GpuInfo }> {
    const sceneDef = parseSceneDefinition(rawScene);
    this.disposeScene();
    this.sceneDef = sceneDef;
    this.totalFrames = Math.max(1, Math.round(sceneDef.video.durationSeconds * sceneDef.video.fps));

    this.quality = options?.quality;
    await this.renderFrame(0);
    return {
      totalFrames: this.totalFrames,
      shaderCompileMs: this.lastShaderCompileMs,
      gpuInfo: this.rendering.getGpuInfo(),
    };
  }

  private async activate(sceneDef: SceneDefinition, segment: SceneSegment): Promise<void> {
    this.disposeSegment();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(sceneDef.render.background);
    if (sceneDef.render.fog) {
      scene.fog = new THREE.Fog(
        sceneDef.render.fog.color,
        sceneDef.render.fog.near,
        sceneDef.render.fog.far,
      );
    }

    // Optional HDRI environment
    if (sceneDef.render.hdriAssetId) {
      const assetRef = sceneDef.assets.find((a) => a.id === sceneDef.render.hdriAssetId);
      const hdriPath = assetRef ? assetRef.ref : sceneDef.render.hdriAssetId;
      try {
        scene.environment = await this.assets.loadHdri(hdriPath);
      } catch (error) {
        console.warn(`ClipForge: HDRI ${assetRef?.id ?? hdriPath} (${hdriPath}): ${String(error)}`);
      }
    }

    const materialMap = this.createMaterials(sceneDef.materials);
    const camera = this.createCamera(segment, sceneDef.video.width, sceneDef.video.height);
    const cameraTarget = new THREE.Vector3(...segment.camera.target);
    camera.lookAt(cameraTarget);

    this.rendering.configure(sceneDef, scene, camera, this.quality);
    this.addLights(scene, segment);

    const entities = new Map<string, THREE.Object3D>();
    const compCtx = {
      scene,
      assets: this.assets,
      getMaterial: (id?: string, fallbackColor?: string) =>
        (id ? materialMap.get(id) : undefined) ??
        this.tracker.track(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(fallbackColor ?? "#38bdf8"),
            roughness: 0.45,
            metalness: 0.15,
          }),
        ),
      trackObject: (obj: THREE.Object3D) => this.tracker.trackObject(obj),
      trackDisposable: <T extends { dispose(): void }>(res: T) => this.tracker.track(res),
      createRng: (salt: string) => createPrng(sceneDef.seed, salt),
    };

    for (const entityDef of segment.entities) {
      if (entityDef.component) {
        const def = this.registry.get(entityDef.component);
        if (!def) {
          throw new Error(`Unknown component "${entityDef.component}" on entity "${entityDef.id}"`);
        }
        const validatedProps = def.schema.parse(entityDef.props ?? {});
        const instance = await def.create(validatedProps, compCtx);
        this.componentInstances.push(instance);
        if (instance.object3D) {
          instance.object3D.name = entityDef.name ?? entityDef.id;
          instance.object3D.position.set(...entityDef.transform.position);
          instance.object3D.rotation.set(...entityDef.transform.rotation);
          instance.object3D.scale.set(...entityDef.transform.scale);
          instance.object3D.visible = entityDef.visible;
          this.applyToonAndOutline(instance.object3D, entityDef);
          scene.add(instance.object3D);
          entities.set(entityDef.id, instance.object3D);
        }
      } else {
        const obj = this.createEntity(entityDef, materialMap);
        scene.add(obj);
        entities.set(entityDef.id, obj);
      }
    }

    for (const fx of segment.effects) {
      const def = this.registry.get(fx.component);
      if (!def) {
        throw new Error(`Unknown effect component "${fx.component}" on effect "${fx.id}"`);
      }
      const validatedProps = def.schema.parse(fx.props ?? {});
      const instance = await def.create(validatedProps, compCtx);
      this.componentInstances.push(instance);
      if (instance.object3D) {
        instance.object3D.name = fx.id;
        scene.add(instance.object3D);
        entities.set(fx.id, instance.object3D);
      }
    }

    this.tracker.trackObject(scene);

    const baseOffset = camera.position.clone().sub(cameraTarget);
    this.animation.build(segment.animations, {
      entities,
      camera,
      cameraTarget,
      cameraOrbitState: { baseOffset, angle: 0 },
    });

    this.overlays?.load(segment.overlays, sceneDef.video.width, sceneDef.video.height);

    this.scene = scene;
    this.camera = camera;

    if (typeof document !== "undefined" && document.fonts) {
      await document.fonts.ready;
    }

    this.lastShaderCompileMs = this.rendering.compile(scene, camera);
    this.activeSegment = segment;
  }

  async renderFrame(frameIndex: number): Promise<EngineStats> {
    if (!this.sceneDef) throw new Error("Scene is not loaded");
    const clamped = Math.max(0, Math.min(frameIndex, this.totalFrames - 1));
    const fps = this.sceneDef.video.fps;
    const time = clamped / fps;
    const segment = this.sceneDef.scenes.find(
      (s) => time >= s.startTime && time < s.startTime + s.duration - 1e-9,
    );
    const stage = this.rendering.renderer.domElement.parentElement;
    if (!segment) {
      if (this.activeSegment) this.disposeSegment();
      this.rendering.renderer.setClearColor(this.sceneDef.render.background);
      this.rendering.renderer.clear();
      stage?.style.removeProperty("--fade");
      this.lastShaderCompileMs = 0;
      return {
        drawCalls: 0,
        triangles: 0,
        geometries: 0,
        textures: 0,
        frameRenderMs: 0,
        shaderCompileMs: 0,
      };
    }
    if (segment !== this.activeSegment) await this.activate(this.sceneDef, segment);
    if (!this.scene || !this.camera) throw new Error("Segment is not loaded");
    const timeSeconds = time - segment.startTime;
    const fade = segment.transitionIn;
    const opacity =
      fade?.type === "fade" && fade.duration > 0 ? Math.max(0, 1 - timeSeconds / fade.duration) : 0;
    stage?.style.setProperty("--fade", String(opacity));
    const frame = clamped - Math.ceil(segment.startTime * fps - 1e-9);
    const totalFrames = Math.max(1, Math.round(segment.duration * fps));
    const frameCtx: FrameContext = {
      frameIndex: frame,
      totalFrames,
      fps,
      timeSeconds,
      progress: Math.min(1, frame / Math.max(1, totalFrames - 1)),
      seed: this.sceneDef.seed,
      width: this.sceneDef.video.width,
      height: this.sceneDef.video.height,
    };

    this.animation.seek(timeSeconds);
    for (const inst of this.componentInstances) {
      inst.update?.(frameCtx);
    }

    this.overlays?.update(frameCtx, this.camera);
    const frameRenderMs = this.rendering.render(this.scene, this.camera);

    const info = this.rendering.renderer.info;
    return {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      frameRenderMs,
      shaderCompileMs: this.lastShaderCompileMs,
    };
  }

  private disposeSegment(): void {
    this.activeSegment = undefined;
    for (const inst of this.componentInstances) {
      inst.dispose?.();
    }
    this.componentInstances = [];
    this.overlays?.clear();
    this.animation.dispose();
    this.rendering.disposeComposer();
    this.assets.clearCache();
    this.tracker.disposeAll();
    if (this.scene) {
      this.scene.clear();
      this.scene = null;
    }
    this.camera = null;
  }

  disposeScene(): void {
    this.disposeSegment();
    this.rendering.renderer.domElement.parentElement?.style.removeProperty("--fade");
    this.sceneDef = null;
    this.totalFrames = 0;
  }

  dispose(): void {
    this.disposeScene();
    this.rendering.dispose();
  }

  private createToonGradient(steps: number): THREE.DataTexture {
    const data = new Uint8Array(steps * 4);
    for (let i = 0; i < steps; i++) {
      const shade = Math.round(((i + 1) / steps) * 255);
      data[i * 4] = shade;
      data[i * 4 + 1] = shade;
      data[i * 4 + 2] = shade;
      data[i * 4 + 3] = 255;
    }
    const texture = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    this.tracker.track(texture);
    return texture;
  }

  private createMaterials(defs: MaterialDefinition[]): Map<string, THREE.Material> {
    const map = new Map<string, THREE.Material>();
    for (const def of defs) {
      if (def.preset === "toon") {
        const gradientMap = this.createToonGradient(def.toonSteps ?? 4);
        const mat = new THREE.MeshToonMaterial({
          color: new THREE.Color(def.color),
          gradientMap,
          opacity: def.opacity ?? 1,
          transparent: def.transparent ?? (def.opacity !== undefined && def.opacity < 1),
          emissive: def.emissive ? new THREE.Color(def.emissive) : new THREE.Color(0x000000),
          emissiveIntensity: def.emissiveIntensity ?? 0,
          wireframe: def.wireframe ?? false,
        });
        this.tracker.track(mat);
        map.set(def.id, mat);
        continue;
      }

      const defaults = this.materialPresetDefaults(def.preset);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(def.color),
        roughness: def.roughness ?? defaults.roughness,
        metalness: def.metalness ?? defaults.metalness,
        opacity: def.opacity ?? defaults.opacity,
        transparent: def.transparent ?? defaults.transparent,
        emissive: def.emissive ? new THREE.Color(def.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: def.emissiveIntensity ?? defaults.emissiveIntensity,
        wireframe: def.wireframe ?? false,
      });
      this.tracker.track(mat);
      map.set(def.id, mat);
    }
    return map;
  }

  private materialPresetDefaults(preset: MaterialDefinition["preset"]): {
    roughness: number;
    metalness: number;
    opacity: number;
    transparent: boolean;
    emissiveIntensity: number;
  } {
    switch (preset) {
      case "metal":
        return {
          roughness: 0.25,
          metalness: 0.9,
          opacity: 1,
          transparent: false,
          emissiveIntensity: 0,
        };
      case "glass":
        return {
          roughness: 0.08,
          metalness: 0.1,
          opacity: 0.35,
          transparent: true,
          emissiveIntensity: 0,
        };
      case "concrete":
        return {
          roughness: 0.9,
          metalness: 0.02,
          opacity: 1,
          transparent: false,
          emissiveIntensity: 0,
        };
      case "water":
        return {
          roughness: 0.12,
          metalness: 0.05,
          opacity: 0.72,
          transparent: true,
          emissiveIntensity: 0,
        };
      case "emissive":
        return {
          roughness: 0.35,
          metalness: 0.1,
          opacity: 1,
          transparent: false,
          emissiveIntensity: 1.5,
        };
      case "matte":
        return {
          roughness: 0.85,
          metalness: 0.0,
          opacity: 1,
          transparent: false,
          emissiveIntensity: 0,
        };
      default:
        return {
          roughness: 0.5,
          metalness: 0.1,
          opacity: 1,
          transparent: false,
          emissiveIntensity: 0,
        };
    }
  }

  private createCamera(segment: SceneSegment, width: number, height: number): THREE.Camera {
    const aspect = width / height;
    const camDef = segment.camera;
    if (camDef.type === "orthographic" || camDef.type === "isometric") {
      const frustum = 10 / camDef.zoom;
      const cam = new THREE.OrthographicCamera(
        (-frustum * aspect) / 2,
        (frustum * aspect) / 2,
        frustum / 2,
        -frustum / 2,
        camDef.near,
        camDef.far,
      );
      cam.position.set(...camDef.position);
      return cam;
    }

    const cam = new THREE.PerspectiveCamera(camDef.fov, aspect, camDef.near, camDef.far);
    cam.position.set(...camDef.position);
    return cam;
  }

  private addLights(scene: THREE.Scene, segment: SceneSegment): void {
    const shadowSize = this.rendering.getShadowMapSize();
    if (segment.lights.length === 0) {
      scene.add(new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.9));
      const key = new THREE.DirectionalLight(0xffffff, 2.0);
      key.position.set(8, 12, 8);
      key.castShadow = true;
      key.shadow.mapSize.set(shadowSize, shadowSize);
      scene.add(key);
      return;
    }

    for (const lightDef of segment.lights) {
      if (lightDef.type === "ambient") {
        scene.add(new THREE.AmbientLight(lightDef.color, lightDef.intensity));
      } else if (lightDef.type === "hemisphere") {
        scene.add(
          new THREE.HemisphereLight(lightDef.skyColor, lightDef.groundColor, lightDef.intensity),
        );
      } else if (lightDef.type === "directional") {
        const light = new THREE.DirectionalLight(lightDef.color, lightDef.intensity);
        light.position.set(...lightDef.position);
        light.castShadow = lightDef.castShadow;
        light.shadow.mapSize.set(shadowSize, shadowSize);
        light.shadow.camera.near = 0.5;
        light.shadow.camera.far = 60;
        light.shadow.camera.left = -12;
        light.shadow.camera.right = 12;
        light.shadow.camera.top = 12;
        light.shadow.camera.bottom = -12;
        light.shadow.bias = -0.0005;
        scene.add(light);
      } else if (lightDef.type === "point") {
        const light = new THREE.PointLight(lightDef.color, lightDef.intensity, lightDef.distance);
        light.position.set(...lightDef.position);
        light.castShadow = lightDef.castShadow;
        scene.add(light);
      }
    }
  }

  private createEntity(
    def: EntityDefinition,
    materialMap: Map<string, THREE.Material>,
  ): THREE.Object3D {
    const geometry = this.createGeometry(def.geometry);
    const material =
      (def.materialId ? materialMap.get(def.materialId) : undefined) ??
      this.tracker.track(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(def.color ?? "#38bdf8"),
          roughness: 0.45,
          metalness: 0.15,
        }),
      );

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = def.name ?? def.id;
    mesh.castShadow = def.castShadow;
    mesh.receiveShadow = def.receiveShadow;
    mesh.visible = def.visible;
    mesh.position.set(...def.transform.position);
    mesh.rotation.set(...def.transform.rotation);
    mesh.scale.set(...def.transform.scale);

    this.applyToonAndOutline(mesh, def);

    return mesh;
  }

  private applyToonAndOutline(root: THREE.Object3D, def: EntityDefinition): void {
    const meshes: THREE.Mesh[] = [];
    root.traverse((node) => {
      if (node instanceof THREE.Mesh && !node.userData.isOutline) {
        meshes.push(node);
      }
    });

    if (def.toon?.enabled) {
      const gradientMap = this.createToonGradient(def.toon.steps ?? 4);
      for (const mesh of meshes) {
        const convert = (orig: THREE.Material): THREE.Material => {
          const std = orig as THREE.MeshStandardMaterial;
          const toonMat = new THREE.MeshToonMaterial({
            color: std.color ? std.color.clone() : new THREE.Color("#cbd5e1"),
            map: std.map ?? null,
            gradientMap,
            opacity: orig.opacity,
            transparent: orig.transparent,
          });
          return this.tracker.track(toonMat);
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(convert)
          : convert(mesh.material);
      }
    }

    if (def.outline?.enabled) {
      const outlineMat = this.tracker.track(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(def.outline.color),
          side: THREE.BackSide,
        }),
      );
      const s = 1 + def.outline.thickness;
      for (const mesh of meshes) {
        const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
        outlineMesh.userData.isOutline = true;
        outlineMesh.scale.set(s, s, s);
        outlineMesh.castShadow = false;
        outlineMesh.receiveShadow = false;
        mesh.add(outlineMesh);
      }
    }
  }

  private createGeometry(geomDef: EntityDefinition["geometry"]): THREE.BufferGeometry {
    if (!geomDef) {
      return new THREE.BoxGeometry(1, 1, 1);
    }
    switch (geomDef.type) {
      case "box":
        return new THREE.BoxGeometry(geomDef.width, geomDef.height, geomDef.depth);
      case "sphere":
        return new THREE.SphereGeometry(
          geomDef.radius,
          geomDef.widthSegments,
          geomDef.heightSegments,
        );
      case "cylinder":
        return new THREE.CylinderGeometry(
          geomDef.radiusTop,
          geomDef.radiusBottom,
          geomDef.height,
          geomDef.radialSegments,
        );
      case "cone":
        return new THREE.ConeGeometry(geomDef.radius, geomDef.height, geomDef.radialSegments);
      case "plane":
        return new THREE.PlaneGeometry(geomDef.width, geomDef.height);
      case "torus":
        return new THREE.TorusGeometry(
          geomDef.radius,
          geomDef.tube,
          geomDef.radialSegments,
          geomDef.tubularSegments,
        );
    }
  }
}
