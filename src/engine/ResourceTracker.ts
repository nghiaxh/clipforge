import * as THREE from "three";

interface Disposable {
  dispose(): void;
}

export class ResourceTracker {
  private readonly disposables = new Set<Disposable>();

  track<T extends Disposable>(resource: T): T {
    this.disposables.add(resource);
    return resource;
  }

  trackObject(object: THREE.Object3D): void {
    object.traverse((node) => {
      if (
        node instanceof THREE.Mesh ||
        node instanceof THREE.Line ||
        node instanceof THREE.Points
      ) {
        if (node.geometry) {
          this.disposables.add(node.geometry);
        }
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of materials) {
          if (!mat) continue;
          this.disposables.add(mat);
          for (const value of Object.values(mat)) {
            if (value instanceof THREE.Texture) {
              this.disposables.add(value);
            }
          }
        }
      }
    });
  }

  disposeAll(): void {
    for (const resource of this.disposables) {
      resource.dispose();
    }
    this.disposables.clear();
  }
}
