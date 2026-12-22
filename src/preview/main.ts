import { mountRuntimeBridge } from "@engine/runtimeBridge.js";

const canvas = document.getElementById("clipforge-canvas");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("Missing #clipforge-canvas element");
}

mountRuntimeBridge(canvas);
