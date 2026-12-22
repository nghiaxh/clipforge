#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runDoctor } from "./commands/doctor.js";
import { runValidate } from "./commands/validate.js";
import { runRender } from "./commands/render.js";
import { runTemplates } from "./commands/templates.js";
import { runPreview } from "./commands/preview.js";
import { runBatch } from "./commands/batch.js";
import type { GpuBackendOption } from "./pipeline/GpuDiagnostics.js";

function printHelp(): void {
  console.log(`ClipForge CLI

Usage:
  clipforge doctor [--gpu auto|d3d11|vulkan|egl|swiftshader]
  clipforge templates [export <template-id> [output.json]]
  clipforge validate <scene.json>
  clipforge preview
  clipforge render <scene.json> [-o output.mp4] [--quality preview|standard|high|cinematic] [--gpu auto|d3d11|vulkan|egl|swiftshader] [--keep-frames]
  clipforge batch <scenes-dir> [-o out-dir] [--quality preview|standard|high|cinematic] [--gpu auto|d3d11|vulkan|egl|swiftshader]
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
      options: { gpu: { type: "string", default: "auto" } },
      allowPositionals: false,
    });
    process.exit(await runDoctor({ gpuBackend: values.gpu as GpuBackendOption }));
  }

  if (command === "templates") {
    process.exit(await runTemplates(rest));
  }

  if (command === "validate") {
    const sceneFile = rest[0];
    if (!sceneFile) {
      console.error("Usage: clipforge validate <scene.json>");
      process.exit(1);
    }
    process.exit(await runValidate(sceneFile));
  }

  if (command === "preview") {
    process.exit(await runPreview());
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
    process.exit(
      await runRender({
        sceneFile,
        outputPath: values.output,
        quality: values.quality,
        gpuBackend: values.gpu as GpuBackendOption,
        keepFrames: values["keep-frames"],
      }),
    );
  }

  if (command === "batch") {
    const { values, positionals } = parseArgs({
      args: rest,
      options: {
        output: { type: "string", short: "o" },
        quality: { type: "string", short: "q" },
        gpu: { type: "string", default: "auto" },
      },
      allowPositionals: true,
    });
    const scenesDir = positionals[0];
    if (!scenesDir) {
      console.error("Usage: clipforge batch <scenes-dir> [-o out-dir]");
      process.exit(1);
    }
    process.exit(
      await runBatch({
        scenesDir,
        outDir: values.output,
        quality: values.quality,
        gpuBackend: values.gpu as GpuBackendOption,
      }),
    );
  }

  console.error(`Unknown command: ${command}\n`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
