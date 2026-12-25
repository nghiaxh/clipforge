import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";

/**
 * Generates self-contained local assets for ClipForge under CC0-1.0:
 * - assets/models/*.glb (valid binary glTF 2.0)
 * - assets/hdri/*.hdr (valid Radiance RGBE .hdr)
 * - assets/audio/*.wav (valid 16-bit PCM WAV)
 * - assets/textures/*.png (valid PNG)
 * - assets/manifest.json (with sha256 checksums)
 */

type Vec2 = [number, number];
type Vec3 = [number, number, number];

interface GeometryData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array | Uint32Array;
}

interface MaterialSpec {
  name: string;
  baseColorFactor: [number, number, number, number];
  metallicFactor: number;
  roughnessFactor: number;
  emissiveFactor?: Vec3;
}

type ShapeSpec =
  | { kind: "box"; size: Vec3 }
  | { kind: "roundedBox"; size: Vec3; radius: number; segments?: number }
  | {
      kind: "cylinder";
      radiusTop: number;
      radiusBottom: number;
      height: number;
      segments?: number;
      openEnded?: boolean;
    }
  | { kind: "sphere"; radius: number; widthSegments?: number; heightSegments?: number }
  | {
      kind: "torus";
      radius: number;
      tube: number;
      radialSegments?: number;
      tubularSegments?: number;
    }
  | { kind: "lathe"; points: Vec2[]; segments?: number }
  | {
      kind: "gear";
      teeth: number;
      outerRadius: number;
      rootRadius: number;
      innerRadius: number;
      thickness: number;
    };

interface PartSpec {
  shape: ShapeSpec;
  position?: Vec3;
  rotation?: Vec3;
  material: number;
}

function makeIndices(idx: number[], vertexCount: number): Uint16Array | Uint32Array {
  return vertexCount > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
}

