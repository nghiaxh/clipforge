import * as THREE from "three";
import gsap from "gsap";
import type { AnimationTrack } from "@shared/schema/scene.schema.js";

export interface AnimationTargets {
  entities: Map<string, THREE.Object3D>;
  camera: THREE.Camera;
  cameraTarget: THREE.Vector3;
  cameraOrbitState: {
    baseOffset: THREE.Vector3;
    angle: number;
  };
}

export class AnimationEngine {
  private timeline: gsap.core.Timeline | null = null;
  private targets: AnimationTargets | null = null;
  private hasOrbitAnimation = false;

  constructor() {
    gsap.ticker.lagSmoothing(0);
  }

  build(tracks: AnimationTrack[], targets: AnimationTargets): void {
    this.dispose();
    this.targets = targets;
    this.hasOrbitAnimation = false;

    const tl = gsap.timeline({ paused: true });

    for (const track of tracks) {
      const sorted = [...track.keyframes].sort((a, b) => a.time - b.time);
      if (sorted.length === 0) continue;

      if (track.target === "camera" && track.property === "camera.orbitAngle") {
        this.hasOrbitAnimation = true;
        this.addScalarTrack(tl, targets.cameraOrbitState, "angle", sorted);
        continue;
      }

      if (track.target === "camera" && track.property === "camera.position") {
        this.addVec3Track(tl, targets.camera.position, sorted);
        continue;
      }

      if (track.target === "camera" && track.property === "camera.target") {
        this.addVec3Track(tl, targets.cameraTarget, sorted);
        continue;
      }

      const entity = targets.entities.get(track.target);
      if (!entity) continue;

      if (track.property === "position") {
        this.addVec3Track(tl, entity.position, sorted);
      } else if (track.property === "rotation") {
        this.addVec3Track(tl, entity.rotation, sorted);
      } else if (track.property === "scale") {
        this.addVec3Track(tl, entity.scale, sorted);
      } else if (track.property === "visible") {
        this.addVisibilityTrack(tl, entity, sorted);
      } else if (
        track.property === "material.opacity" ||
        track.property === "material.emissiveIntensity"
      ) {
        this.addMaterialTrack(tl, entity, track.property, sorted);
      }
    }

    tl.time(0, false);
    this.timeline = tl;
  }

  seek(timeSeconds: number): void {
    if (!this.timeline || !this.targets) return;
    this.timeline.totalTime(Math.max(0, timeSeconds), false);

    if (this.hasOrbitAnimation) {
      const { baseOffset, angle } = this.targets.cameraOrbitState;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = baseOffset.x * cos - baseOffset.z * sin;
      const z = baseOffset.x * sin + baseOffset.z * cos;
      this.targets.camera.position.set(
        this.targets.cameraTarget.x + x,
        this.targets.cameraTarget.y + baseOffset.y,
        this.targets.cameraTarget.z + z,
      );
    }

    this.targets.camera.lookAt(this.targets.cameraTarget);
    this.targets.camera.updateMatrixWorld();
  }

  dispose(): void {
    if (this.timeline) {
      this.timeline.kill();
      this.timeline = null;
    }
    this.targets = null;
    this.hasOrbitAnimation = false;
  }

  private addVec3Track(
    tl: gsap.core.Timeline,
    vec: { x: number; y: number; z: number },
    keyframes: AnimationTrack["keyframes"],
  ): void {
    const first = keyframes[0];
    if (!first || !Array.isArray(first.value)) return;
    tl.set(vec, { x: first.value[0], y: first.value[1], z: first.value[2] }, first.time);

    for (let i = 1; i < keyframes.length; i++) {
      const prev = keyframes[i - 1]!;
      const curr = keyframes[i]!;
      if (!Array.isArray(curr.value)) continue;
      const duration = Math.max(0, curr.time - prev.time);
      tl.to(
        vec,
        {
          x: curr.value[0],
          y: curr.value[1],
          z: curr.value[2],
          duration,
          ease: prev.ease,
        },
        prev.time,
      );
    }
  }

  private addScalarTrack(
    tl: gsap.core.Timeline,
    obj: object,
    key: string,
    keyframes: AnimationTrack["keyframes"],
  ): void {
    const first = keyframes[0];
    if (!first || typeof first.value !== "number") return;
    tl.set(obj, { [key]: first.value }, first.time);

    for (let i = 1; i < keyframes.length; i++) {
      const prev = keyframes[i - 1]!;
      const curr = keyframes[i]!;
      if (typeof curr.value !== "number") continue;
      const duration = Math.max(0, curr.time - prev.time);
      tl.to(obj, { [key]: curr.value, duration, ease: prev.ease }, prev.time);
    }
  }

  private addVisibilityTrack(
    tl: gsap.core.Timeline,
    entity: THREE.Object3D,
    keyframes: AnimationTrack["keyframes"],
  ): void {
    for (const kf of keyframes) {
      if (typeof kf.value !== "boolean") continue;
      tl.set(entity, { visible: kf.value }, kf.time);
    }
  }

  private addMaterialTrack(
    tl: gsap.core.Timeline,
    entity: THREE.Object3D,
    property: "material.opacity" | "material.emissiveIntensity",
    keyframes: AnimationTrack["keyframes"],
  ): void {
    const materials: THREE.MeshStandardMaterial[] = [];
    entity.traverse((node) => {
      if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) {
        materials.push(node.material);
      }
    });
    if (materials.length === 0) return;

    const field = property === "material.opacity" ? "opacity" : "emissiveIntensity";
    const first = keyframes[0];
    if (!first || typeof first.value !== "number") return;

    for (const mat of materials) {
      if (field === "opacity") {
        mat.transparent = true;
      }
      tl.set(mat, { [field]: first.value }, first.time);
      for (let i = 1; i < keyframes.length; i++) {
        const prev = keyframes[i - 1]!;
        const curr = keyframes[i]!;
        if (typeof curr.value !== "number") continue;
        const duration = Math.max(0, curr.time - prev.time);
        tl.to(mat, { [field]: curr.value, duration, ease: prev.ease }, prev.time);
      }
    }
  }
}
