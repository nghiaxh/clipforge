import { SceneEngine } from "./SceneEngine.js";
import type { ClipForgeBrowserAPI } from "@shared/types/core.js";

export function mountRuntimeBridge(
  canvas: HTMLCanvasElement,
  overlayRoot?: HTMLElement | null,
): SceneEngine {
  const engine = new SceneEngine(canvas, overlayRoot);

  const api: ClipForgeBrowserAPI = {
    loadScene: (scene, options) => engine.loadScene(scene, options),
    renderFrame: async (frameIndex) => {
      const stats = await engine.renderFrame(frameIndex);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return stats;
    },
    dispose: async () => {
      engine.dispose();
    },
  };

  window.__CLIPFORGE__ = api;
  return engine;
}