function createBoxGeometryData(sx: number, sy: number, sz: number): GeometryData {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;

  const faces: Array<{ n: Vec3; v: Vec3[]; uv: Vec2[] }> = [
    {
      n: [0, 0, 1],
      v: [
        [-hx, -hy, hz],
        [hx, -hy, hz],
        [hx, hy, hz],
        [-hx, hy, hz],
      ],
      uv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    },
    {
      n: [0, 0, -1],
      v: [
        [hx, -hy, -hz],
        [-hx, -hy, -hz],
        [-hx, hy, -hz],
        [hx, hy, -hz],
      ],
      uv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    },
    {
      n: [0, 1, 0],
      v: [
        [-hx, hy, hz],
        [hx, hy, hz],
        [hx, hy, -hz],
        [-hx, hy, -hz],
      ],
      uv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    },
    {
      n: [0, -1, 0],
      v: [
        [-hx, -hy, -hz],
        [hx, -hy, -hz],
        [hx, -hy, hz],
        [-hx, -hy, hz],
      ],
      uv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    },
    {
      n: [1, 0, 0],
      v: [
        [hx, -hy, hz],
        [hx, -hy, -hz],
        [hx, hy, -hz],
        [hx, hy, hz],
      ],
      uv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    },
    {
      n: [-1, 0, 0],
      v: [
        [-hx, -hy, -hz],
        [-hx, -hy, hz],
        [-hx, hy, hz],
        [-hx, hy, -hz],
      ],
      uv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    },
  ];

  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  faces.forEach((face, fIdx) => {
    const base = fIdx * 4;
    for (let i = 0; i < 4; i++) {
      const vert = face.v[i]!;
      const t = face.uv[i]!;
      pos.push(vert[0], vert[1], vert[2]);
      norm.push(face.n[0], face.n[1], face.n[2]);
      uv.push(t[0], t[1]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

function createRoundedBoxGeometryData(
  sx: number,
  sy: number,
  sz: number,
  radius: number,
  segments = 4,
): GeometryData {
  const r = Math.min(radius, sx / 2 - 1e-4, sy / 2 - 1e-4, sz / 2 - 1e-4);
  const ix = sx / 2 - r;
  const iy = sy / 2 - r;
  const iz = sz / 2 - r;

  const grid = segments * 2 + 1;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  // Map a cube face point (u, v in [-1, 1]) onto a rounded box surface
  const faceAxes: Array<{ right: Vec3; up: Vec3; forward: Vec3 }> = [
    { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1] }, // +Z
    { right: [-1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] }, // -Z
    { right: [0, 0, -1], up: [0, 1, 0], forward: [1, 0, 0] }, // +X
    { right: [0, 0, 1], up: [0, 1, 0], forward: [-1, 0, 0] }, // -X
    { right: [1, 0, 0], up: [0, 0, -1], forward: [0, 1, 0] }, // +Y
    { right: [1, 0, 0], up: [0, 0, 1], forward: [0, -1, 0] }, // -Y
  ];

  const halfSizes: Vec3 = [sx / 2, sy / 2, sz / 2];
  const innerSizes: Vec3 = [ix, iy, iz];

  for (const face of faceAxes) {
    const base = pos.length / 3;
    for (let j = 0; j <= grid; j++) {
      const tv = j / grid;
      const v = tv * 2 - 1;
      for (let i = 0; i <= grid; i++) {
        const tu = i / grid;
        const u = tu * 2 - 1;

        const cx =
          (face.right[0] * u + face.up[0] * v + face.forward[0]) * halfSizes[0];
        const cy =
          (face.right[1] * u + face.up[1] * v + face.forward[1]) * halfSizes[1];
        const cz =
          (face.right[2] * u + face.up[2] * v + face.forward[2]) * halfSizes[2];

        const clampedX = Math.max(-innerSizes[0], Math.min(innerSizes[0], cx));
        const clampedY = Math.max(-innerSizes[1], Math.min(innerSizes[1], cy));
        const clampedZ = Math.max(-innerSizes[2], Math.min(innerSizes[2], cz));

        let dx = cx - clampedX;
        let dy = cy - clampedY;
        let dz = cz - clampedZ;
        const len = Math.hypot(dx, dy, dz);
        if (len > 1e-6) {
          dx /= len;
          dy /= len;
          dz /= len;
        } else {
          dx = face.forward[0];
          dy = face.forward[1];
          dz = face.forward[2];
        }

        pos.push(clampedX + dx * r, clampedY + dy * r, clampedZ + dz * r);
        norm.push(dx, dy, dz);
        uv.push(tu, tv);
      }
    }

    const stride = grid + 1;
    for (let j = 0; j < grid; j++) {
      for (let i = 0; i < grid; i++) {
        const a = base + j * stride + i;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: makeIndices(idx, pos.length / 3),
  };
}

function createCylinderGeometryData(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments = 32,
  openEnded = false,
): GeometryData {
  const half = height / 2;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const slopeY = radiusBottom - radiusTop;

  for (let i = 0; i < radialSegments; i++) {
    const u0 = i / radialSegments;
    const u1 = (i + 1) / radialSegments;
    const a0 = u0 * Math.PI * 2;
    const a1 = u1 * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const n0len = Math.hypot(height * c0, slopeY, height * s0) || 1;
    const n1len = Math.hypot(height * c1, slopeY, height * s1) || 1;
    const n0: Vec3 = [(height * c0) / n0len, slopeY / n0len, (height * s0) / n0len];
    const n1: Vec3 = [(height * c1) / n1len, slopeY / n1len, (height * s1) / n1len];

    const base = pos.length / 3;
    const verts: Array<{ p: Vec3; n: Vec3; t: Vec2 }> = [
      { p: [radiusBottom * c0, -half, radiusBottom * s0], n: n0, t: [u0, 0] },
      { p: [radiusBottom * c1, -half, radiusBottom * s1], n: n1, t: [u1, 0] },
      { p: [radiusTop * c1, half, radiusTop * s1], n: n1, t: [u1, 1] },
      { p: [radiusTop * c0, half, radiusTop * s0], n: n0, t: [u0, 1] },
    ];
    for (const vert of verts) {
      pos.push(vert.p[0], vert.p[1], vert.p[2]);
      norm.push(vert.n[0], vert.n[1], vert.n[2]);
      uv.push(vert.t[0], vert.t[1]);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  if (!openEnded && radiusTop > 0) {
    for (let i = 0; i < radialSegments; i++) {
      const a0 = (i / radialSegments) * Math.PI * 2;
      const a1 = ((i + 1) / radialSegments) * Math.PI * 2;
      const base = pos.length / 3;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      pos.push(0, half, 0, radiusTop * c1, half, radiusTop * s1, radiusTop * c0, half, radiusTop * s0);
      norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      uv.push(0.5, 0.5, 0.5 + 0.5 * c1, 0.5 + 0.5 * s1, 0.5 + 0.5 * c0, 0.5 + 0.5 * s0);
      idx.push(base, base + 1, base + 2);
    }
  }

  if (!openEnded && radiusBottom > 0) {
    for (let i = 0; i < radialSegments; i++) {
      const a0 = (i / radialSegments) * Math.PI * 2;
      const a1 = ((i + 1) / radialSegments) * Math.PI * 2;
      const base = pos.length / 3;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      pos.push(
        0,
        -half,
        0,
        radiusBottom * c0,
        -half,
        radiusBottom * s0,
        radiusBottom * c1,
        -half,
        radiusBottom * s1,
      );
      norm.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
      uv.push(0.5, 0.5, 0.5 + 0.5 * c0, 0.5 + 0.5 * s0, 0.5 + 0.5 * c1, 0.5 + 0.5 * s1);
      idx.push(base, base + 1, base + 2);
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: makeIndices(idx, pos.length / 3),
  };
}

function createSphereGeometryData(
  radius: number,
  widthSegments = 32,
  heightSegments = 20,
): GeometryData {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let iy = 0; iy <= heightSegments; iy++) {
    const v = iy / heightSegments;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    for (let ix = 0; ix <= widthSegments; ix++) {
      const u = ix / widthSegments;
      const theta = u * Math.PI * 2;
      const nx = -Math.cos(theta) * sinPhi;
      const ny = cosPhi;
      const nz = Math.sin(theta) * sinPhi;
      pos.push(nx * radius, ny * radius, nz * radius);
      norm.push(nx, ny, nz);
      uv.push(u, 1 - v);
    }
  }

  const stride = widthSegments + 1;
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < widthSegments; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (iy !== 0) idx.push(a, c, b);
      if (iy !== heightSegments - 1) idx.push(b, c, d);
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: makeIndices(idx, pos.length / 3),
  };
}

function createTorusGeometryData(
  radius: number,
  tube: number,
  radialSegments = 16,
  tubularSegments = 40,
): GeometryData {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let j = 0; j <= radialSegments; j++) {
    const v = (j / radialSegments) * Math.PI * 2;
    const cosV = Math.cos(v);
    const sinV = Math.sin(v);
    for (let i = 0; i <= tubularSegments; i++) {
      const u = (i / tubularSegments) * Math.PI * 2;
      const cosU = Math.cos(u);
      const sinU = Math.sin(u);

      const x = (radius + tube * cosV) * cosU;
      const y = (radius + tube * cosV) * sinU;
      const z = tube * sinV;

      const cx = radius * cosU;
      const cy = radius * sinU;
      const nx = x - cx;
      const ny = y - cy;
      const nz = z;
      const len = Math.hypot(nx, ny, nz) || 1;

      pos.push(x, y, z);
      norm.push(nx / len, ny / len, nz / len);
      uv.push(i / tubularSegments, j / radialSegments);
    }
  }

  const stride = tubularSegments + 1;
  for (let j = 0; j < radialSegments; j++) {
    for (let i = 0; i < tubularSegments; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: makeIndices(idx, pos.length / 3),
  };
}

function createLatheGeometryData(points: Vec2[], segments = 36): GeometryData {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const nPts = points.length;
  // Compute per-segment 2D outward normals for crisp profile shading
  for (let s = 0; s < nPts - 1; s++) {
    const [r0, y0] = points[s]!;
    const [r1, y1] = points[s + 1]!;
    const dr = r1 - r0;
    const dy = y1 - y0;
    const segLen = Math.hypot(dr, dy) || 1;
    // Outward normal in (r, y) plane: (dy, -dr)
    const nr = dy / segLen;
    const ny = -dr / segLen;

    const v0 = s / (nPts - 1);
    const v1 = (s + 1) / (nPts - 1);

    for (let i = 0; i < segments; i++) {
      const u0 = i / segments;
      const u1 = (i + 1) / segments;
      const a0 = u0 * Math.PI * 2;
      const a1 = u1 * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      const n0: Vec3 = [nr * c0, ny, nr * s0];
      const n1: Vec3 = [nr * c1, ny, nr * s1];

      const base = pos.length / 3;
      const verts: Array<{ p: Vec3; n: Vec3; t: Vec2 }> = [
        { p: [r0 * c0, y0, r0 * s0], n: n0, t: [u0, v0] },
        { p: [r0 * c1, y0, r0 * s1], n: n1, t: [u1, v0] },
        { p: [r1 * c1, y1, r1 * s1], n: n1, t: [u1, v1] },
        { p: [r1 * c0, y1, r1 * s0], n: n0, t: [u0, v1] },
      ];
      for (const vert of verts) {
        pos.push(vert.p[0], vert.p[1], vert.p[2]);
        norm.push(vert.n[0], vert.n[1], vert.n[2]);
        uv.push(vert.t[0], vert.t[1]);
      }
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: makeIndices(idx, pos.length / 3),
  };
}

function createGearGeometryData(
  teeth: number,
  outerRadius: number,
  rootRadius: number,
  innerRadius: number,
  thickness: number,
): GeometryData {
  const half = thickness / 2;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  // Build 4-point-per-tooth outer ring profile (trapezoidal involute approximation)
  const outerRing: Vec2[] = [];
  const innerRing: Vec2[] = [];
  const pitch = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a = i * pitch;
    const angles = [
      a,
      a + pitch * 0.16,
      a + pitch * 0.42,
      a + pitch * 0.58,
    ];
    const radii = [rootRadius, outerRadius, outerRadius, rootRadius];
    for (let k = 0; k < 4; k++) {
      const ang = angles[k]!;
      const rad = radii[k]!;
      outerRing.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
      innerRing.push([Math.cos(ang) * innerRadius, Math.sin(ang) * innerRadius]);
    }
  }

  const count = outerRing.length;

  // Top and bottom annular faces
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const o0 = outerRing[i]!;
    const o1 = outerRing[j]!;
    const in0 = innerRing[i]!;
    const in1 = innerRing[j]!;

    // Top face (+Y)
    const tb = pos.length / 3;
    const topPts: Vec2[] = [in0, o0, o1, in1];
    for (const [x, z] of topPts) {
      pos.push(x, half, z);
      norm.push(0, 1, 0);
      uv.push(0.5 + x / (outerRadius * 2), 0.5 + z / (outerRadius * 2));
    }
    idx.push(tb, tb + 2, tb + 1, tb, tb + 3, tb + 2);

    // Bottom face (-Y)
    const bb = pos.length / 3;
    for (const [x, z] of topPts) {
      pos.push(x, -half, z);
      norm.push(0, -1, 0);
      uv.push(0.5 + x / (outerRadius * 2), 0.5 + z / (outerRadius * 2));
    }
    idx.push(bb, bb + 1, bb + 2, bb, bb + 2, bb + 3);

    // Outer side wall
    const odx = o1[0] - o0[0];
    const odz = o1[1] - o0[1];
    const olen = Math.hypot(odx, odz) || 1;
    const onx = odz / olen;
    const onz = -odx / olen;
    const ob = pos.length / 3;
    const u0 = i / count;
    const u1 = (i + 1) / count;
    pos.push(o0[0], -half, o0[1], o1[0], -half, o1[1], o1[0], half, o1[1], o0[0], half, o0[1]);
    norm.push(onx, 0, onz, onx, 0, onz, onx, 0, onz, onx, 0, onz);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
    idx.push(ob, ob + 2, ob + 1, ob, ob + 3, ob + 2);

    // Inner bore wall (inward-facing)
    const idx0 = in1[0] - in0[0];
    const idz0 = in1[1] - in0[1];
    const ilen = Math.hypot(idx0, idz0) || 1;
    const inx = -idz0 / ilen;
    const inz = idx0 / ilen;
    const ib = pos.length / 3;
    pos.push(
      in0[0],
      -half,
      in0[1],
      in1[0],
      -half,
      in1[1],
      in1[0],
      half,
      in1[1],
      in0[0],
      half,
      in0[1],
    );
    norm.push(inx, 0, inz, inx, 0, inz, inx, 0, inz, inx, 0, inz);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
    idx.push(ib, ib + 1, ib + 2, ib, ib + 2, ib + 3);
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: makeIndices(idx, pos.length / 3),
  };
}

function createShapeGeometry(shape: ShapeSpec): GeometryData {
  switch (shape.kind) {
    case "box":
      return createBoxGeometryData(shape.size[0], shape.size[1], shape.size[2]);
    case "roundedBox":
      return createRoundedBoxGeometryData(
        shape.size[0],
        shape.size[1],
        shape.size[2],
        shape.radius,
        shape.segments ?? 4,
      );
    case "cylinder":
      return createCylinderGeometryData(
        shape.radiusTop,
        shape.radiusBottom,
        shape.height,
        shape.segments ?? 32,
        shape.openEnded ?? false,
      );
    case "sphere":
      return createSphereGeometryData(
        shape.radius,
        shape.widthSegments ?? 32,
        shape.heightSegments ?? 20,
      );
    case "torus":
      return createTorusGeometryData(
        shape.radius,
        shape.tube,
        shape.radialSegments ?? 16,
        shape.tubularSegments ?? 40,
      );
    case "lathe":
      return createLatheGeometryData(shape.points, shape.segments ?? 36);
    case "gear":
      return createGearGeometryData(
        shape.teeth,
        shape.outerRadius,
        shape.rootRadius,
        shape.innerRadius,
        shape.thickness,
      );
  }
}

function rotateVector(x: number, y: number, z: number, rotation: Vec3): Vec3 {
  const [rx, ry, rz] = rotation;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  // Rz * Ry * Rx
  const y1 = y * cx - z * sx;
  const z1 = y * sx + z * cx;
  const x2 = x * cy + z1 * sy;
  const z2 = -x * sy + z1 * cy;
  return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
}

function buildGlb(modelName: string, materials: MaterialSpec[], parts: PartSpec[]): Buffer {
  const binChunks: Buffer[] = [];
  const bufferViews: Array<Record<string, number>> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const primitives: Array<Record<string, unknown>> = [];

  let binLength = 0;
  function appendChunk(buf: Buffer): number {
    const pad = (4 - (binLength % 4)) % 4;
    if (pad > 0) {
      binChunks.push(Buffer.alloc(pad));
      binLength += pad;
    }
    const offset = binLength;
    binChunks.push(buf);
    binLength += buf.length;
    return offset;
  }

  let accessorBase = 0;

  for (const part of parts) {
    const raw = createShapeGeometry(part.shape);
    const vertexCount = raw.positions.length / 3;
    const rotation = part.rotation ?? [0, 0, 0];
    const translation = part.position ?? [0, 0, 0];

    const positions = new Float32Array(raw.positions.length);
    const normals = new Float32Array(raw.normals.length);

    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity;
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;

    for (let i = 0; i < vertexCount; i++) {
      const o = i * 3;
      const px = raw.positions[o]!;
      const py = raw.positions[o + 1]!;
      const pz = raw.positions[o + 2]!;
      const rp = rotateVector(px, py, pz, rotation);
      const x = rp[0] + translation[0];
      const y = rp[1] + translation[1];
      const z = rp[2] + translation[2];
      positions[o] = x;
      positions[o + 1] = y;
      positions[o + 2] = z;

      const nx = raw.normals[o]!;
      const ny = raw.normals[o + 1]!;
      const nz = raw.normals[o + 2]!;
      const rn = rotateVector(nx, ny, nz, rotation);
      normals[o] = rn[0];
      normals[o + 1] = rn[1];
      normals[o + 2] = rn[2];

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      maxZ = Math.max(maxZ, z);
    }

    const posBuf = Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength);
    const normBuf = Buffer.from(normals.buffer, normals.byteOffset, normals.byteLength);
    const uvBuf = Buffer.from(raw.uvs.buffer, raw.uvs.byteOffset, raw.uvs.byteLength);
    const idxBuf = Buffer.from(raw.indices.buffer, raw.indices.byteOffset, raw.indices.byteLength);

    const posOffset = appendChunk(posBuf);
    bufferViews.push({ buffer: 0, byteOffset: posOffset, byteLength: posBuf.length, target: 34962 });
    const normOffset = appendChunk(normBuf);
    bufferViews.push({
      buffer: 0,
      byteOffset: normOffset,
      byteLength: normBuf.length,
      target: 34962,
    });
    const uvOffset = appendChunk(uvBuf);
    bufferViews.push({ buffer: 0, byteOffset: uvOffset, byteLength: uvBuf.length, target: 34962 });
    const idxOffset = appendChunk(idxBuf);
    bufferViews.push({ buffer: 0, byteOffset: idxOffset, byteLength: idxBuf.length, target: 34963 });

    const posView = bufferViews.length - 4;
    const normView = bufferViews.length - 3;
    const uvView = bufferViews.length - 2;
    const idxView = bufferViews.length - 1;

    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: vertexCount,
      type: "VEC3",
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: vertexCount,
      type: "VEC3",
    });
    accessors.push({
      bufferView: uvView,
      componentType: 5126,
      count: vertexCount,
      type: "VEC2",
    });
    accessors.push({
      bufferView: idxView,
      componentType: raw.indices instanceof Uint32Array ? 5125 : 5123,
      count: raw.indices.length,
      type: "SCALAR",
    });

    primitives.push({
      attributes: {
        POSITION: accessorBase,
        NORMAL: accessorBase + 1,
        TEXCOORD_0: accessorBase + 2,
      },
      indices: accessorBase + 3,
      material: part.material,
    });
    accessorBase += 4;
  }

  const binBuffer = Buffer.concat(binChunks);
  if (binBuffer.length % 4 !== 0) {
    throw new Error(`GLB bin chunk is not 4-byte aligned for ${modelName}`);
  }

  const gltf = {
    asset: { version: "2.0", generator: "ClipForge Asset Generator" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: modelName }],
    materials: materials.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: m.baseColorFactor,
        metallicFactor: m.metallicFactor,
        roughnessFactor: m.roughnessFactor,
      },
      ...(m.emissiveFactor ? { emissiveFactor: m.emissiveFactor } : {}),
    })),
    meshes: [
      {
        name: `${modelName}Mesh`,
        primitives,
      },
    ],
    buffers: [{ byteLength: binBuffer.length }],
    bufferViews,
    accessors,
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binBuffer.length;
  const out = Buffer.alloc(totalLength);
  let offset = 0;

  // GLB Header
  out.writeUInt32LE(0x46546c67, offset);
  offset += 4; // 'glTF'
  out.writeUInt32LE(2, offset);
  offset += 4;
  out.writeUInt32LE(totalLength, offset);
  offset += 4;

  // JSON Chunk
  out.writeUInt32LE(jsonChunk.length, offset);
  offset += 4;
  out.writeUInt32LE(0x4e4f534a, offset);
  offset += 4; // 'JSON'
  jsonChunk.copy(out, offset);
  offset += jsonChunk.length;

  // BIN Chunk
  out.writeUInt32LE(binBuffer.length, offset);
  offset += 4;
  out.writeUInt32LE(0x004e4942, offset);
  offset += 4; // 'BIN\0'
  binBuffer.copy(out, offset);

  return out;
}

