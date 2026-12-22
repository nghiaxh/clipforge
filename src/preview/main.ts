import { mountRuntimeBridge } from "@engine/runtimeBridge.js";
import { mountPreviewUI } from "./PreviewApp.js";

const canvas = document.getElementById("clipforge-canvas");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("Missing #clipforge-canvas element");
}

const overlayRoot = document.getElementById("clipforge-overlays");
const engine = mountRuntimeBridge(canvas, overlayRoot);

const params = new URLSearchParams(window.location.search);
if (params.get("mode") !== "render") {
  const uiRoot = document.getElementById("clipforge-ui");
  if (uiRoot) {
    mountPreviewUI(uiRoot, engine);
  }
}
