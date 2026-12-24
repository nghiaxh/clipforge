import fs from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "playwright";
import type { SceneDefinition } from "../../shared/schema/scene.schema.js";
import type { GpuInfo, QualityPreset } from "../../shared/types/core.js";
import { getChromiumLaunchArgs, type GpuBackendOption } from "./GpuDiagnostics.js";

export interface BrowserRenderOptions {
  browser?: Browser;
  serverUrl: string;
  scene: SceneDefinition;
  quality: QualityPreset;
  framesDir: string;
  gpuBackend?: GpuBackendOption;
  onProgress?: (frameIndex: number, totalFrames: number, frameMs: number) => void;
  signal?: AbortSignal;
}

export interface BrowserRenderResult {
  totalFrames: number;
  renderedFrames: number;
  skippedResumedFrames: number;
  gpuInfo: GpuInfo;
  avgFrameMs: number;
  warnings: string[];
}

export function launchBrowser(backend: GpuBackendOption = "auto"): Promise<Browser> {
  return chromium.launch({
    headless: true,
    handleSIGINT: false,
    handleSIGTERM: false,
    args: getChromiumLaunchArgs(backend),
  });
}

export async function renderFramesInBrowser(
  options: BrowserRenderOptions,
): Promise<BrowserRenderResult> {
  await fs.mkdir(options.framesDir, { recursive: true });

  const warnings: string[] = [];
  options.signal?.throwIfAborted();
  const browser = options.browser ?? (await launchBrowser(options.gpuBackend));
  let context: import("playwright").BrowserContext | undefined;
  const cancel = () => {
    void context?.close().catch((error) => console.error("Context cleanup failed", error));
  };
  try {
    context = await browser.newContext({
      viewport: {
        width: options.scene.video.width,
        height: options.scene.video.height,
      },
      deviceScaleFactor: 1,
    });
    options.signal?.addEventListener("abort", cancel, { once: true });
    options.signal?.throwIfAborted();
    const page = await context.newPage();

    // Enforce offline-only rendering: block any external network requests
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (
        url.startsWith("http://127.0.0.1:") ||
        url.startsWith("http://localhost:") ||
        url.startsWith("data:") ||
        url.startsWith("blob:")
      ) {
        return route.continue();
      }
      warnings.push(`Blocked external network request during render: ${url}`);
      return route.abort();
    });

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    const hdri = options.scene.assets.find(
      (asset) => asset.id === options.scene.render.hdriAssetId,
    );
    const hdriUrl =
      hdri && new URL("/clipforge-assets/" + hdri.ref.replace(/^\/+/, ""), options.serverUrl).href;
    page.on("console", (msg) => {
      if (msg.type() === "warning" && msg.text().startsWith("ClipForge: ")) {
        warnings.push(msg.text());
      }
      if (msg.type() === "error") {
        if (
          hdriUrl &&
          msg.location().url === hdriUrl &&
          msg.text().startsWith("Failed to load resource")
        ) {
          return;
        }
        pageErrors.push(msg.text());
      }
    });

    await page.goto(`${options.serverUrl}/?mode=render`, { waitUntil: "load" });
    try {
      await page.waitForFunction(() => Boolean(window.__CLIPFORGE__), { timeout: 15_000 });
    } catch (err) {
      const details = pageErrors.length > 0 ? `\nBrowser errors:\n${pageErrors.join("\n")}` : "";
      throw new Error(
        `ClipForge runtime failed to initialize: ${err instanceof Error ? err.message : String(err)}${details}`,
      );
    }

    const loadResult = await page.evaluate(
      async ({ scene, quality }) => {
        return window.__CLIPFORGE__!.loadScene(scene, { quality });
      },
      { scene: options.scene, quality: options.quality },
    );

    if (loadResult.gpuInfo.backend === "swiftshader") {
      warnings.push(
        `Rendering with software fallback (${loadResult.gpuInfo.renderer}). Consider hardware GPU flags.`,
      );
    }

    const totalFrames = loadResult.totalFrames;
    let renderedFrames = 0;
    const skippedResumedFrames = 0;
    let totalFrameMs = 0;

    for (let i = 0; i < totalFrames; i++) {
      if (options.signal?.aborted) {
        throw new Error("Render cancelled by user");
      }

      const frameFile = path.join(options.framesDir, `frame_${String(i).padStart(6, "0")}.png`);
      const frameStart = performance.now();

      await page.evaluate(async (frameIndex) => {
        await window.__CLIPFORGE__!.renderFrame(frameIndex);
      }, i);

      await page.screenshot({
        path: frameFile,
        type: "png",
        animations: "disabled",
      });

      const elapsed = performance.now() - frameStart;
      totalFrameMs += elapsed;
      renderedFrames += 1;
      options.onProgress?.(i, totalFrames, elapsed);
    }

    if (pageErrors.length > 0) {
      throw new Error(`Browser errors during rendering:\n${pageErrors.join("\n")}`);
    }

    await page.evaluate(async () => {
      await window.__CLIPFORGE__?.dispose();
    });

    return {
      totalFrames,
      renderedFrames,
      skippedResumedFrames,
      gpuInfo: loadResult.gpuInfo,
      avgFrameMs: renderedFrames > 0 ? Math.round((totalFrameMs / renderedFrames) * 100) / 100 : 0,
      warnings,
    };
  } finally {
    options.signal?.removeEventListener("abort", cancel);
    if (options.browser) await context?.close();
    else await browser.close();
  }
}