function buildSpeakerGlb(): Buffer {
  const feet: PartSpec[] = ([-0.44, 0.44] as const).flatMap((x) =>
    ([-0.3, 0.3] as const).map((z) => ({
      shape: { kind: "cylinder", radiusTop: 0.08, radiusBottom: 0.09, height: 0.06, segments: 24 } as ShapeSpec,
      position: [x, 0.03, z] as Vec3,
      material: 2,
    })),
  );
  const topButtons: PartSpec[] = ([-0.18, 0, 0.18] as const).map((x) => ({
    shape: { kind: "cylinder", radiusTop: 0.045, radiusBottom: 0.05, height: 0.025, segments: 24 },
    position: [x, 1.845, 0.12],
    material: 3,
  }));

  return buildGlb(
    "ClipForgeSpeaker",
    [
      { name: "CabinetMatte", baseColorFactor: [0.14, 0.16, 0.2, 1.0], metallicFactor: 0.35, roughnessFactor: 0.42 },
      { name: "BaffleDark", baseColorFactor: [0.06, 0.07, 0.09, 1.0], metallicFactor: 0.2, roughnessFactor: 0.65 },
      { name: "RubberSurround", baseColorFactor: [0.04, 0.04, 0.05, 1.0], metallicFactor: 0.05, roughnessFactor: 0.78 },
      { name: "BrushedAluminum", baseColorFactor: [0.76, 0.79, 0.84, 1.0], metallicFactor: 0.92, roughnessFactor: 0.22 },
      { name: "WooferCone", baseColorFactor: [0.16, 0.18, 0.22, 1.0], metallicFactor: 0.45, roughnessFactor: 0.36 },
      {
        name: "StatusLed",
        baseColorFactor: [0.22, 0.78, 1.0, 1.0],
        metallicFactor: 0.0,
        roughnessFactor: 0.2,
        emissiveFactor: [0.25, 0.85, 1.0],
      },
    ],
    [
      ...feet,
      // Main rounded cabinet
      { shape: { kind: "roundedBox", size: [1.18, 1.76, 0.88], radius: 0.09, segments: 4 }, position: [0, 0.94, 0], material: 0 },
      // Front inset baffle plate
      { shape: { kind: "roundedBox", size: [1.0, 1.56, 0.06], radius: 0.03, segments: 3 }, position: [0, 0.94, 0.43], material: 1 },
      // Woofer metallic bezel + rubber surround + concave cone + dust cap
      { shape: { kind: "torus", radius: 0.37, tube: 0.024, radialSegments: 16, tubularSegments: 44 }, position: [0, 0.68, 0.465], material: 3 },
      { shape: { kind: "torus", radius: 0.32, tube: 0.036, radialSegments: 16, tubularSegments: 44 }, position: [0, 0.68, 0.455], material: 2 },
      {
        shape: {
          kind: "lathe",
          points: [
            [0.1, -0.09],
            [0.2, -0.05],
            [0.31, 0.0],
          ],
          segments: 40,
        },
        position: [0, 0.68, 0.455],
        rotation: [Math.PI / 2, 0, 0],
        material: 4,
      },
      { shape: { kind: "sphere", radius: 0.105, widthSegments: 28, heightSegments: 16 }, position: [0, 0.68, 0.39], material: 2 },
      // Tweeter waveguide horn + dome
      { shape: { kind: "torus", radius: 0.19, tube: 0.016, radialSegments: 14, tubularSegments: 36 }, position: [0, 1.38, 0.465], material: 3 },
      {
        shape: {
          kind: "lathe",
          points: [
            [0.08, -0.04],
            [0.14, -0.02],
            [0.185, 0.0],
          ],
          segments: 36,
        },
        position: [0, 1.38, 0.46],
        rotation: [Math.PI / 2, 0, 0],
        material: 3,
      },
      { shape: { kind: "sphere", radius: 0.082, widthSegments: 24, heightSegments: 16 }, position: [0, 1.38, 0.425], material: 4 },
      // Bass reflex port
      { shape: { kind: "torus", radius: 0.08, tube: 0.014, radialSegments: 12, tubularSegments: 28 }, position: [0, 0.24, 0.46], material: 2 },
      // Top control plate + buttons + LED bar
      { shape: { kind: "roundedBox", size: [0.68, 0.025, 0.26], radius: 0.01, segments: 2 }, position: [0, 1.825, 0.12], material: 1 },
      ...topButtons,
      { shape: { kind: "roundedBox", size: [0.22, 0.014, 0.018], radius: 0.005, segments: 2 }, position: [0, 1.65, 0.462], material: 5 },
    ],
  );
}

