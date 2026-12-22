#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runDoctor } from "./commands/doctor.js";
import { runValidate } from "./commands/validate.js";
import { runRender } from "./commands/render.js";
import type { GpuBackendOption } from "./pipeline/GpuDiagnostics.js";

function printHelp(): void {
  console.log(`ClipForge CLI

Usage:
  clipforge doctor [--gpu auto|d3d11|vulkan|egl|swiftshader]
  clipforge validate <scene.json>
  clipforge render <scene.json> [-o output.mp4] [--quality preview|standard|high|cinematic] [--gpu auto|d3d11|vulkan|egl|swiftshader] [--keep-frames]
  clipforge templates   (coming in Milestone 4)
  clipforge preview     (coming in Milestone 2)
  clipforge batch       (coming in Milestone 3)
`);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === "-h" || command === "--help") {
    printHelp();
    process.exit(0);
  }

  if (command === "doctor") {
    const { values } = parseArgs({
      args: rest,
      options: {
        gpu: { type: "string", default: "auto" },
      },
      allowPositionals: false,
    });
    const code = await runDoctor({ gpuBackend: values.gpu as GpuBackendOption });
    process.exit(code);
  }

  if (command === "validate") {
    const sceneFile = rest[0];
    if (!sceneFile) {
      console.error("Usage: clipforge validate <scene.json>");
      process.exit(1);
    }
    const code = await runValidate(sceneFile);
    process.exit(code);
  }

  if (command === "render") {
    const { values, positionals } = parseArgs({
      args: rest,
      options: {
        output: { type: "string", short: "o" },
        quality: { type: "string", short: "q" },
        gpu: { type: "string", default: "auto" },
        "keep-frames": { type: "boolean", default: false },
      },
      allowPositionals: true,
    });
    const sceneFile = positionals[0];
    if (!sceneFile) {
      console.error("Usage: clipforge render <scene.json> [-o output.mp4]");
      process.exit(1);
    }
    const code = await runRender({
      sceneFile,
      outputPath: values.output,
      quality: values.quality,
      gpuBackend: values.gpu as GpuBackendOption,
      keepFrames: values["keep-frames"],
    });
    process.exit(code);
  }

  console.error(`Unknown command: ${command}\n`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
