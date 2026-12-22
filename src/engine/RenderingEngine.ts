import * as THREE from "three";
import { QUALITY_PRESETS } from "@shared/presets.js";
import type { GpuInfo, QualityPreset } from "@shared/types/core.js";
import type { SceneDefinition } from "@shared/schema/scene.schema.js";

export class RenderingEngine {
  readonly renderer: THREE.WebGLRenderer;
  private quality: QualityPreset = "standard";

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  configure(sceneDef: SceneDefinition, qualityOverride?: QualityPreset): void {
    this.quality = qualityOverride ?? sceneDef.render.quality;
    const preset = QUALITY_PRESETS[this.quality];

    const { width, height } = sceneDef.video;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = sceneDef.render.shadows && preset.shadows;
    this.renderer.toneMappingExposure = sceneDef.render.exposure;

    switch (sceneDef.render.toneMapping) {
      case "agx":
        this.renderer.toneMapping = THREE.AgXToneMapping;
        break;
      case "neutral":
        this.renderer.toneMapping = THREE.NeutralToneMapping;
        break;
      case "linear":
        this.renderer.toneMapping = THREE.LinearToneMapping;
        break;
      default:
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        break;
    }
  }

  getShadowMapSize(): number {
    return QUALITY_PRESETS[this.quality].shadowMapSize;
  }

  compile(scene: THREE.Scene, camera: THREE.Camera): number {
    const start = performance.now();
    this.renderer.compile(scene, camera);
    return Math.round(performance.now() - start);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): number {
    const start = performance.now();
    this.renderer.render(scene, camera);
    return performance.now() - start;
  }

  getGpuInfo(): GpuInfo {
    const gl = this.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const vendor = ext
      ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL))
      : String(gl.getParameter(gl.VENDOR));
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));

    const lower = renderer.toLowerCase();
    const backend: GpuInfo["backend"] =
      lower.includes("swiftshader") || lower.includes("llvmpipe") || lower.includes("software")
        ? "swiftshader"
        : renderer && renderer !== "null"
          ? "hardware-gpu"
          : "unknown";

    return { vendor, renderer, backend };
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