function buildCameraGlb(): Buffer {
  return buildGlb(
    "ClipForgeCamera",
    [
      { name: "MagnesiumBody", baseColorFactor: [0.11, 0.12, 0.14, 1.0], metallicFactor: 0.65, roughnessFactor: 0.36 },
      { name: "Leatherette", baseColorFactor: [0.06, 0.06, 0.07, 1.0], metallicFactor: 0.05, roughnessFactor: 0.82 },
      { name: "LensAnodized", baseColorFactor: [0.07, 0.08, 0.1, 1.0], metallicFactor: 0.82, roughnessFactor: 0.24 },
      { name: "ChromeAccent", baseColorFactor: [0.84, 0.86, 0.9, 1.0], metallicFactor: 0.95, roughnessFactor: 0.15 },
      { name: "LensGlass", baseColorFactor: [0.08, 0.28, 0.52, 1.0], metallicFactor: 0.92, roughnessFactor: 0.04 },
      { name: "RedRing", baseColorFactor: [0.78, 0.12, 0.14, 1.0], metallicFactor: 0.5, roughnessFactor: 0.25 },
    ],
    [
      // Main rounded body
      { shape: { kind: "roundedBox", size: [1.58, 0.98, 0.68], radius: 0.08, segments: 4 }, position: [0, 0.49, 0], material: 0 },
      // Ergonomic right-hand grip
      { shape: { kind: "roundedBox", size: [0.34, 0.92, 0.82], radius: 0.12, segments: 4 }, position: [0.68, 0.48, 0.1], material: 1 },
      // Pentaprism top housing
      { shape: { kind: "roundedBox", size: [0.58, 0.3, 0.54], radius: 0.06, segments: 3 }, position: [-0.04, 1.08, -0.02], material: 0 },
      // Hot-shoe plate
      { shape: { kind: "roundedBox", size: [0.24, 0.03, 0.24], radius: 0.008, segments: 2 }, position: [-0.04, 1.24, -0.02], material: 3 },
      // Mode dial & shutter button
      { shape: { kind: "cylinder", radiusTop: 0.13, radiusBottom: 0.13, height: 0.11, segments: 32 }, position: [-0.48, 1.03, 0.04], material: 2 },
      { shape: { kind: "cylinder", radiusTop: 0.09, radiusBottom: 0.09, height: 0.07, segments: 24 }, position: [0.44, 1.01, 0.08], material: 3 },
      { shape: { kind: "cylinder", radiusTop: 0.065, radiusBottom: 0.075, height: 0.06, segments: 24 }, position: [0.66, 0.96, 0.3], material: 3 },
      // Multi-stage telescoping lens barrel (lathe)
      {
        shape: {
          kind: "lathe",
          points: [
            [0.44, 0.0],
            [0.44, 0.16],
            [0.41, 0.18],
            [0.41, 0.44],
            [0.43, 0.46],
            [0.43, 0.68],
            [0.39, 0.72],
            [0.35, 0.72],
            [0.35, 0.66],
          ],
          segments: 48,
        },
        position: [-0.04, 0.5, 0.33],
        rotation: [Math.PI / 2, 0, 0],
        material: 2,
      },
      // Chrome mount ring + red pro accent ring
      { shape: { kind: "torus", radius: 0.44, tube: 0.018, radialSegments: 12, tubularSegments: 44 }, position: [-0.04, 0.5, 0.35], material: 3 },
      { shape: { kind: "torus", radius: 0.428, tube: 0.012, radialSegments: 12, tubularSegments: 44 }, position: [-0.04, 0.5, 0.94], material: 5 },
      // Front glass element (subtle convex dome)
      { shape: { kind: "sphere", radius: 0.35, widthSegments: 32, heightSegments: 16 }, position: [-0.04, 0.5, 0.72], material: 4 },
      // Rear LCD bezel
      { shape: { kind: "roundedBox", size: [0.88, 0.62, 0.04], radius: 0.02, segments: 2 }, position: [-0.14, 0.46, -0.35], material: 1 },
    ],
  );
}

function buildLampGlb(): Buffer {
  return buildGlb(
    "ClipForgeLamp",
    [
      { name: "DarkBronze", baseColorFactor: [0.16, 0.15, 0.14, 1.0], metallicFactor: 0.82, roughnessFactor: 0.32 },
      { name: "BrushedBrass", baseColorFactor: [0.82, 0.66, 0.32, 1.0], metallicFactor: 0.92, roughnessFactor: 0.22 },
      {
        name: "WarmShade",
        baseColorFactor: [0.96, 0.86, 0.68, 1.0],
        metallicFactor: 0.0,
        roughnessFactor: 0.78,
        emissiveFactor: [0.42, 0.28, 0.12],
      },
      {
        name: "BulbGlow",
        baseColorFactor: [1.0, 0.95, 0.82, 1.0],
        metallicFactor: 0.0,
        roughnessFactor: 0.15,
        emissiveFactor: [0.95, 0.82, 0.55],
      },
    ],
    [
      // Stepped weighted lathe base
      {
        shape: {
          kind: "lathe",
          points: [
            [0.01, 0.0],
            [0.54, 0.0],
            [0.54, 0.05],
            [0.48, 0.09],
            [0.42, 0.11],
            [0.14, 0.16],
            [0.075, 0.2],
          ],
          segments: 44,
        },
        position: [0, 0, 0],
        material: 0,
      },
      // Brass accent collar on base
      { shape: { kind: "torus", radius: 0.48, tube: 0.012, radialSegments: 12, tubularSegments: 40 }, position: [0, 0.09, 0], rotation: [Math.PI / 2, 0, 0], material: 1 },
      // Slender vertical stem
      { shape: { kind: "cylinder", radiusTop: 0.042, radiusBottom: 0.055, height: 1.98, segments: 28 }, position: [0, 1.18, 0], material: 0 },
      // Brass neck collar & socket
      { shape: { kind: "cylinder", radiusTop: 0.07, radiusBottom: 0.06, height: 0.16, segments: 28 }, position: [0, 2.22, 0], material: 1 },
      // Glowing bulb
      { shape: { kind: "sphere", radius: 0.13, widthSegments: 24, heightSegments: 16 }, position: [0, 2.4, 0], material: 3 },
      // Double-walled tapered fabric shade (lathe with thickness)
      {
        shape: {
          kind: "lathe",
          points: [
            [0.68, 2.08],
            [0.34, 2.86],
            [0.32, 2.86],
            [0.65, 2.08],
            [0.68, 2.08],
          ],
          segments: 48,
        },
        position: [0, 0, 0],
        material: 2,
      },
      // Brass top finial
      { shape: { kind: "sphere", radius: 0.045, widthSegments: 20, heightSegments: 14 }, position: [0, 2.91, 0], material: 1 },
    ],
  );
}

function buildTableGlb(): Buffer {
  const legSpecs: Array<{ pos: Vec3; rot: Vec3 }> = [
    { pos: [-1.02, 0.47, -0.46], rot: [-0.05, 0, 0.05] },
    { pos: [1.02, 0.47, -0.46], rot: [-0.05, 0, -0.05] },
    { pos: [-1.02, 0.47, 0.46], rot: [0.05, 0, 0.05] },
    { pos: [1.02, 0.47, 0.46], rot: [0.05, 0, -0.05] },
  ];

  const legs: PartSpec[] = legSpecs.flatMap(({ pos, rot }) => [
    {
      shape: { kind: "cylinder", radiusTop: 0.052, radiusBottom: 0.034, height: 0.94, segments: 24 },
      position: pos,
      rotation: rot,
      material: 1,
    },
    {
      shape: { kind: "cylinder", radiusTop: 0.036, radiusBottom: 0.034, height: 0.09, segments: 24 },
      position: [pos[0] * 1.02, 0.045, pos[2] * 1.02],
      rotation: rot,
      material: 2,
    },
  ]);

  return buildGlb(
    "ClipForgeTable",
    [
      { name: "WalnutWood", baseColorFactor: [0.42, 0.25, 0.14, 1.0], metallicFactor: 0.04, roughnessFactor: 0.52 },
      { name: "MatteSteel", baseColorFactor: [0.13, 0.14, 0.16, 1.0], metallicFactor: 0.78, roughnessFactor: 0.34 },
      { name: "BrassCap", baseColorFactor: [0.82, 0.66, 0.32, 1.0], metallicFactor: 0.92, roughnessFactor: 0.22 },
    ],
    [
      // Rounded-edge tabletop
      { shape: { kind: "roundedBox", size: [2.4, 0.11, 1.2], radius: 0.035, segments: 3 }, position: [0, 0.995, 0], material: 0 },
      // Underframe apron rails
      { shape: { kind: "roundedBox", size: [2.04, 0.06, 0.05], radius: 0.01, segments: 2 }, position: [0, 0.91, -0.45], material: 1 },
      { shape: { kind: "roundedBox", size: [2.04, 0.06, 0.05], radius: 0.01, segments: 2 }, position: [0, 0.91, 0.45], material: 1 },
      { shape: { kind: "roundedBox", size: [0.05, 0.06, 0.9], radius: 0.01, segments: 2 }, position: [-1.0, 0.91, 0], material: 1 },
      { shape: { kind: "roundedBox", size: [0.05, 0.06, 0.9], radius: 0.01, segments: 2 }, position: [1.0, 0.91, 0], material: 1 },
      ...legs,
    ],
  );
}

