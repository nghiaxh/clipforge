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

type Vec3 = [number, number, number];

interface GeometryData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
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
  | {
      kind: "cylinder";
      radiusTop: number;
      radiusBottom: number;
      height: number;
      segments?: number;
    };

interface PartSpec {
  shape: ShapeSpec;
  position?: Vec3;
  rotation?: Vec3;
  material: number;
}

function createBoxGeometryData(sx: number, sy: number, sz: number): GeometryData {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;

  const faces: Array<{ n: Vec3; v: Vec3[] }> = [
    {
      n: [0, 0, 1],
      v: [
        [-hx, -hy, hz],
        [hx, -hy, hz],
        [hx, hy, hz],
        [-hx, hy, hz],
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
    },
    {
      n: [0, 1, 0],
      v: [
        [-hx, hy, hz],
        [hx, hy, hz],
        [hx, hy, -hz],
        [-hx, hy, -hz],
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
    },
    {
      n: [1, 0, 0],
      v: [
        [hx, -hy, hz],
        [hx, -hy, -hz],
        [hx, hy, -hz],
        [hx, hy, hz],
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
    },
  ];

  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];

  faces.forEach((face, fIdx) => {
    const base = fIdx * 4;
    for (const vert of face.v) {
      pos.push(vert[0], vert[1], vert[2]);
      norm.push(face.n[0], face.n[1], face.n[2]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    indices: new Uint16Array(idx),
  };
}

function createCylinderGeometryData(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments = 24,
): GeometryData {
  const half = height / 2;
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];
  const slopeY = radiusBottom - radiusTop;

  for (let i = 0; i < radialSegments; i++) {
    const a0 = (i / radialSegments) * Math.PI * 2;
    const a1 = ((i + 1) / radialSegments) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const n0len = Math.hypot(height * c0, slopeY, height * s0) || 1;
    const n1len = Math.hypot(height * c1, slopeY, height * s1) || 1;
    const n0: Vec3 = [(height * c0) / n0len, slopeY / n0len, (height * s0) / n0len];
    const n1: Vec3 = [(height * c1) / n1len, slopeY / n1len, (height * s1) / n1len];

    const base = pos.length / 3;
    const verts: Array<{ p: Vec3; n: Vec3 }> = [
      { p: [radiusBottom * c0, -half, radiusBottom * s0], n: n0 },
      { p: [radiusBottom * c1, -half, radiusBottom * s1], n: n1 },
      { p: [radiusTop * c1, half, radiusTop * s1], n: n1 },
      { p: [radiusTop * c0, half, radiusTop * s0], n: n0 },
    ];
    for (const vert of verts) {
      pos.push(vert.p[0], vert.p[1], vert.p[2]);
      norm.push(vert.n[0], vert.n[1], vert.n[2]);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  if (radiusTop > 0) {
    for (let i = 0; i < radialSegments; i++) {
      const a0 = (i / radialSegments) * Math.PI * 2;
      const a1 = ((i + 1) / radialSegments) * Math.PI * 2;
      const base = pos.length / 3;
      pos.push(
        0,
        half,
        0,
        radiusTop * Math.cos(a1),
        half,
        radiusTop * Math.sin(a1),
        radiusTop * Math.cos(a0),
        half,
        radiusTop * Math.sin(a0),
      );
      norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      idx.push(base, base + 1, base + 2);
    }
  }

  if (radiusBottom > 0) {
    for (let i = 0; i < radialSegments; i++) {
      const a0 = (i / radialSegments) * Math.PI * 2;
      const a1 = ((i + 1) / radialSegments) * Math.PI * 2;
      const base = pos.length / 3;
      pos.push(
        0,
        -half,
        0,
        radiusBottom * Math.cos(a0),
        -half,
        radiusBottom * Math.sin(a0),
        radiusBottom * Math.cos(a1),
        -half,
        radiusBottom * Math.sin(a1),
      );
      norm.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
      idx.push(base, base + 1, base + 2);
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    indices: new Uint16Array(idx),
  };
}

function createShapeGeometry(shape: ShapeSpec): GeometryData {
  if (shape.kind === "box") {
    return createBoxGeometryData(shape.size[0], shape.size[1], shape.size[2]);
  }
  return createCylinderGeometryData(
    shape.radiusTop,
    shape.radiusBottom,
    shape.height,
    shape.segments ?? 24,
  );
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
    const idxBuf = Buffer.from(raw.indices.buffer, raw.indices.byteOffset, raw.indices.byteLength);

    const posOffset = appendChunk(posBuf);
    bufferViews.push({
      buffer: 0,
      byteOffset: posOffset,
      byteLength: posBuf.length,
      target: 34962,
    });
    const normOffset = appendChunk(normBuf);
    bufferViews.push({
      buffer: 0,
      byteOffset: normOffset,
      byteLength: normBuf.length,
      target: 34962,
    });
    const idxOffset = appendChunk(idxBuf);
    bufferViews.push({
      buffer: 0,
      byteOffset: idxOffset,
      byteLength: idxBuf.length,
      target: 34963,
    });

    const posView = bufferViews.length - 3;
    const normView = bufferViews.length - 2;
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
      bufferView: idxView,
      componentType: 5123,
      count: raw.indices.length,
      type: "SCALAR",
    });

    primitives.push({
      attributes: { POSITION: accessorBase, NORMAL: accessorBase + 1 },
      indices: accessorBase + 2,
      material: part.material,
    });
    accessorBase += 3;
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
  return buildGlb(
    "ClipForgeSpeaker",
    [
      {
        name: "Chassis",
        baseColorFactor: [0.18, 0.22, 0.28, 1.0],
        metallicFactor: 0.75,
        roughnessFactor: 0.28,
      },
    ],
    [{ shape: { kind: "box", size: [1.2, 1.8, 0.9] }, position: [0, 0.9, 0], material: 0 }],
  );
}

function buildCameraGlb(): Buffer {
  return buildGlb(
    "ClipForgeCamera",
    [
      {
        name: "Body",
        baseColorFactor: [0.12, 0.13, 0.15, 1.0],
        metallicFactor: 0.6,
        roughnessFactor: 0.35,
      },
      {
        name: "Lens",
        baseColorFactor: [0.05, 0.06, 0.08, 1.0],
        metallicFactor: 0.85,
        roughnessFactor: 0.15,
      },
      {
        name: "Accent",
        baseColorFactor: [0.75, 0.78, 0.82, 1.0],
        metallicFactor: 0.9,
        roughnessFactor: 0.2,
      },
      {
        name: "Glass",
        baseColorFactor: [0.1, 0.3, 0.5, 1.0],
        metallicFactor: 0.9,
        roughnessFactor: 0.05,
      },
    ],
    [
      { shape: { kind: "box", size: [1.6, 1.0, 0.8] }, position: [0, 0.8, 0], material: 0 },
      {
        shape: { kind: "box", size: [0.22, 0.9, 0.86] },
        position: [0.75, 0.78, 0.02],
        material: 1,
      },
      {
        shape: { kind: "cylinder", radiusTop: 0.42, radiusBottom: 0.42, height: 0.55 },
        position: [0, 0.82, 0.66],
        rotation: [Math.PI / 2, 0, 0],
        material: 1,
      },
      {
        shape: { kind: "cylinder", radiusTop: 0.33, radiusBottom: 0.33, height: 0.06 },
        position: [0, 0.82, 0.955],
        rotation: [Math.PI / 2, 0, 0],
        material: 3,
      },
      { shape: { kind: "box", size: [0.55, 0.28, 0.45] }, position: [0, 1.42, -0.05], material: 0 },
      {
        shape: { kind: "cylinder", radiusTop: 0.1, radiusBottom: 0.1, height: 0.08 },
        position: [0.55, 1.34, 0.1],
        material: 2,
      },
      {
        shape: { kind: "box", size: [0.3, 0.12, 0.06] },
        position: [-0.45, 1.22, 0.41],
        material: 2,
      },
    ],
  );
}

function buildLampGlb(): Buffer {
  return buildGlb(
    "ClipForgeLamp",
    [
      {
        name: "Metal",
        baseColorFactor: [0.22, 0.24, 0.27, 1.0],
        metallicFactor: 0.8,
        roughnessFactor: 0.3,
      },
      {
        name: "Shade",
        baseColorFactor: [0.95, 0.75, 0.45, 1.0],
        metallicFactor: 0.0,
        roughnessFactor: 0.8,
        emissiveFactor: [0.55, 0.32, 0.12],
      },
    ],
    [
      {
        shape: {
          kind: "cylinder",
          radiusTop: 0.48,
          radiusBottom: 0.52,
          height: 0.14,
          segments: 32,
        },
        position: [0, 0.07, 0],
        material: 0,
      },
      {
        shape: { kind: "cylinder", radiusTop: 0.06, radiusBottom: 0.06, height: 2.1, segments: 16 },
        position: [0, 1.15, 0],
        material: 0,
      },
      {
        shape: {
          kind: "cylinder",
          radiusTop: 0.32,
          radiusBottom: 0.68,
          height: 0.75,
          segments: 32,
        },
        position: [0, 2.45, 0],
        material: 1,
      },
    ],
  );
}

function buildTableGlb(): Buffer {
  return buildGlb(
    "ClipForgeTable",
    [
      {
        name: "Wood",
        baseColorFactor: [0.45, 0.28, 0.16, 1.0],
        metallicFactor: 0.05,
        roughnessFactor: 0.6,
      },
      {
        name: "LegMetal",
        baseColorFactor: [0.15, 0.16, 0.18, 1.0],
        metallicFactor: 0.7,
        roughnessFactor: 0.35,
      },
    ],
    [
      { shape: { kind: "box", size: [2.4, 0.12, 1.2] }, position: [0, 1.0, 0], material: 0 },
      ...([-1.05, 1.05] as const).flatMap((x) =>
        ([-0.48, 0.48] as const).map((z) => ({
          shape: { kind: "box", size: [0.12, 0.94, 0.12] } as ShapeSpec,
          position: [x, 0.47, z] as Vec3,
          material: 1,
        })),
      ),
    ],
  );
}

function buildChairGlb(): Buffer {
  return buildGlb(
    "ClipForgeChair",
    [
      {
        name: "Fabric",
        baseColorFactor: [0.22, 0.35, 0.5, 1.0],
        metallicFactor: 0.0,
        roughnessFactor: 0.85,
      },
      {
        name: "Frame",
        baseColorFactor: [0.12, 0.12, 0.14, 1.0],
        metallicFactor: 0.7,
        roughnessFactor: 0.3,
      },
    ],
    [
      { shape: { kind: "box", size: [0.9, 0.12, 0.9] }, position: [0, 0.55, 0], material: 0 },
      { shape: { kind: "box", size: [0.9, 0.9, 0.1] }, position: [0, 1.1, -0.4], material: 0 },
      ...([-0.35, 0.35] as const).flatMap((x) =>
        ([-0.35, 0.35] as const).map((z) => ({
          shape: { kind: "box", size: [0.1, 0.5, 0.1] } as ShapeSpec,
          position: [x, 0.25, z] as Vec3,
          material: 1,
        })),
      ),
    ],
  );
}

function buildGearGlb(): Buffer {
  const teeth = 12;
  const toothParts: PartSpec[] = [];
  for (let i = 0; i < teeth; i++) {
    const angle = (i / teeth) * Math.PI * 2;
    toothParts.push({
      shape: { kind: "box", size: [0.26, 0.22, 0.24] },
      position: [Math.cos(angle) * 0.98, 0.11, Math.sin(angle) * 0.98],
      rotation: [0, -angle, 0],
      material: 0,
    });
  }
  return buildGlb(
    "ClipForgeGear",
    [
      {
        name: "Steel",
        baseColorFactor: [0.55, 0.58, 0.62, 1.0],
        metallicFactor: 0.9,
        roughnessFactor: 0.25,
      },
      {
        name: "Hub",
        baseColorFactor: [0.25, 0.27, 0.3, 1.0],
        metallicFactor: 0.8,
        roughnessFactor: 0.35,
      },
    ],
    [
      {
        shape: { kind: "cylinder", radiusTop: 1.0, radiusBottom: 1.0, height: 0.22, segments: 32 },
        position: [0, 0.11, 0],
        material: 0,
      },
      {
        shape: { kind: "cylinder", radiusTop: 0.3, radiusBottom: 0.3, height: 0.32, segments: 24 },
        position: [0, 0.16, 0],
        material: 1,
      },
      ...toothParts,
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

function buildHdr(width: number, height: number, shader: (u: number, v: number) => Vec3): Buffer {
  const header = Buffer.from(
    `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`,
    "ascii",
  );
  const pixels = Buffer.alloc(width * height * 4);
  let ptr = 0;

  for (let y = 0; y < height; y++) {
    const v = 1 - y / (height - 1); // 1 top, 0 bottom
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const [r, g, b] = shader(u, v);
      const [er, eg, eb, ee] = floatToRgbe(r, g, b);
      pixels[ptr++] = er;
      pixels[ptr++] = eg;
      pixels[ptr++] = eb;
      pixels[ptr++] = ee;
    }
  }

  return Buffer.concat([header, pixels]);
}

function buildStudioSoftHdr(): Buffer {
  return buildHdr(128, 64, (u, v) => {
    let r = 0.15 + v * 0.35;
    let g = 0.18 + v * 0.4;
    let b = 0.24 + v * 0.5;

    const keyDist = Math.hypot(u - 0.25, v - 0.78);
    if (keyDist < 0.14) {
      const boost = (1 - keyDist / 0.14) * 5.0;
      r += boost * 1.0;
      g += boost * 0.96;
      b += boost * 0.9;
    }

    const rimDist = Math.hypot(u - 0.78, v - 0.65);
    if (rimDist < 0.12) {
      const boost = (1 - rimDist / 0.12) * 3.5;
      r += boost * 0.75;
      g += boost * 0.9;
      b += boost * 1.1;
    }

    return [r, g, b];
  });
}

function buildStudioWarmHdr(): Buffer {
  return buildHdr(128, 64, (u, v) => {
    let r = 0.22 + v * 0.38;
    let g = 0.17 + v * 0.3;
    let b = 0.14 + v * 0.22;

    const keyDist = Math.hypot(u - 0.28, v - 0.8);
    if (keyDist < 0.16) {
      const boost = (1 - keyDist / 0.16) * 6.0;
      r += boost * 1.0;
      g += boost * 0.84;
      b += boost * 0.62;
    }

    const rimDist = Math.hypot(u - 0.82, v - 0.62);
    if (rimDist < 0.13) {
      const boost = (1 - rimDist / 0.13) * 3.0;
      r += boost * 0.55;
      g += boost * 0.7;
      b += boost * 1.0;
    }

    return [r, g, b];
  });
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function buildSunsetSkyHdr(): Buffer {
  return buildHdr(128, 64, (u, v) => {
    let r: number;
    let g: number;
    let b: number;

    if (v >= 0.42) {
      const t = Math.min(1, (v - 0.42) / 0.58);
      r = lerp(1.05, 0.07, t);
      g = lerp(0.42, 0.17, t);
      b = lerp(0.16, 0.42, t);
    } else {
      const t = Math.min(1, (0.42 - v) / 0.42);
      r = lerp(0.45, 0.1, t);
      g = lerp(0.22, 0.07, t);
      b = lerp(0.14, 0.06, t);
    }

    const sunDist = Math.hypot(u - 0.5, (v - 0.45) * 1.8);
    if (sunDist < 0.09) {
      const boost = (1 - sunDist / 0.09) * 12.0;
      r += boost * 1.0;
      g += boost * 0.78;
      b += boost * 0.45;
    } else if (sunDist < 0.35) {
      const glow = (1 - sunDist / 0.35) ** 2 * 0.6;
      r += glow;
      g += glow * 0.55;
      b += glow * 0.25;
    }

    return [r, g, b];
  });
}

function hashInt2(a: number, b: number): number {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function buildNightCityHdr(): Buffer {
  return buildHdr(128, 64, (u, v) => {
    let r = 0.02 + v * 0.04;
    let g = 0.03 + v * 0.06;
    let b = 0.08 + v * 0.12;

    const horizon = Math.exp(-(((v - 0.45) / 0.12) ** 2));
    r += horizon * 0.12;
    g += horizon * 0.08;
    b += horizon * 0.2;

    if (v > 0.34 && v < 0.52) {
      const col = Math.floor(u * 44);
      const row = Math.floor((v - 0.34) * 32);
      const h = hashInt2(col, row);
      if (h > 0.68) {
        const bright = 0.6 + (h - 0.68) * 2.5;
        const warm = hashInt2(row, col) > 0.45;
        r += bright * (warm ? 1.0 : 0.35);
        g += bright * (warm ? 0.72 : 0.7);
        b += bright * (warm ? 0.35 : 1.0);
      }
    }

    const moonDist = Math.hypot(u - 0.72, (v - 0.78) * 2);
    if (moonDist < 0.05) {
      const boost = (1 - moonDist / 0.05) * 2.2;
      r += boost * 0.75;
      g += boost * 0.82;
      b += boost * 1.0;
    }

    return [r, g, b];
  });
}

function buildOvercastDayHdr(): Buffer {
  return buildHdr(128, 64, (u, v) => {
    let r = 0.55 + v * 0.25;
    let g = 0.62 + v * 0.25;
    let b = 0.72 + v * 0.22;

    const sunDist = Math.hypot(u - 0.35, v - 0.82);
    if (sunDist < 0.5) {
      const boost = (1 - sunDist / 0.5) ** 2 * 1.8;
      r += boost;
      g += boost;
      b += boost;
    }

    const ground = Math.max(0, 0.4 - v) / 0.4;
    r -= ground * 0.28;
    g -= ground * 0.26;
    b -= ground * 0.22;

    return [r, g, b];
  });
}

function buildWav(
  durationSeconds: number,
  sampleRate: number,
  sampleAt: (t: number) => number,
): Buffer {
  const numSamples = Math.floor(durationSeconds * sampleRate);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = Math.max(-1, Math.min(1, sampleAt(t)));
    buf.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  return buf;
}

function buildChordWav(
  freqs: number[],
  durationSeconds = 6,
  sampleRate = 44100,
  amplitude = 0.12,
  phaseStep = 0,
  tremolo = 0,
): Buffer {
  const fade = 0.6;
  return buildWav(durationSeconds, sampleRate, (t) => {
    const env = Math.min(1, t / fade) * Math.min(1, (durationSeconds - t) / fade);
    const lfo = tremolo > 0 ? 0.85 + 0.15 * Math.sin(2 * Math.PI * tremolo * t) : 1;
    let sample = 0;
    for (let i = 0; i < freqs.length; i++) {
      sample += Math.sin(2 * Math.PI * freqs[i]! * t + i * phaseStep) * amplitude;
    }
    return sample * env * lfo;
  });
}

function buildChimeWav(durationSeconds = 1.6, sampleRate = 44100): Buffer {
  const tones = [1046.5, 1318.51, 1567.98];
  return buildWav(durationSeconds, sampleRate, (t) => {
    const attack = Math.min(1, t / 0.01);
    const fadeOut = Math.min(1, (durationSeconds - t) / 0.05);
    let sample = 0;
    for (let i = 0; i < tones.length; i++) {
      const f = tones[i]!;
      const decay = Math.exp(-t * (3.2 + i * 0.6));
      const stagger = Math.max(0, t - i * 0.06);
      const voice =
        Math.sin(2 * Math.PI * f * stagger) + Math.sin(2 * Math.PI * f * 2 * stagger) * 0.25;
      sample += voice * decay * 0.14;
    }
    return sample * attack * fadeOut;
  });
}

function buildImpactWav(durationSeconds = 1.8, sampleRate = 44100): Buffer {
  let noiseState = 0x12345678;
  const nextNoise = (): number => {
    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0;
    return (noiseState / 4294967296) * 2 - 1;
  };
  return buildWav(durationSeconds, sampleRate, (t) => {
    const attack = Math.min(1, t / 0.005);
    const fadeOut = Math.min(1, (durationSeconds - t) / 0.05);
    const phase = 2 * Math.PI * (90 * t - (52 / 2.4) * Math.min(t, 1.2) ** 2);
    const sweep = Math.sin(phase) * Math.exp(-t * 2.8) * 0.55;
    const noise = nextNoise() * Math.exp(-t * 8) * 0.25;
    return (sweep + noise) * attack * fadeOut;
  });
}

function buildWhooshWav(durationSeconds = 0.9, sampleRate = 44100): Buffer {
  let noiseState = 0x9e3779b9;
  let lowpass = 0;
  const nextNoise = (): number => {
    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0;
    return (noiseState / 4294967296) * 2 - 1;
  };
  return buildWav(durationSeconds, sampleRate, (t) => {
    const progress = t / durationSeconds;
    const cutoff = 0.02 + 0.35 * Math.sin(Math.PI * progress);
    lowpass += cutoff * (nextNoise() - lowpass);
    const env = Math.sin(Math.PI * progress) ** 2;
    return lowpass * env * 1.5;
  });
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

function buildGridPanelPng(size = 256): Buffer {
  const cell = 32;
  return buildPng(size, size, (x, y) => {
    const grain = (hashInt2(x, y) - 0.5) * 8;
    const gx = x % cell;
    const gy = y % cell;
    const onLine = gx < 2 || gy < 2;
    const onCross = gx < 4 && gy < 4;
    const baseR = 28 + grain;
    const baseG = 38 + grain;
    const baseB = 52 + grain;
    if (onCross) return [120, 220, 255];
    if (onLine) return [lerp(baseR, 56, 0.55), lerp(baseG, 189, 0.55), lerp(baseB, 248, 0.55)];
    return [baseR, baseG, baseB];
  });
}

function buildBrushedMetalPng(size = 256): Buffer {
  const rowShift = new Float32Array(size);
  for (let y = 0; y < size; y++) {
    rowShift[y] = (hashInt2(y, 17) - 0.5) * 26;
  }
  return buildPng(size, size, (x, y) => {
    const streak = Math.sin((y / size) * Math.PI * 24) * 6;
    const fine = (hashInt2(x, y) - 0.5) * 18;
    const base = 150 + rowShift[y]! + streak + fine;
    return [base - 4, base, base + 6];
  });
}

async function main(): Promise<void> {
  const root = path.resolve("assets");
  const subdirs = ["models", "hdri", "audio", "textures"];
  for (const dir of subdirs) {
    await fs.mkdir(path.join(root, dir), { recursive: true });
  }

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
      data: buildChordWav([130.81, 164.81, 196.0, 246.94]),
    },
    {
      id: "ambient-warm",
      type: "audio",
      file: "audio/ambient-warm.wav",
      data: buildChordWav([174.61, 220.0, 261.63, 329.63], 6, 44100, 0.1, 0.7, 0.25),
    },
    {
      id: "ambient-deep",
      type: "audio",
      file: "audio/ambient-deep.wav",
      data: buildChordWav([110.0, 130.81, 164.81, 196.0], 6, 44100, 0.11, 1.1, 0.18),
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

    {
      id: "grid-panel",
      type: "texture",
      file: "textures/grid-panel.png",
      data: buildGridPanelPng(),
    },
    {
      id: "brushed-metal",
      type: "texture",
      file: "textures/brushed-metal.png",
      data: buildBrushedMetalPng(),
    },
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
