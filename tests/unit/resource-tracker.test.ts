import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { ResourceTracker } from "../../src/engine/ResourceTracker.js";

describe("ResourceTracker", () => {
  it("tracks and disposes arbitrary disposable resources exactly once", () => {
    const tracker = new ResourceTracker();
    const disposable = { dispose: vi.fn() };

    expect(tracker.track(disposable)).toBe(disposable);
    tracker.disposeAll();
    tracker.disposeAll();

    expect(disposable.dispose).toHaveBeenCalledTimes(1);
  });

  it("disposes geometries, materials and textures of tracked objects", () => {
    const tracker = new ResourceTracker();
    const texture = new THREE.Texture();
    const material = new THREE.MeshStandardMaterial({ map: texture });
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    const group = new THREE.Group();
    group.add(mesh);

    const geometrySpy = vi.spyOn(geometry, "dispose");
    const materialSpy = vi.spyOn(material, "dispose");
    const textureSpy = vi.spyOn(texture, "dispose");

    tracker.trackObject(group);
    tracker.disposeAll();

    expect(geometrySpy).toHaveBeenCalledTimes(1);
    expect(materialSpy).toHaveBeenCalledTimes(1);
    expect(textureSpy).toHaveBeenCalledTimes(1);
  });

  it("shares resources referenced by multiple meshes without double-disposing", () => {
    const tracker = new ResourceTracker();
    const geometry = new THREE.SphereGeometry(1, 8, 8);
    const material = new THREE.MeshBasicMaterial();
    const meshA = new THREE.Mesh(geometry, material);
    const meshB = new THREE.Mesh(geometry, material);

    const geometrySpy = vi.spyOn(geometry, "dispose");
    const materialSpy = vi.spyOn(material, "dispose");

    tracker.trackObject(meshA);
    tracker.trackObject(meshB);
    tracker.disposeAll();

    expect(geometrySpy).toHaveBeenCalledTimes(1);
    expect(materialSpy).toHaveBeenCalledTimes(1);
  });
});