function buildChairGlb(): Buffer {
  const legSpecs: Array<{ pos: Vec3; rot: Vec3 }> = [
    { pos: [-0.36, 0.26, -0.34], rot: [-0.06, 0, 0.06] },
    { pos: [0.36, 0.26, -0.34], rot: [-0.06, 0, -0.06] },
    { pos: [-0.36, 0.26, 0.34], rot: [0.06, 0, 0.06] },
    { pos: [0.36, 0.26, 0.34], rot: [0.06, 0, -0.06] },
  ];

  const legs: PartSpec[] = legSpecs.map(({ pos, rot }) => ({
    shape: { kind: "cylinder", radiusTop: 0.034, radiusBottom: 0.022, height: 0.52, segments: 20 },
    position: pos,
    rotation: rot,
    material: 1,
  }));

  return buildGlb(
    "ClipForgeChair",
    [
      { name: "SlateFabric", baseColorFactor: [0.22, 0.34, 0.48, 1.0], metallicFactor: 0.0, roughnessFactor: 0.86 },
      { name: "DarkFrame", baseColorFactor: [0.12, 0.13, 0.15, 1.0], metallicFactor: 0.78, roughnessFactor: 0.3 },
    ],
    [
      // Contoured rounded seat cushion
      { shape: { kind: "roundedBox", size: [0.88, 0.13, 0.84], radius: 0.05, segments: 4 }, position: [0, 0.56, 0.02], material: 0 },
      // Gently reclined rounded backrest
      {
        shape: { kind: "roundedBox", size: [0.84, 0.72, 0.11], radius: 0.045, segments: 4 },
        position: [0, 1.08, -0.4],
        rotation: [-0.14, 0, 0],
        material: 0,
      },
      // Rear frame uprights connecting seat to backrest
      {
        shape: { kind: "cylinder", radiusTop: 0.026, radiusBottom: 0.028, height: 0.56, segments: 18 },
        position: [-0.28, 0.78, -0.37],
        rotation: [-0.14, 0, 0],
        material: 1,
      },
      {
        shape: { kind: "cylinder", radiusTop: 0.026, radiusBottom: 0.028, height: 0.56, segments: 18 },
        position: [0.28, 0.78, -0.37],
        rotation: [-0.14, 0, 0],
        material: 1,
      },
      // Cross-stretcher bars
      { shape: { kind: "cylinder", radiusTop: 0.016, radiusBottom: 0.016, height: 0.72, segments: 16 }, position: [0, 0.22, 0], rotation: [0, 0, Math.PI / 2], material: 1 },
      { shape: { kind: "cylinder", radiusTop: 0.016, radiusBottom: 0.016, height: 0.68, segments: 16 }, position: [0, 0.22, 0], rotation: [Math.PI / 2, 0, 0], material: 1 },
      ...legs,
    ],
  );
}

function buildGearGlb(): Buffer {
  const boltCount = 6;
  const bolts: PartSpec[] = [];
  for (let i = 0; i < boltCount; i++) {
    const a = (i / boltCount) * Math.PI * 2;
    bolts.push({
      shape: { kind: "cylinder", radiusTop: 0.055, radiusBottom: 0.055, height: 0.05, segments: 6 },
      position: [Math.cos(a) * 0.52, 0.265, Math.sin(a) * 0.52],
      material: 2,
    });
  }

  return buildGlb(
    "ClipForgeGear",
    [
      { name: "MachinedSteel", baseColorFactor: [0.62, 0.65, 0.7, 1.0], metallicFactor: 0.92, roughnessFactor: 0.22 },
      { name: "DarkHub", baseColorFactor: [0.22, 0.24, 0.28, 1.0], metallicFactor: 0.85, roughnessFactor: 0.34 },
      { name: "BoltBrass", baseColorFactor: [0.8, 0.65, 0.3, 1.0], metallicFactor: 0.9, roughnessFactor: 0.25 },
    ],
    [
      // True 16-tooth extruded spur gear with hollow bore
      {
        shape: {
          kind: "gear",
          teeth: 16,
          outerRadius: 1.08,
          rootRadius: 0.88,
          innerRadius: 0.32,
          thickness: 0.24,
        },
        position: [0, 0.12, 0],
        material: 0,
      },
      // Raised central collar hub (hollow via lathe)
      {
        shape: {
          kind: "lathe",
          points: [
            [0.32, 0.0],
            [0.44, 0.0],
            [0.44, 0.32],
            [0.4, 0.34],
            [0.32, 0.34],
            [0.32, 0.0],
          ],
          segments: 36,
        },
        position: [0, 0, 0],
        material: 1,
      },
      // Chamfered rim ring
      {
        shape: { kind: "torus", radius: 0.72, tube: 0.025, radialSegments: 12, tubularSegments: 48 },
        position: [0, 0.24, 0],
        rotation: [Math.PI / 2, 0, 0],
        material: 0,
      },
      ...bolts,
    ],
  );
}

function floatToRgbe(r: number, g: number, b: number): [number, number, number, number] {
  const maxVal = Math.max(r, g, b);
  if (maxVal < 1e-32) return [0, 0, 0, 0];
  const exp = Math.floor(Math.log2(maxVal)) + 1;
  const scale = 2 ** -exp * 256;
  return [
    Math.min(255, Math.max(0, Math.floor(r * scale))),
    Math.min(255, Math.max(0, Math.floor(g * scale))),
    Math.min(255, Math.max(0, Math.floor(b * scale))),
    exp + 128,
  ];
}

function encodeRleChannel(channel: Uint8Array, out: number[]): void {
  const len = channel.length;
  let i = 0;
  while (i < len) {
    // Check for run of identical bytes (min length 4)
    let runLen = 1;
    while (i + runLen < len && runLen < 127 && channel[i + runLen] === channel[i]) {
      runLen++;
    }
    if (runLen >= 4) {
      out.push(128 + runLen, channel[i]!);
      i += runLen;
    } else {
      // Collect literal run up to 128 bytes, stopping before a run of 4+
      const start = i;
      let litLen = 0;
      while (i + litLen < len && litLen < 128) {
        if (
          i + litLen + 3 < len &&
          channel[i + litLen] === channel[i + litLen + 1] &&
          channel[i + litLen] === channel[i + litLen + 2] &&
          channel[i + litLen] === channel[i + litLen + 3]
        ) {
          break;
        }
        litLen++;
      }
      if (litLen === 0) litLen = 1;
      out.push(litLen);
      for (let k = 0; k < litLen; k++) {
        out.push(channel[start + k]!);
      }
      i += litLen;
    }
  }
}

function buildHdr(width: number, height: number, shader: (u: number, v: number) => Vec3): Buffer {
  const header = Buffer.from(
    `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`,
    "ascii",
  );
  const useRle = width >= 8 && width <= 32767;
  const chunks: Buffer[] = [header];

  const rRow = new Uint8Array(width);
  const gRow = new Uint8Array(width);
  const bRow = new Uint8Array(width);
  const eRow = new Uint8Array(width);

  for (let y = 0; y < height; y++) {
    const v = 1 - y / (height - 1); // 1 top, 0 bottom
    if (useRle) {
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const [r, g, b] = shader(u, v);
        const [er, eg, eb, ee] = floatToRgbe(Math.max(0, r), Math.max(0, g), Math.max(0, b));
        rRow[x] = er;
        gRow[x] = eg;
        bRow[x] = eb;
        eRow[x] = ee;
      }
      const lineOut: number[] = [2, 2, (width >> 8) & 0xff, width & 0xff];
      encodeRleChannel(rRow, lineOut);
      encodeRleChannel(gRow, lineOut);
      encodeRleChannel(bRow, lineOut);
      encodeRleChannel(eRow, lineOut);
      chunks.push(Buffer.from(lineOut));
    } else {
      const rowBuf = Buffer.alloc(width * 4);
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const [r, g, b] = shader(u, v);
        const [er, eg, eb, ee] = floatToRgbe(Math.max(0, r), Math.max(0, g), Math.max(0, b));
        rowBuf[x * 4] = er;
        rowBuf[x * 4 + 1] = eg;
        rowBuf[x * 4 + 2] = eb;
        rowBuf[x * 4 + 3] = ee;
      }
      chunks.push(rowBuf);
    }
  }

  return Buffer.concat(chunks);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function wrapDeltaU(u: number, center: number): number {
  let d = Math.abs(u - center);
  if (d > 0.5) d = 1 - d;
  return d;
}

function softboxRect(
  u: number,
  v: number,
  cu: number,
  cv: number,
  halfW: number,
  halfH: number,
  feather: number,
): number {
  const du = Math.max(0, wrapDeltaU(u, cu) - halfW);
  const dv = Math.max(0, Math.abs(v - cv) - halfH);
  const dist = Math.hypot(du, dv);
  return 1 - smoothstep(0, feather, dist);
}

function valueNoise2D(x: number, y: number, periodX = 1024): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;
  const a = hashInt2(x0, yi);
  const b = hashInt2(x1, yi);
  const c = hashInt2(x0, yi + 1);
  const d = hashInt2(x1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbmPeriodic(u: number, v: number, baseFreqX: number, baseFreqY: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freqX = baseFreqX;
  let freqY = baseFreqY;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(u * freqX, v * freqY, freqX) * amp;
    freqX *= 2;
    freqY *= 2;
    amp *= 0.5;
  }
  return sum;
}

