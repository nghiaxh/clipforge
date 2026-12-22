import * as THREE from "three";
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from "three-bvh-csg";

export type CsgOperation = "union" | "subtract" | "intersect";

export class GeometryEngine {
  private readonly csgEvaluator = new Evaluator();

  constructor() {
    this.csgEvaluator.useGroups = false;
  }

  createTube(points: Array<[number, number, number]>, radius = 0.12, tubularSegments = 48): THREE.TubeGeometry {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return new THREE.TubeGeometry(curve, tubularSegments, radius, 14, false);
  }

  createExtrudedRect(
    width: number,
    height: number,
    depth: number,
    bevelSize = 0.04,
  ): THREE.ExtrudeGeometry {
    const hw = width / 2;
    const hh = height / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hh);
    shape.lineTo(hw, -hh);
    shape.lineTo(hw, hh);
    shape.lineTo(-hw, hh);
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevelSize > 0,
      bevelThickness: bevelSize,
      bevelSize,
      bevelSegments: 2,
    });
  }

  createTerrainSlice(
    width: number,
    depth: number,
    height: number,
    segments = 24,
    amplitude = 0.25,
  ): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(width, height, depth, segments, 4, segments);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > height * 0.45) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const bump =
          Math.sin(x * 0.65) * Math.cos(z * 0.55) * amplitude +
          Math.sin((x + z) * 0.35) * amplitude * 0.5;
        pos.setY(i, y + bump);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  booleanOp(
    baseGeo: THREE.BufferGeometry,
    cutterGeo: THREE.BufferGeometry,
    operation: CsgOperation,
    cutterPosition: [number, number, number] = [0, 0, 0],
  ): THREE.BufferGeometry {
    const brushA = new Brush(baseGeo);
    brushA.updateMatrixWorld();

    const brushB = new Brush(cutterGeo);
    brushB.position.set(...cutterPosition);
    brushB.updateMatrixWorld();

    const op =
      operation === "union"
        ? ADDITION
        : operation === "intersect"
          ? INTERSECTION
          : SUBTRACTION;

    const result = this.csgEvaluator.evaluate(brushA, brushB, op);
    const outGeo = result.geometry;
    outGeo.computeVertexNormals();
    return outGeo;
  }
}
