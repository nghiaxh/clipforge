import * as THREE from "three";
import {
  parseSceneDefinition,
  type EntityDefinition,
  type MaterialDefinition,
  type SceneDefinition,
  type SceneSegment,
} from "@shared/schema/scene.schema.js";
import type { EngineStats, GpuInfo, QualityPreset } from "@shared/types/core.js";
import { ResourceTracker } from "./ResourceTracker.js";
import { AnimationEngine } from "./AnimationEngine.js";
import { RenderingEngine } from "./RenderingEngine.js";

export class SceneEngine {
  private readonly rendering: RenderingEngine;
  private readonly animation = new AnimationEngine();
  private readonly tracker = new ResourceTracker();

  private scene: THREE.Scene | null = null;
  private camera: THREE.Camera | null = null;
  private sceneDef: SceneDefinition | null = null;
  private totalFrames = 0;
  private lastShaderCompileMs = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.rendering = new RenderingEngine(canvas);
  }

  async loadScene(
    rawScene: SceneDefinition,
    options?: { quality?: QualityPreset },
  ): Promise<{ totalFrames: number; shaderCompileMs: number; gpuInfo: GpuInfo }> {
    this.disposeScene();

    const sceneDef = parseSceneDefinition(rawScene);
    this.sceneDef = sceneDef;
    this.totalFrames = Math.max(1, Math.round(sceneDef.video.durationSeconds * sceneDef.video.fps));

    this.rendering.configure(sceneDef, options?.quality);

    const segment = sceneDef.scenes[0]!;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(sceneDef.render.background);

    const materialMap = this.createMaterials(sceneDef.materials);
    const camera = this.createCamera(segment, sceneDef.video.width, sceneDef.video.height);
    const cameraTarget = new THREE.Vector3(...segment.camera.target);
    camera.lookAt(cameraTarget);

    this.addLights(scene, segment);

    const entities = new Map<string, THREE.Object3D>();
    for (const entityDef of segment.entities) {
      const obj = this.createEntity(entityDef, materialMap);
      scene.add(obj);
      entities.set(entityDef.id, obj);
    }

    this.tracker.trackObject(scene);

    const baseOffset = camera.position.clone().sub(cameraTarget);
    this.animation.build(segment.animations, {
      entities,
      camera,
      cameraTarget,
      cameraOrbitState: { baseOffset, angle: 0 },
    });

    this.scene = scene;
    this.camera = camera;

    this.animation.seek(0);
    this.lastShaderCompileMs = this.rendering.compile(scene, camera);
    this.rendering.render(scene, camera);

    return {
      totalFrames: this.totalFrames,
      shaderCompileMs: this.lastShaderCompileMs,
      gpuInfo: this.rendering.getGpuInfo(),
    };
  }

  async renderFrame(frameIndex: number): Promise<EngineStats> {
    if (!this.scene || !this.camera || !this.sceneDef) {
      throw new Error("Scene is not loaded");
    }

    const clamped = Math.max(0, Math.min(frameIndex, this.totalFrames - 1));
    const timeSeconds = clamped / this.sceneDef.video.fps;

    this.animation.seek(timeSeconds);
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

  disposeScene(): void {
    this.animation.dispose();
    this.tracker.disposeAll();
    if (this.scene) {
      this.scene.clear();
      this.scene = null;
    }
    this.camera = null;
    this.sceneDef = null;
    this.totalFrames = 0;
  }

  dispose(): void {
    this.disposeScene();
    this.rendering.dispose();
  }

  private createMaterials(defs: MaterialDefinition[]): Map<string, THREE.Material> {
    const map = new Map<string, THREE.Material>();
    for (const def of defs) {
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
        return { roughness: 0.25, metalness: 0.9, opacity: 1, transparent: false, emissiveIntensity: 0 };
      case "glass":
        return { roughness: 0.08, metalness: 0.1, opacity: 0.35, transparent: true, emissiveIntensity: 0 };
      case "concrete":
        return { roughness: 0.9, metalness: 0.02, opacity: 1, transparent: false, emissiveIntensity: 0 };
      case "water":
        return { roughness: 0.12, metalness: 0.05, opacity: 0.72, transparent: true, emissiveIntensity: 0 };
      case "emissive":
        return { roughness: 0.35, metalness: 0.1, opacity: 1, transparent: false, emissiveIntensity: 1.5 };
      case "matte":
        return { roughness: 0.85, metalness: 0.0, opacity: 1, transparent: false, emissiveIntensity: 0 };
      default:
        return { roughness: 0.5, metalness: 0.1, opacity: 1, transparent: false, emissiveIntensity: 0 };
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
    return mesh;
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