const HDRI_WIDTH = 1024;
const HDRI_HEIGHT = 512;

function buildStudioSoftHdr(): Buffer {
  return buildHdr(HDRI_WIDTH, HDRI_HEIGHT, (u, v) => {
    // Clean studio cyclorama ambient gradient
    const sky = smoothstep(0.45, 0.95, v);
    const floor = smoothstep(0.48, 0.05, v);
    let r = 0.14 + sky * 0.24 - floor * 0.06;
    let g = 0.16 + sky * 0.27 - floor * 0.06;
    let b = 0.2 + sky * 0.34 - floor * 0.05;

    // Overhead diffused strip softbox
    const topStrip = softboxRect(u, v, 0.5, 0.92, 0.32, 0.03, 0.04);
    r += topStrip * 4.5;
    g += topStrip * 4.6;
    b += topStrip * 4.9;

    // Large warm-neutral key softbox
    const key = softboxRect(u, v, 0.22, 0.72, 0.08, 0.09, 0.035);
    r += key * 9.5;
    g += key * 9.1;
    b += key * 8.4;

    // Cool vertical rim strip light
    const rim = softboxRect(u, v, 0.78, 0.64, 0.025, 0.14, 0.025);
    r += rim * 4.2;
    g += rim * 5.6;
    b += rim * 7.8;

    // Subtle fill bounce card
    const fill = softboxRect(u, v, 0.55, 0.56, 0.1, 0.07, 0.06);
    r += fill * 1.4;
    g += fill * 1.5;
    b += fill * 1.7;

    return [r, g, b];
  });
}

function buildStudioWarmHdr(): Buffer {
  return buildHdr(HDRI_WIDTH, HDRI_HEIGHT, (u, v) => {
    const sky = smoothstep(0.42, 0.95, v);
    const floor = smoothstep(0.48, 0.05, v);
    let r = 0.18 + sky * 0.28 - floor * 0.09;
    let g = 0.13 + sky * 0.21 - floor * 0.07;
    let b = 0.1 + sky * 0.15 - floor * 0.05;

    // Large golden tungsten key panel
    const key = softboxRect(u, v, 0.26, 0.74, 0.09, 0.1, 0.04);
    r += key * 11.0;
    g += key * 8.4;
    b += key * 5.4;

    // Warm overhead accent strip
    const topStrip = softboxRect(u, v, 0.5, 0.93, 0.24, 0.025, 0.035);
    r += topStrip * 4.0;
    g += topStrip * 3.2;
    b += topStrip * 2.2;

    // Cool steel-blue rim for color separation
    const rim = softboxRect(u, v, 0.82, 0.62, 0.025, 0.13, 0.025);
    r += rim * 2.4;
    g += rim * 3.8;
    b += rim * 6.4;

    return [r, g, b];
  });
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function buildSunsetSkyHdr(): Buffer {
  return buildHdr(HDRI_WIDTH, HDRI_HEIGHT, (u, v) => {
    let r: number;
    let g: number;
    let b: number;

    if (v >= 0.45) {
      const t = Math.min(1, (v - 0.45) / 0.55);
      const tPow = t ** 0.7;
      r = lerp(1.35, 0.05, tPow);
      g = lerp(0.48, 0.11, tPow);
      b = lerp(0.18, 0.34, t ** 0.55);

      // Wispy sunset clouds
      const cloud = fbmPeriodic(u, v, 8, 6, 4);
      const cloudMask = smoothstep(0.48, 0.78, cloud) * smoothstep(0.46, 0.58, v) * smoothstep(0.95, 0.68, v);
      r = lerp(r, 1.45, cloudMask * 0.55);
      g = lerp(g, 0.62, cloudMask * 0.55);
      b = lerp(b, 0.38, cloudMask * 0.45);
    } else {
      const t = Math.min(1, (0.45 - v) / 0.45);
      r = lerp(0.42, 0.06, t ** 0.6);
      g = lerp(0.18, 0.04, t ** 0.6);
      b = lerp(0.11, 0.04, t ** 0.6);
    }

    // High-dynamic-range solar disc + Mie atmospheric halo
    const sunDist = Math.hypot(wrapDeltaU(u, 0.5), (v - 0.49) * 1.9);
    const disc = 1 - smoothstep(0.012, 0.024, sunDist);
    const halo = Math.exp(-sunDist * 9.0);
    const wideGlow = Math.exp(-sunDist * 2.8);

    r += disc * 28.0 + halo * 3.8 + wideGlow * 0.65;
    g += disc * 21.0 + halo * 2.1 + wideGlow * 0.32;
    b += disc * 11.0 + halo * 0.8 + wideGlow * 0.12;

    return [r, g, b];
  });
}

function hashInt2(a: number, b: number): number {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function buildNightCityHdr(): Buffer {
  return buildHdr(HDRI_WIDTH, HDRI_HEIGHT, (u, v) => {
    // Deep night sky with urban light-pollution dome near horizon
    let r = 0.015 + v * 0.025;
    let g = 0.022 + v * 0.04;
    let b = 0.055 + v * 0.09;

    const horizonGlow = Math.exp(-(((v - 0.46) / 0.1) ** 2));
    r += horizonGlow * 0.22;
    g += horizonGlow * 0.14;
    b += horizonGlow * 0.32;

    // Procedural skyline buildings & lit windows
    const buildingIdx = Math.floor(u * 48);
    const buildingHeight = 0.46 + hashInt2(buildingIdx, 91) * 0.16;
    if (v > 0.34 && v < buildingHeight) {
      // Dark building silhouette
      r *= 0.25;
      g *= 0.25;
      b *= 0.3;

      const winX = (u * 48 - buildingIdx) * 6;
      const winY = (v - 0.34) * 140;
      const wx = Math.floor(winX);
      const wy = Math.floor(winY);
      const fx = winX - wx;
      const fy = winY - wy;
      if (fx > 0.22 && fx < 0.78 && fy > 0.2 && fy < 0.8) {
        const h = hashInt2(buildingIdx * 13 + wx, wy);
        if (h > 0.62) {
          const bright = 1.6 + (h - 0.62) * 8.0;
          const tint = hashInt2(wy, buildingIdx * 7 + wx);
          if (tint > 0.35) {
            r += bright * 1.0;
            g += bright * 0.74;
            b += bright * 0.36;
          } else {
            r += bright * 0.32;
            g += bright * 0.78;
            b += bright * 1.1;
          }
        }
      }
    }

    // Street-level reflection bounce below horizon
    if (v <= 0.34) {
      const groundFade = smoothstep(0.02, 0.34, v);
      r = 0.04 + groundFade * 0.12;
      g = 0.04 + groundFade * 0.1;
      b = 0.07 + groundFade * 0.16;
    }

    // Crisp moon disc + soft halo
    const moonDist = Math.hypot(wrapDeltaU(u, 0.72), (v - 0.78) * 1.9);
    const moonDisc = 1 - smoothstep(0.012, 0.02, moonDist);
    const moonHalo = Math.exp(-moonDist * 14.0);
    r += moonDisc * 6.0 + moonHalo * 0.35;
    g += moonDisc * 6.5 + moonHalo * 0.42;
    b += moonDisc * 7.8 + moonHalo * 0.55;

    return [r, g, b];
  });
}

function buildOvercastDayHdr(): Buffer {
  return buildHdr(HDRI_WIDTH, HDRI_HEIGHT, (u, v) => {
    const cloud = fbmPeriodic(u, v, 6, 4, 4);
    const skyBase = 0.62 + v * 0.38;
    const cloudMod = 0.78 + cloud * 0.44;
    let r = skyBase * cloudMod * 0.94;
    let g = skyBase * cloudMod * 0.98;
    let b = skyBase * cloudMod * 1.06;

    // Diffused solar patch behind cloud deck
    const sunDist = Math.hypot(wrapDeltaU(u, 0.35), (v - 0.8) * 1.6);
    const sunPatch = Math.exp(-sunDist * 3.2) * 2.4;
    r += sunPatch * 1.02;
    g += sunPatch * 1.0;
    b += sunPatch * 0.96;

    // Natural muted ground bounce below horizon
    const ground = smoothstep(0.46, 0.36, v);
    r = lerp(r, 0.24 + v * 0.18, ground);
    g = lerp(g, 0.26 + v * 0.18, ground);
    b = lerp(b, 0.24 + v * 0.16, ground);

    return [r, g, b];
  });
}

function buildStereoWav(
  durationSeconds: number,
  sampleRate: number,
  sampleAt: (t: number, i: number) => [number, number],
  targetPeak = 0.891, // -1 dBFS
): Buffer {
  const numFrames = Math.floor(durationSeconds * sampleRate);
  const left = new Float32Array(numFrames);
  const right = new Float32Array(numFrames);

  let sumL = 0;
  let sumR = 0;
  for (let i = 0; i < numFrames; i++) {
    const t = i / sampleRate;
    const [l, r] = sampleAt(t, i);
    left[i] = l;
    right[i] = r;
    sumL += l;
    sumR += r;
  }

  // Remove DC offset and find peak
  const dcL = sumL / numFrames;
  const dcR = sumR / numFrames;
  let peak = 1e-6;
  for (let i = 0; i < numFrames; i++) {
    const l = left[i]! - dcL;
    const r = right[i]! - dcR;
    left[i] = l;
    right[i] = r;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
  }

  const gain = peak > 1e-5 ? Math.min(targetPeak / peak, 4.0) : 1.0;
  const channels = 2;
  const bytesPerSample = 2;
  const dataSize = numFrames * channels * bytesPerSample;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
  buf.writeUInt16LE(channels * bytesPerSample, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]! * gain));
    const r = Math.max(-1, Math.min(1, right[i]! * gain));
    buf.writeInt16LE(Math.round(l * 32767), offset);
    offset += 2;
    buf.writeInt16LE(Math.round(r * 32767), offset);
    offset += 2;
  }

  return buf;
}

