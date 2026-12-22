import fs from "node:fs/promises";
import path from "node:path";

/**
 * Generates minimal, self-contained local assets for ClipForge MVP:
 * - assets/models/product-speaker.glb (valid binary glTF 2.0)
 * - assets/hdri/studio-soft.hdr (valid Radiance RGBE .hdr)
 * - assets/audio/ambient-bed.wav (valid 16-bit PCM WAV)
 * - assets/manifest.json
 */

function createBoxGeometryData(
  sx: number,
  sy: number,
  sz: number,
  offsetY = 0,
): { positions: Float32Array; normals: Float32Array; indices: Uint16Array } {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const cy = offsetY;

  const faces: Array<{ n: [number, number, number]; v: Array<[number, number, number]> }> = [
    { n: [0, 0, 1], v: [[-hx, cy - hy, hz], [hx, cy - hy, hz], [hx, cy + hy, hz], [-hx, cy + hy, hz]] },
    { n: [0, 0, -1], v: [[hx, cy - hy, -hz], [-hx, cy - hy, -hz], [-hx, cy + hy, -hz], [hx, cy + hy, -hz]] },
    { n: [0, 1, 0], v: [[-hx, cy + hy, hz], [hx, cy + hy, hz], [hx, cy + hy, -hz], [-hx, cy + hy, -hz]] },
    { n: [0, -1, 0], v: [[-hx, cy - hy, -hz], [hx, cy - hy, -hz], [hx, cy - hy, hz], [-hx, cy - hy, hz]] },
    { n: [1, 0, 0], v: [[hx, cy - hy, hz], [hx, cy - hy, -hz], [hx, cy + hy, -hz], [hx, cy + hy, hz]] },
    { n: [-1, 0, 0], v: [[-hx, cy - hy, -hz], [-hx, cy - hy, hz], [-hx, cy + hy, hz], [-hx, cy + hy, -hz]] },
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

function buildMinimalGlb(): Buffer {
  const body = createBoxGeometryData(1.2, 1.8, 0.9, 0.9);
  const posBytes = Buffer.from(body.positions.buffer);
  const normBytes = Buffer.from(body.normals.buffer);
  const idxBytes = Buffer.from(body.indices.buffer);

  const binUnpadded = Buffer.concat([posBytes, normBytes, idxBytes]);
  const binPad = (4 - (binUnpadded.length % 4)) % 4;
  const binBuffer = Buffer.concat([binUnpadded, Buffer.alloc(binPad)]);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < body.positions.length; i += 3) {
    const x = body.positions[i]!;
    const y = body.positions[i + 1]!;
    const z = body.positions[i + 2]!;
    minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
  }

  const gltf = {
    asset: { version: "2.0", generator: "ClipForge Asset Generator" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "ClipForgeSpeaker" }],
    materials: [
      {
        name: "Chassis",
        pbrMetallicRoughness: {
          baseColorFactor: [0.18, 0.22, 0.28, 1.0],
          metallicFactor: 0.75,
          roughnessFactor: 0.28,
        },
      },
    ],
    meshes: [
      {
        name: "SpeakerBody",
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1 },
            indices: 2,
            material: 0,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binBuffer.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: normBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length + normBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: body.positions.length / 3,
        type: "VEC3",
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      {
        bufferView: 1,
        componentType: 5126,
        count: body.normals.length / 3,
        type: "VEC3",
      },
      {
        bufferView: 2,
        componentType: 5123,
        count: body.indices.length,
        type: "SCALAR",
      },
    ],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binBuffer.length;
  const out = Buffer.alloc(totalLength);
  let offset = 0;

  // GLB Header
  out.writeUInt32LE(0x46546c67, offset); offset += 4; // 'glTF'
  out.writeUInt32LE(2, offset); offset += 4;
  out.writeUInt32LE(totalLength, offset); offset += 4;

  // JSON Chunk
  out.writeUInt32LE(jsonChunk.length, offset); offset += 4;
  out.writeUInt32LE(0x4e4f534a, offset); offset += 4; // 'JSON'
  jsonChunk.copy(out, offset); offset += jsonChunk.length;

  // BIN Chunk
  out.writeUInt32LE(binBuffer.length, offset); offset += 4;
  out.writeUInt32LE(0x004e4942, offset); offset += 4; // 'BIN\0'
  binBuffer.copy(out, offset);

  return out;
}

function floatToRgbe(r: number, g: number, b: number): [number, number, number, number] {
  const maxVal = Math.max(r, g, b);
  if (maxVal < 1e-32) return [0, 0, 0, 0];
  const exp = Math.floor(Math.log2(maxVal)) + 1;
  const scale = Math.pow(2, -exp) * 256;
  return [
    Math.min(255, Math.max(0, Math.floor(r * scale))),
    Math.min(255, Math.max(0, Math.floor(g * scale))),
    Math.min(255, Math.max(0, Math.floor(b * scale))),
    exp + 128,
  ];
}

function buildStudioHdr(width = 128, height = 64): Buffer {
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
      // Soft studio gradient + two bright softboxes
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

      const [er, eg, eb, ee] = floatToRgbe(r, g, b);
      pixels[ptr++] = er;
      pixels[ptr++] = eg;
      pixels[ptr++] = eb;
      pixels[ptr++] = ee;
    }
  }

  return Buffer.concat([header, pixels]);
}

function buildAmbientWav(durationSeconds = 6, sampleRate = 44100): Buffer {
  const numSamples = Math.floor(durationSeconds * sampleRate);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  // Soft Cmaj7 chord pad (C3, E3, G3, B3)
  const freqs = [130.81, 164.81, 196.0, 246.94];
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t / 0.6) * Math.min(1, (durationSeconds - t) / 0.6);
    let sample = 0;
    for (const f of freqs) {
      sample += Math.sin(2 * Math.PI * f * t) * 0.12;
    }
    const clamped = Math.max(-1, Math.min(1, sample * env));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  return buf;
}

async function main(): Promise<void> {
  const root = path.resolve("assets");
  await fs.mkdir(path.join(root, "models"), { recursive: true });
  await fs.mkdir(path.join(root, "hdri"), { recursive: true });
  await fs.mkdir(path.join(root, "audio"), { recursive: true });

  await fs.writeFile(path.join(root, "models", "product-speaker.glb"), buildMinimalGlb());
  await fs.writeFile(path.join(root, "hdri", "studio-soft.hdr"), buildStudioHdr());
  await fs.writeFile(path.join(root, "audio", "ambient-bed.wav"), buildAmbientWav());

  const manifest = {
    schemaVersion: "1.0",
    assets: [
      {
        id: "product-speaker",
        type: "glb",
        path: "models/product-speaker.glb",
        license: "CC0-1.0",
        author: "ClipForge Procedural Generator",
        attribution: "Generated locally by scripts/generate-assets.ts",
      },
      {
        id: "studio-soft",
        type: "hdri",
        path: "hdri/studio-soft.hdr",
        license: "CC0-1.0",
        author: "ClipForge Procedural Generator",
        attribution: "Generated locally by scripts/generate-assets.ts",
      },
      {
        id: "ambient-bed",
        type: "audio",
        path: "audio/ambient-bed.wav",
        license: "CC0-1.0",
        author: "ClipForge Procedural Generator",
        attribution: "Generated locally by scripts/generate-assets.ts",
      },
    ],
  };

  await fs.writeFile(
    path.join(root, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8",
  );
  console.log("Generated local assets in assets/ successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
