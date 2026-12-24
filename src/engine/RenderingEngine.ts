import * as THREE from "three";
import {
  BloomEffect,
  BrightnessContrastEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  type Effect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { QUALITY_PRESETS, renderSize } from "@shared/presets.js";
import type { GpuInfo, QualityPreset } from "@shared/types/core.js";
import type { SceneDefinition } from "@shared/schema/scene.schema.js";

export class RenderingEngine {
  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private quality: QualityPreset = "standard";
  private useComposer = false;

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
    this.renderer.localClippingEnabled = true;
  }

  configure(
    sceneDef: SceneDefinition,
    scene: THREE.Scene,
    camera: THREE.Camera,
    qualityOverride?: QualityPreset,
  ): void {
    this.disposeComposer();

    this.quality = qualityOverride ?? sceneDef.render.quality;
    const preset = QUALITY_PRESETS[this.quality];

    const { width, height } = renderSize(sceneDef.video.width, sceneDef.video.height, this.quality);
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

    const pp = sceneDef.render.postprocessing;
    const wantAo = (pp?.ao ?? preset.ao !== "none") && preset.ao !== "none";
    const wantBloom = pp?.bloom?.enabled ?? preset.bloom;
    const wantGrading = preset.colorGrading || Boolean(pp?.colorGrading);
    const wantSmaa = preset.antialiasing !== "none";

    this.useComposer =
      this.quality !== "preview" && (wantAo || wantBloom || wantGrading || wantSmaa);

    if (!this.useComposer) {
      return;
    }

    const composer = new EffectComposer(this.renderer, {
      multisampling: wantAo ? 0 : 4,
    });
    composer.setSize(width, height, false);
    composer.addPass(new RenderPass(scene, camera));

    if (wantAo) {
      try {
        const aoPass = new N8AOPostPass(scene, camera, width, height);
        aoPass.configuration.aoRadius = 1.5;
        aoPass.configuration.intensity = 1.4;
        aoPass.configuration.halfRes = preset.ao === "half";
        composer.addPass(aoPass);
      } catch (error) {
        console.warn(`ClipForge: N8AO initialization failed: ${String(error)}`);
      }
    }

    const effects: Effect[] = [];
    if (wantBloom) {
      effects.push(
        new BloomEffect({
          intensity: pp?.bloom?.intensity ?? 0.35,
          luminanceThreshold: pp?.bloom?.threshold ?? 0.9,
          mipmapBlur: true,
        }),
      );
    }

    if (wantGrading) {
      effects.push(
        new BrightnessContrastEffect({
          brightness: 0.0,
          contrast: pp?.colorGrading?.contrast ?? 0.04,
        }),
      );
      effects.push(
        new HueSaturationEffect({
          hue: 0.0,
          saturation: pp?.colorGrading?.saturation ?? 0.04,
        }),
      );
    }

    if (wantSmaa) {
      const smaaPreset =
        preset.antialiasing === "smaa-ultra"
          ? SMAAPreset.ULTRA
          : preset.antialiasing === "smaa-high"
            ? SMAAPreset.HIGH
            : SMAAPreset.LOW;
      effects.push(new SMAAEffect({ preset: smaaPreset }));
    }

    if (effects.length > 0) {
      composer.addPass(new EffectPass(camera, ...effects));
    }

    this.composer = composer;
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
    if (this.useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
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

  disposeComposer(): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.useComposer = false;
  }

  dispose(): void {
    this.disposeComposer();
    this.renderer.dispose();
  }
}