function buildAmbientPadWav(
  freqs: number[],
  durationSeconds = 12,
  sampleRate = 44100,
  detuneHz = 0.35,
  lfoCycles = 2,
): Buffer {
  // Snap frequencies to integer cycles over durationSeconds for click-free seamless looping
  const snapped = freqs.map((f) => Math.max(1, Math.round(f * durationSeconds)) / durationSeconds);
  const detuneSnap = Math.max(1, Math.round(detuneHz * durationSeconds)) / durationSeconds;
  const lfoFreq = lfoCycles / durationSeconds;

  return buildStereoWav(
    durationSeconds,
    sampleRate,
    (t) => {
      const lfoL = 0.75 + 0.25 * Math.sin(2 * Math.PI * lfoFreq * t);
      const lfoR = 0.75 + 0.25 * Math.sin(2 * Math.PI * lfoFreq * t + Math.PI * 0.5);
      let l = 0;
      let r = 0;
      for (let i = 0; i < snapped.length; i++) {
        const f = snapped[i]!;
        const w = 1 / (1 + i * 0.18);
        const p0 = i * 0.9;
        // Fundamental + soft 2nd & 3rd harmonics with stereo detune
        const voiceL =
          Math.sin(2 * Math.PI * (f - detuneSnap) * t + p0) +
          Math.sin(2 * Math.PI * f * 2 * t + p0 * 1.3) * 0.28 * lfoL +
          Math.sin(2 * Math.PI * f * 3 * t) * 0.08 * lfoL;
        const voiceR =
          Math.sin(2 * Math.PI * (f + detuneSnap) * t + p0 + 0.4) +
          Math.sin(2 * Math.PI * f * 2 * t + p0 * 1.7) * 0.28 * lfoR +
          Math.sin(2 * Math.PI * f * 3 * t + 0.3) * 0.08 * lfoR;
        l += voiceL * w;
        r += voiceR * w;
      }
      return [l * 0.18, r * 0.18];
    },
    0.72,
  );
}

function buildChimeWav(durationSeconds = 1.8, sampleRate = 44100): Buffer {
  const tones = [1046.5, 1318.51, 1567.98, 2093.0];
  const pans = [-0.45, -0.15, 0.15, 0.45];
  return buildStereoWav(
    durationSeconds,
    sampleRate,
    (t) => {
      const fadeOut = Math.min(1, (durationSeconds - t) / 0.08);
      let l = 0;
      let r = 0;
      for (let i = 0; i < tones.length; i++) {
        const start = i * 0.055;
        if (t < start) continue;
        const dt = t - start;
        const f = tones[i]!;
        const attack = Math.min(1, dt / 0.004);
        const decay = Math.exp(-dt * (2.6 + i * 0.45));
        const mod = Math.sin(2 * Math.PI * f * 2.0 * dt) * Math.exp(-dt * 7.0) * 0.9;
        const bell =
          (Math.sin(2 * Math.PI * f * dt + mod) + Math.sin(2 * Math.PI * f * 3.0 * dt) * 0.14) *
          attack *
          decay;
        const pan = pans[i]!;
        l += bell * (0.5 - pan * 0.5);
        r += bell * (0.5 + pan * 0.5);
      }
      return [l * fadeOut, r * fadeOut];
    },
    0.85,
  );
}

function buildImpactWav(durationSeconds = 2.2, sampleRate = 44100): Buffer {
  let noiseStateL = 0x12345678;
  let noiseStateR = 0x87654321;
  let lpL = 0;
  let lpR = 0;
  const nextL = (): number => {
    noiseStateL = (Math.imul(noiseStateL, 1664525) + 1013904223) >>> 0;
    return (noiseStateL / 4294967296) * 2 - 1;
  };
  const nextR = (): number => {
    noiseStateR = (Math.imul(noiseStateR, 1664525) + 1013904223) >>> 0;
    return (noiseStateR / 4294967296) * 2 - 1;
  };
  return buildStereoWav(
    durationSeconds,
    sampleRate,
    (t) => {
      const attack = Math.min(1, t / 0.003);
      const fadeOut = Math.min(1, (durationSeconds - t) / 0.12);
      // Sub-bass exponential pitch drop (110 Hz -> 34 Hz)
      const phase = 2 * Math.PI * (34 * t + (76 / 4.2) * (1 - Math.exp(-4.2 * t)));
      const sub = Math.sin(phase) * Math.exp(-t * 2.1) * 0.72;
      // Filtered stereo transient crack + rumble tail
      const cutoff = 0.04 + 0.35 * Math.exp(-t * 10);
      lpL += cutoff * (nextL() - lpL);
      lpR += cutoff * (nextR() - lpR);
      const noiseEnv = Math.exp(-t * 4.5) * 0.42;
      const l = (sub + lpL * noiseEnv) * attack * fadeOut;
      const r = (sub + lpR * noiseEnv) * attack * fadeOut;
      return [l, r];
    },
    0.89,
  );
}

function buildWhooshWav(durationSeconds = 1.0, sampleRate = 44100): Buffer {
  let noiseState = 0x9e3779b9;
  let lp = 0;
  let hp = 0;
  const nextNoise = (): number => {
    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0;
    return (noiseState / 4294967296) * 2 - 1;
  };
  return buildStereoWav(
    durationSeconds,
    sampleRate,
    (t) => {
      const p = t / durationSeconds;
      const env = Math.sin(Math.PI * p) ** 1.8;
      const n = nextNoise();
      const lpCut = 0.03 + 0.42 * Math.sin(Math.PI * p);
      lp += lpCut * (n - lp);
      hp += 0.015 * (lp - hp);
      const band = (lp - hp) * env;
      // Smooth left-to-right stereo pan
      const panAngle = p * (Math.PI / 2);
      return [band * Math.cos(panAngle), band * Math.sin(panAngle)];
    },
    0.85,
  );
}

function buildPng(width: number, height: number, pixelAt: (x: number, y: number) => Vec3): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  let ptr = 0;
  for (let y = 0; y < height; y++) {
    raw[ptr++] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelAt(x, y);
      raw[ptr++] = Math.max(0, Math.min(255, Math.round(r)));
      raw[ptr++] = Math.max(0, Math.min(255, Math.round(g)));
      raw[ptr++] = Math.max(0, Math.min(255, Math.round(b)));
    }
  }

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }

  function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = crcTable[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const typeBuf = Buffer.from(type, "ascii");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([length, typeBuf, data, crc]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function tileNoise2D(u: number, v: number, freqX: number, freqY: number, seedOffset = 0): number {
  const x = u * freqX;
  const y = v * freqY;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const su = xf * xf * (3 - 2 * xf);
  const sv = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % freqX) + freqX) % freqX;
  const x1 = (x0 + 1) % freqX;
  const y0 = ((yi % freqY) + freqY) % freqY;
  const y1 = (y0 + 1) % freqY;

  const a = hashInt2(x0 + seedOffset, y0 + seedOffset * 3);
  const b = hashInt2(x1 + seedOffset, y0 + seedOffset * 3);
  const c = hashInt2(x0 + seedOffset, y1 + seedOffset * 3);
  const d = hashInt2(x1 + seedOffset, y1 + seedOffset * 3);
  return lerp(lerp(a, b, su), lerp(c, d, su), sv);
}

