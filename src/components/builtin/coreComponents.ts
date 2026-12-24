import * as THREE from "three";
import { z } from "zod";
import { GeometryEngine } from "@engine/GeometryEngine.js";
import type { ComponentRegistry } from "../registry.js";

const geometryEngine = new GeometryEngine();

export function registerBuiltinComponents(registry: ComponentRegistry): void {
  // 1. Geometry: GLB Model
  registry.register({
    id: "geometry.glb-model",
    category: "geometry",
    description: "Loads a local GLB/glTF model with optional material override",
    schema: z.object({
      assetPath: z.string().min(1),
      scale: z.number().positive().default(1),
      colorOverride: z.string().optional(),
      metalnessOverride: z.number().min(0).max(1).optional(),
      roughnessOverride: z.number().min(0).max(1).optional(),
    }),
    create: async (cfg, ctx) => {
      const group = await ctx.assets.loadGlb(cfg.assetPath);
      group.scale.setScalar(cfg.scale);
      group.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          if (
            (cfg.colorOverride ||
              cfg.metalnessOverride !== undefined ||
              cfg.roughnessOverride !== undefined) &&
            node.material instanceof THREE.MeshStandardMaterial
          ) {
            const mat = node.material.clone();
            if (cfg.colorOverride) mat.color.set(cfg.colorOverride);
            if (cfg.metalnessOverride !== undefined) mat.metalness = cfg.metalnessOverride;
            if (cfg.roughnessOverride !== undefined) mat.roughness = cfg.roughnessOverride;
            node.material = ctx.trackDisposable(mat);
          }
        }
      });
      ctx.trackObject(group);
      return { object3D: group };
    },
  });

  // 2. Geometry: Tube Path (pipes, conduits, connectors)
  registry.register({
    id: "geometry.tube-path",
    category: "geometry",
    schema: z.object({
      points: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2),
      radius: z.number().positive().default(0.1),
      color: z.string().default("#64748b"),
      metalness: z.number().min(0).max(1).default(0.5),
      roughness: z.number().min(0).max(1).default(0.35),
    }),
    create: (cfg, ctx) => {
      const geo = geometryEngine.createTube(cfg.points, cfg.radius);
      const mat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        metalness: cfg.metalness,
        roughness: cfg.roughness,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      ctx.trackObject(mesh);
      return { object3D: mesh };
    },
  });

  // 3. Architecture: Cutaway House (uses three-bvh-csg subtraction)
  registry.register({
    id: "architecture.cutaway-house",
    category: "architecture",
    description: "Procedural cutaway house shell with roof and interior floor using CSG",
    schema: z.object({
      width: z.number().positive().default(4.2),
      depth: z.number().positive().default(3.6),
      wallHeight: z.number().positive().default(2.6),
      wallColor: z.string().default("#e2e8f0"),
      roofColor: z.string().default("#b45309"),
    }),
    create: (cfg, ctx) => {
      const group = new THREE.Group();
      const outer = new THREE.BoxGeometry(cfg.width, cfg.wallHeight, cfg.depth);
      const inner = new THREE.BoxGeometry(
        cfg.width - 0.35,
        cfg.wallHeight - 0.25,
        cfg.depth - 0.35,
      );
      const hollow = geometryEngine.booleanOp(outer, inner, "subtract", [0, 0.1, 0]);
      outer.dispose();
      inner.dispose();

      // Cut front-right corner for cutaway view
      const cutter = new THREE.BoxGeometry(
        cfg.width * 0.65,
        cfg.wallHeight + 0.4,
        cfg.depth * 0.65,
      );
      const cutawayGeo = geometryEngine.booleanOp(hollow, cutter, "subtract", [
        cfg.width * 0.28,
        0.1,
        cfg.depth * 0.28,
      ]);
      hollow.dispose();
      cutter.dispose();

      const wallMat = new THREE.MeshStandardMaterial({
        color: cfg.wallColor,
        roughness: 0.82,
        metalness: 0.05,
      });
      const walls = new THREE.Mesh(cutawayGeo, wallMat);
      walls.position.y = cfg.wallHeight / 2;
      walls.castShadow = true;
      walls.receiveShadow = true;
      group.add(walls);

      // Pitched roof (half cutaway)
      const roofGeo = new THREE.ConeGeometry(Math.max(cfg.width, cfg.depth) * 0.78, 1.5, 4);
      roofGeo.rotateY(Math.PI / 4);
      const roofMat = new THREE.MeshStandardMaterial({
        color: cfg.roofColor,
        roughness: 0.7,
        metalness: 0.1,
      });
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = cfg.wallHeight + 0.75;
      roof.castShadow = true;
      group.add(roof);

      ctx.trackObject(group);
      return { object3D: group };
    },
  });

  // 4. Architecture: Terrain Slice
  registry.register({
    id: "architecture.terrain-slice",
    category: "architecture",
    schema: z.object({
      width: z.number().positive().default(10),
      depth: z.number().positive().default(8),
      height: z.number().positive().default(2.6),
      soilColor: z.string().default("#5c4033"),
      topColor: z.string().default("#3f6212"),
    }),
    create: (cfg, ctx) => {
      const group = new THREE.Group();
      const soilGeo = geometryEngine.createTerrainSlice(cfg.width, cfg.depth, cfg.height, 20, 0.12);
      const soilMat = new THREE.MeshStandardMaterial({ color: cfg.soilColor, roughness: 0.95 });
      const soil = new THREE.Mesh(soilGeo, soilMat);
      soil.position.y = -cfg.height / 2;
      soil.receiveShadow = true;
      group.add(soil);

      const grassGeo = new THREE.BoxGeometry(cfg.width + 0.02, 0.18, cfg.depth + 0.02);
      const grassMat = new THREE.MeshStandardMaterial({ color: cfg.topColor, roughness: 0.88 });
      const grass = new THREE.Mesh(grassGeo, grassMat);
      grass.position.y = 0.05;
      grass.receiveShadow = true;
      group.add(grass);

      ctx.trackObject(group);
      return { object3D: group };
    },
  });

  // 5. Environment: Ground Grid
  registry.register({
    id: "environment.ground-grid",
    category: "environment",
    schema: z.object({
      size: z.number().positive().default(24),
      divisions: z.number().int().min(4).max(100).default(24),
      colorCenterLine: z.string().default("#38bdf8"),
      colorGrid: z.string().default("#334155"),
    }),
    create: (cfg, ctx) => {
      const grid = new THREE.GridHelper(
        cfg.size,
        cfg.divisions,
        cfg.colorCenterLine,
        cfg.colorGrid,
      );
      grid.position.y = 0.005;
      ctx.trackObject(grid);
      return { object3D: grid };
    },
  });

  // 6. Effects: Rain Field (stateless deterministic InstancedMesh)
  registry.register({
    id: "effects.rain-field",
    category: "effects",
    description: "Illustrative procedural rain drops using stateless deterministic time",
    schema: z.object({
      count: z.number().int().min(10).max(3000).default(400),
      areaWidth: z.number().positive().default(10),
      areaDepth: z.number().positive().default(8),
      topY: z.number().default(8),
      bottomY: z.number().default(0.2),
      speed: z.number().positive().default(9),
      color: z.string().default("#7dd3fc"),
    }),
    create: (cfg, ctx) => {
      const rng = ctx.createRng("rain-field");
      const geo = new THREE.CylinderGeometry(0.012, 0.012, 0.35, 5);
      const mat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: 0.65,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, cfg.count);
      const seeds = Array.from({ length: cfg.count }, () => ({
        x: (rng() - 0.5) * cfg.areaWidth,
        z: (rng() - 0.5) * cfg.areaDepth,
        phase: rng(),
        speedScale: 0.85 + rng() * 0.3,
      }));
      const dummy = new THREE.Object3D();
      const span = Math.max(0.5, cfg.topY - cfg.bottomY);

      ctx.trackObject(mesh);
      return {
        object3D: mesh,
        update: (frame) => {
          for (let i = 0; i < cfg.count; i++) {
            const s = seeds[i]!;
            const p = (s.phase + (frame.timeSeconds * cfg.speed * s.speedScale) / span) % 1;
            const y = cfg.topY - p * span;
            dummy.position.set(s.x, y, s.z);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        },
      };
    },
  });

  // 7. Effects: Flow Particles along a 3D spline path (stateless deterministic)
  registry.register({
    id: "effects.flow-particles",
    category: "effects",
    schema: z.object({
      points: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2),
      count: z.number().int().min(4).max(500).default(36),
      radius: z.number().positive().default(0.08),
      speed: z.number().positive().default(0.35),
      color: z.string().default("#38bdf8"),
    }),
    create: (cfg, ctx) => {
      const curve = new THREE.CatmullRomCurve3(cfg.points.map((p) => new THREE.Vector3(...p)));
      const geo = new THREE.SphereGeometry(cfg.radius, 10, 10);
      const mat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        emissive: cfg.color,
        emissiveIntensity: 0.8,
        roughness: 0.2,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, cfg.count);
      const dummy = new THREE.Object3D();
      const pos = new THREE.Vector3();

      ctx.trackObject(mesh);
      return {
        object3D: mesh,
        update: (frame) => {
          for (let i = 0; i < cfg.count; i++) {
            const t = (i / cfg.count + frame.timeSeconds * cfg.speed) % 1;
            curve.getPointAt(t, pos);
            dummy.position.copy(pos);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        },
      };
    },
  });

  // 8. Effects: Animated Water Level inside a tank
  registry.register({
    id: "effects.water-level",
    category: "effects",
    schema: z.object({
      radius: z.number().positive().default(0.85),
      maxHeight: z.number().positive().default(1.4),
      startFill: z.number().min(0).max(1).default(0.15),
      endFill: z.number().min(0).max(1).default(0.85),
      color: z.string().default("#0ea5e9"),
    }),
    create: (cfg, ctx) => {
      const geo = new THREE.CylinderGeometry(cfg.radius, cfg.radius, 1, 24);
      geo.translate(0, 0.5, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        transparent: true,
        opacity: 0.78,
        roughness: 0.12,
        metalness: 0.05,
      });
      const mesh = new THREE.Mesh(geo, mat);
      ctx.trackObject(mesh);
      return {
        object3D: mesh,
        update: (frame) => {
          const fill = cfg.startFill + (cfg.endFill - cfg.startFill) * frame.progress;
          mesh.scale.y = Math.max(0.02, fill * cfg.maxHeight);
        },
      };
    },
  });

  // 9. Mechanical: Exploded Assembly Group (gear + shaft + housing + bolts)
  registry.register({
    id: "mechanical.exploded-assembly",
    category: "mechanical",
    schema: z.object({
      explodeDistance: z.number().min(0).default(2.2),
      accentColor: z.string().default("#f59e0b"),
      showReassembly: z.boolean().default(true),
    }),
    create: (cfg, ctx) => {
      const root = new THREE.Group();
      const steel = new THREE.MeshStandardMaterial({
        color: "#94a3b8",
        metalness: 0.85,
        roughness: 0.25,
      });
      const darkSteel = new THREE.MeshStandardMaterial({
        color: "#334155",
        metalness: 0.8,
        roughness: 0.35,
      });
      const accent = new THREE.MeshStandardMaterial({
        color: cfg.accentColor,
        metalness: 0.65,
        roughness: 0.3,
      });

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.8, 24), steel);
      shaft.rotation.z = Math.PI / 2;
      shaft.castShadow = true;

      const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.36, 18), accent);
      gear.rotation.z = Math.PI / 2;
      gear.castShadow = true;

      const housingLeft = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.15, 0.45, 28),
        darkSteel,
      );
      housingLeft.rotation.z = Math.PI / 2;
      housingLeft.castShadow = true;

      const housingRight = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.15, 0.45, 28),
        darkSteel,
      );
      housingRight.rotation.z = Math.PI / 2;
      housingRight.castShadow = true;

      root.add(shaft, gear, housingLeft, housingRight);
      ctx.trackObject(root);

      return {
        object3D: root,
        update: (frame) => {
          const p = frame.progress;
          const factor = cfg.showReassembly ? Math.sin(p * Math.PI) : Math.min(1, p * 1.4);
          const d = factor * cfg.explodeDistance;
          housingLeft.position.x = -0.55 - d;
          housingRight.position.x = 0.55 + d;
          gear.rotation.x = frame.timeSeconds * 1.4;
          shaft.rotation.x = frame.timeSeconds * 1.4;
        },
      };
    },
  });

  // 10. Charts: Animated 3D Bar Chart
  registry.register({
    id: "charts.bar-chart-3d",
    category: "charts",
    schema: z.object({
      dataset: z
        .array(
          z.object({
            label: z.string(),
            value: z.number().positive(),
            color: z.string().default("#38bdf8"),
          }),
        )
        .min(1),
      spacing: z.number().positive().default(1.35),
      barWidth: z.number().positive().default(0.8),
      maxHeight: z.number().positive().default(4.5),
      staggerSeconds: z.number().min(0).default(0.25),
    }),
    create: (cfg, ctx) => {
      const group = new THREE.Group();
      const maxVal = Math.max(...cfg.dataset.map((d) => d.value), 1);
      const totalWidth = (cfg.dataset.length - 1) * cfg.spacing;
      const bars: Array<{ mesh: THREE.Mesh; targetH: number; index: number }> = [];

      cfg.dataset.forEach((item, index) => {
        const geo = new THREE.BoxGeometry(cfg.barWidth, 1, cfg.barWidth);
        geo.translate(0, 0.5, 0);
        const mat = new THREE.MeshStandardMaterial({
          color: item.color,
          roughness: 0.3,
          metalness: 0.2,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.x = index * cfg.spacing - totalWidth / 2;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        bars.push({
          mesh,
          targetH: (item.value / maxVal) * cfg.maxHeight,
          index,
        });
      });

      ctx.trackObject(group);
      return {
        object3D: group,
        update: (frame) => {
          for (const b of bars) {
            const localT = Math.max(
              0,
              Math.min(1, (frame.timeSeconds - b.index * cfg.staggerSeconds) / 0.9),
            );
            const eased = 1 - (1 - localT) ** 3;
            b.mesh.scale.y = Math.max(0.02, b.targetH * eased);
          }
        },
      };
    },
  });

  // 11. Scientific: Solar System Orbital Assembly
  registry.register({
    id: "scientific.solar-system",
    category: "scientific",
    schema: z.object({
      orbitSpeedScale: z.number().positive().default(1),
      planets: z
        .array(
          z.object({
            name: z.string(),
            orbitRadius: z.number().positive(),
            radius: z.number().positive(),
            speed: z.number().positive(),
            color: z.string(),
          }),
        )
        .default([
          { name: "Mercury", orbitRadius: 1.8, radius: 0.16, speed: 1.6, color: "#94a3b8" },
          { name: "Venus", orbitRadius: 2.6, radius: 0.24, speed: 1.1, color: "#f59e0b" },
          { name: "Earth", orbitRadius: 3.5, radius: 0.28, speed: 0.8, color: "#38bdf8" },
          { name: "Mars", orbitRadius: 4.4, radius: 0.22, speed: 0.55, color: "#ef4444" },
        ]),
    }),
    create: (cfg, ctx) => {
      const root = new THREE.Group();
      const sun = new THREE.Mesh(
        new THREE.SphereGeometry(0.85, 32, 24),
        new THREE.MeshStandardMaterial({
          color: "#fbbf24",
          emissive: "#f59e0b",
          emissiveIntensity: 1.8,
          roughness: 0.2,
        }),
      );
      root.add(sun);

      const bodies: Array<{ mesh: THREE.Mesh; orbitRadius: number; speed: number; phase: number }> =
        [];
      const rng = ctx.createRng("solar-system");

      for (const p of cfg.planets) {
        const ringGeo = new THREE.TorusGeometry(p.orbitRadius, 0.015, 8, 72);
        ringGeo.rotateX(Math.PI / 2);
        const ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({ color: "#475569", transparent: true, opacity: 0.55 }),
        );
        root.add(ring);

        const planet = new THREE.Mesh(
          new THREE.SphereGeometry(p.radius, 24, 18),
          new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.55, metalness: 0.1 }),
        );
        planet.castShadow = true;
        root.add(planet);
        bodies.push({
          mesh: planet,
          orbitRadius: p.orbitRadius,
          speed: p.speed * cfg.orbitSpeedScale,
          phase: rng() * Math.PI * 2,
        });
      }

      ctx.trackObject(root);
      return {
        object3D: root,
        update: (frame) => {
          for (const b of bodies) {
            const a = b.phase + frame.timeSeconds * b.speed;
            b.mesh.position.set(Math.cos(a) * b.orbitRadius, 0, Math.sin(a) * b.orbitRadius);
            b.mesh.rotation.y = frame.timeSeconds * 1.2;
          }
        },
      };
    },
  });

  // 12. Architecture: Staged Construction Building
  registry.register({
    id: "architecture.staged-building",
    category: "architecture",
    schema: z.object({
      floors: z.number().int().min(1).max(8).default(3),
      width: z.number().positive().default(4),
      depth: z.number().positive().default(3.2),
      floorHeight: z.number().positive().default(1.2),
      frameColor: z.string().default("#cbd5e1"),
      accentColor: z.string().default("#38bdf8"),
    }),
    create: (cfg, ctx) => {
      const root = new THREE.Group();
      const concrete = new THREE.MeshStandardMaterial({ color: cfg.frameColor, roughness: 0.85 });
      const glass = new THREE.MeshStandardMaterial({
        color: cfg.accentColor,
        transparent: true,
        opacity: 0.45,
        roughness: 0.1,
        metalness: 0.2,
      });

      const stages: Array<{ obj: THREE.Object3D; start: number; end: number }> = [];
      const totalStages = cfg.floors * 2 + 1;
      const step = 1 / totalStages;

      // Foundation
      const foundation = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.width + 0.5, 0.3, cfg.depth + 0.5),
        concrete,
      );
      foundation.position.y = 0.15;
      foundation.receiveShadow = true;
      root.add(foundation);
      stages.push({ obj: foundation, start: 0, end: step });

      for (let f = 0; f < cfg.floors; f++) {
        const yBase = 0.3 + f * cfg.floorHeight;
        const colGroup = new THREE.Group();
        const cx = cfg.width / 2 - 0.2;
        const cz = cfg.depth / 2 - 0.2;
        for (const sx of [-cx, cx]) {
          for (const sz of [-cz, cz]) {
            const col = new THREE.Mesh(
              new THREE.BoxGeometry(0.24, cfg.floorHeight, 0.24),
              concrete,
            );
            col.position.set(sx, yBase + cfg.floorHeight / 2, sz);
            col.castShadow = true;
            colGroup.add(col);
          }
        }
        root.add(colGroup);
        const colStart = (1 + f * 2) * step;
        stages.push({ obj: colGroup, start: colStart, end: colStart + step });

        const slabGroup = new THREE.Group();
        const slab = new THREE.Mesh(new THREE.BoxGeometry(cfg.width, 0.16, cfg.depth), concrete);
        slab.position.y = yBase + cfg.floorHeight;
        slab.castShadow = true;
        slab.receiveShadow = true;
        const facade = new THREE.Mesh(
          new THREE.BoxGeometry(cfg.width - 0.1, cfg.floorHeight - 0.16, cfg.depth - 0.1),
          glass,
        );
        facade.position.y = yBase + cfg.floorHeight / 2;
        slabGroup.add(slab, facade);
        root.add(slabGroup);
        const slabStart = (2 + f * 2) * step;
        stages.push({ obj: slabGroup, start: slabStart, end: slabStart + step });
      }

      ctx.trackObject(root);
      return {
        object3D: root,
        update: (frame) => {
          for (const s of stages) {
            const local = Math.max(
              0,
              Math.min(1, (frame.progress - s.start) / Math.max(0.01, s.end - s.start)),
            );
            s.obj.visible = local > 0.001;
            const eased = 1 - (1 - local) ** 3;
            s.obj.scale.set(1, Math.max(0.01, eased), 1);
          }
        },
      };
    },
  });
}