function tileFbm(u: number, v: number, baseX: number, baseY: number, octaves = 4, seedOffset = 0): number {
  let sum = 0;
  let amp = 0.5;
  let fx = baseX;
  let fy = baseY;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise2D(u, v, fx, fy, seedOffset + i * 31) * amp;
    norm += amp;
    fx *= 2;
    fy *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function buildNormalMapFromHeight(size: number, heightField: Float32Array, strength = 2.0): Buffer {
  return buildPng(size, size, (x, y) => {
    const xm = (x - 1 + size) % size;
    const xp = (x + 1) % size;
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;

    const hL = heightField[y * size + xm]!;
    const hR = heightField[y * size + xp]!;
    const hU = heightField[ym * size + x]!;
    const hD = heightField[yp * size + x]!;

    const dx = (hL - hR) * strength;
    const dy = (hU - hD) * strength;
    const dz = 1.0;
    const len = Math.hypot(dx, dy, dz) || 1;
    return [((dx / len) * 0.5 + 0.5) * 255, ((dy / len) * 0.5 + 0.5) * 255, ((dz / len) * 0.5 + 0.5) * 255];
  });
}

function buildGrayscalePng(size: number, field: Float32Array): Buffer {
  return buildPng(size, size, (x, y) => {
    const v = Math.max(0, Math.min(1, field[y * size + x]!)) * 255;
    return [v, v, v];
  });
}

interface PbrTextureSet {
  albedo: Buffer;
  normal: Buffer;
  roughness: Buffer;
}

const TEX_SIZE = 512;

function buildGridPanelSet(size = TEX_SIZE): PbrTextureSet {
  const major = 64;
  const minor = 16;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const albedo = buildPng(size, size, (x, y) => {
    const u = x / size;
    const v = y / size;
    const grain = (tileFbm(u, v, 32, 32, 3, 11) - 0.5) * 14;
    const gx = x % major;
    const gy = y % major;
    const sx = x % minor;
    const sy = y % minor;
    const onMajor = gx < 2 || gy < 2;
    const onMinor = sx < 1 || sy < 1;
    const onCross = gx < 4 && gy < 4;

    const idx = y * size + x;
    const baseR = 24 + grain;
    const baseG = 33 + grain;
    const baseB = 46 + grain;

    if (onCross) {
      height[idx] = 0.25;
      rough[idx] = 0.22;
      return [140, 228, 255];
    }
    if (onMajor) {
      height[idx] = 0.15;
      rough[idx] = 0.3;
      return [lerp(baseR, 56, 0.65), lerp(baseG, 189, 0.65), lerp(baseB, 248, 0.65)];
    }
    if (onMinor) {
      height[idx] = 0.35;
      rough[idx] = 0.45;
      return [baseR + 10, baseG + 14, baseB + 20];
    }
    height[idx] = 0.65 + (grain / 14) * 0.08;
    rough[idx] = 0.58 + (grain / 14) * 0.06;
    return [baseR, baseG, baseB];
  });

  return {
    albedo,
    normal: buildNormalMapFromHeight(size, height, 2.5),
    roughness: buildGrayscalePng(size, rough),
  };
}

function buildBrushedMetalSet(size = TEX_SIZE): PbrTextureSet {
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const albedo = buildPng(size, size, (x, y) => {
    const u = x / size;
    const v = y / size;
    // Anisotropic horizontal brushed streaks (seamless)
    const streakCoarse = tileFbm(u, v, 4, 96, 3, 23);
    const streakFine = tileFbm(u, v, 8, 256, 2, 47);
    const val = streakCoarse * 0.65 + streakFine * 0.35;
    const idx = y * size + x;
    height[idx] = val;
    rough[idx] = 0.22 + (1 - val) * 0.18;
    const base = 148 + (val - 0.5) * 58;
    return [base - 5, base, base + 7];
  });

  return {
    albedo,
    normal: buildNormalMapFromHeight(size, height, 1.8),
    roughness: buildGrayscalePng(size, rough),
  };
}

function buildWoodGrainSet(size = TEX_SIZE): PbrTextureSet {
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const albedo = buildPng(size, size, (x, y) => {
    const u = x / size;
    const v = y / size;
    const warp = tileFbm(u, v, 4, 16, 4, 71) * 0.18;
    const ringCoord = (v * 14 + warp * 8) * Math.PI * 2;
    const ring = 0.5 + 0.5 * Math.sin(ringCoord);
    const fiber = tileFbm(u, v, 8, 128, 3, 89);
    const grain = ring * 0.7 + fiber * 0.3;

    const idx = y * size + x;
    height[idx] = grain;
    rough[idx] = 0.44 + (1 - grain) * 0.26;

    const r = lerp(74, 146, grain);
    const g = lerp(42, 92, grain);
    const b = lerp(22, 52, grain);
    return [r, g, b];
  });

  return {
    albedo,
    normal: buildNormalMapFromHeight(size, height, 1.6),
    roughness: buildGrayscalePng(size, rough),
  };
}

function buildConcreteMatteSet(size = TEX_SIZE): PbrTextureSet {
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const albedo = buildPng(size, size, (x, y) => {
    const u = x / size;
    const v = y / size;
    const macro = tileFbm(u, v, 4, 4, 4, 103);
    const micro = tileFbm(u, v, 32, 32, 3, 131);
    const pit = micro < 0.28 ? -0.18 : 0;
    const val = Math.max(0, Math.min(1, macro * 0.65 + micro * 0.35 + pit));

    const idx = y * size + x;
    height[idx] = val;
    rough[idx] = 0.72 + (1 - val) * 0.22;

    const base = 112 + (val - 0.5) * 64;
    return [base + 2, base + 1, base - 2];
  });

  return {
    albedo,
    normal: buildNormalMapFromHeight(size, height, 2.2),
    roughness: buildGrayscalePng(size, rough),
  };
}

async function main(): Promise<void> {
  const root = path.resolve("assets");
  const subdirs = ["models", "hdri", "audio", "textures"];
  for (const dir of subdirs) {
    await fs.mkdir(path.join(root, dir), { recursive: true });
  }

  const gridPanel = buildGridPanelSet();
  const brushedMetal = buildBrushedMetalSet();
  const woodGrain = buildWoodGrainSet();
  const concreteMatte = buildConcreteMatteSet();

  const definitions: Array<{ id: string; type: string; file: string; data: Buffer }> = [
    {
      id: "product-speaker",
      type: "glb",
      file: "models/product-speaker.glb",
      data: buildSpeakerGlb(),
    },
    {
      id: "product-camera",
      type: "glb",
      file: "models/product-camera.glb",
      data: buildCameraGlb(),
    },
    { id: "product-lamp", type: "glb", file: "models/product-lamp.glb", data: buildLampGlb() },
    {
      id: "furniture-table",
      type: "glb",
      file: "models/furniture-table.glb",
      data: buildTableGlb(),
    },
    {
      id: "furniture-chair",
      type: "glb",
      file: "models/furniture-chair.glb",
      data: buildChairGlb(),
    },
    {
      id: "mechanical-gear",
      type: "glb",
      file: "models/mechanical-gear.glb",
      data: buildGearGlb(),
    },

    { id: "studio-soft", type: "hdri", file: "hdri/studio-soft.hdr", data: buildStudioSoftHdr() },
    { id: "studio-warm", type: "hdri", file: "hdri/studio-warm.hdr", data: buildStudioWarmHdr() },
    { id: "sunset-sky", type: "hdri", file: "hdri/sunset-sky.hdr", data: buildSunsetSkyHdr() },
    { id: "night-city", type: "hdri", file: "hdri/night-city.hdr", data: buildNightCityHdr() },
    {
      id: "overcast-day",
      type: "hdri",
      file: "hdri/overcast-day.hdr",
      data: buildOvercastDayHdr(),
    },

    {
      id: "ambient-bed",
      type: "audio",
      file: "audio/ambient-bed.wav",
      data: buildAmbientPadWav([130.81, 164.81, 196.0, 246.94], 12, 44100, 0.3, 2),
    },
    {
      id: "ambient-warm",
      type: "audio",
      file: "audio/ambient-warm.wav",
      data: buildAmbientPadWav([174.61, 220.0, 261.63, 329.63, 392.0], 12, 44100, 0.4, 3),
    },
    {
      id: "ambient-deep",
      type: "audio",
      file: "audio/ambient-deep.wav",
      data: buildAmbientPadWav([65.41, 110.0, 130.81, 164.81, 196.0], 12, 44100, 0.25, 1),
    },
    { id: "chime-notify", type: "audio", file: "audio/chime-notify.wav", data: buildChimeWav() },
    {
      id: "impact-cinematic",
      type: "audio",
      file: "audio/impact-cinematic.wav",
      data: buildImpactWav(),
    },
    {
      id: "whoosh-transition",
      type: "audio",
      file: "audio/whoosh-transition.wav",
      data: buildWhooshWav(),
    },

    { id: "grid-panel", type: "texture", file: "textures/grid-panel.png", data: gridPanel.albedo },
    { id: "grid-panel-normal", type: "texture", file: "textures/grid-panel-normal.png", data: gridPanel.normal },
    { id: "grid-panel-roughness", type: "texture", file: "textures/grid-panel-roughness.png", data: gridPanel.roughness },
    { id: "brushed-metal", type: "texture", file: "textures/brushed-metal.png", data: brushedMetal.albedo },
    { id: "brushed-metal-normal", type: "texture", file: "textures/brushed-metal-normal.png", data: brushedMetal.normal },
    { id: "brushed-metal-roughness", type: "texture", file: "textures/brushed-metal-roughness.png", data: brushedMetal.roughness },
    { id: "wood-grain", type: "texture", file: "textures/wood-grain.png", data: woodGrain.albedo },
    { id: "wood-grain-normal", type: "texture", file: "textures/wood-grain-normal.png", data: woodGrain.normal },
    { id: "wood-grain-roughness", type: "texture", file: "textures/wood-grain-roughness.png", data: woodGrain.roughness },
    { id: "concrete-matte", type: "texture", file: "textures/concrete-matte.png", data: concreteMatte.albedo },
    { id: "concrete-matte-normal", type: "texture", file: "textures/concrete-matte-normal.png", data: concreteMatte.normal },
    { id: "concrete-matte-roughness", type: "texture", file: "textures/concrete-matte-roughness.png", data: concreteMatte.roughness },
  ];

  const manifestAssets = [];
  for (const def of definitions) {
    await fs.writeFile(path.join(root, def.file), def.data);
    manifestAssets.push({
      id: def.id,
      type: def.type,
      path: def.file,
      license: "CC0-1.0",
      author: "ClipForge Procedural Generator",
      attribution: "Generated locally by scripts/generate-assets.ts",
      sha256: createHash("sha256").update(def.data).digest("hex"),
    });
  }

  const manifest = {
    schemaVersion: "1.0",
    assets: manifestAssets,
  };

  await fs.writeFile(
    path.join(root, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8",
  );
  console.log(`Generated ${definitions.length} local assets in assets/ successfully.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
