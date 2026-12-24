#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runDoctor } from "./commands/doctor.js";
import { runValidate } from "./commands/validate.js";
import { runRender } from "./commands/render.js";
import { runTemplates } from "./commands/templates.js";
import { runPreview } from "./commands/preview.js";
import { runBatch } from "./commands/batch.js";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { QualityPresetSchema } from "../shared/schema/scene.schema.js";

const gpu = z.enum(["auto", "d3d11", "vulkan", "egl", "swiftshader"]);
function choice<T extends string>(name: string, schema: z.ZodEnum<Record<T, T>>, value: string): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error("Invalid --" + name + ". Expected " + schema.options.join("|"));
  return result.data;
}

function printHelp(): void {
  console.log(`ClipForge CLI

Usage:
  clipforge --version | -v | --help | -h
  clipforge doctor [--gpu auto|d3d11|vulkan|egl|swiftshader]
  clipforge templates [export <template-id> [output.json]]
  clipforge validate <scene.json>
  clipforge preview
  clipforge render <scene.json> [-o output] [--format mp4|sequence]
    [--width N] [--height N] [--fps N] [--duration seconds] [--seed N]
  clipforge batch <scenes-dir> [-o out-dir]
  Both commands accept:
    -o, --output path    -q, --quality preview|standard|high|cinematic
    --gpu auto|d3d11|vulkan|egl|swiftshader
    --caption-mode burn-in|soft|none    --keep-frames
`);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (command === "--version" || command === "-v") {
    console.log(
      JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version,
    );
    return;
  }
  if (rest.includes("--help") || rest.includes("-h")) return printHelp();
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
    process.exit(await runDoctor({ gpuBackend: choice("gpu", gpu, values.gpu) }));
  }

  if (command === "templates") {
    if (rest.length && (rest[0] !== "export" || rest.length > 3))
      throw new Error("Invalid templates arguments");
    process.exit(await runTemplates(rest));
  }

  if (command === "validate") {
    const sceneFile = rest[0];
    if (!sceneFile || rest.length !== 1 || sceneFile.startsWith("-")) {
      console.error("Usage: clipforge validate <scene.json>");
      process.exit(1);
    }
    process.exit(await runValidate(sceneFile));
  }

  if (command === "preview") {
    if (rest.length) throw new Error("Preview accepts no arguments");
    process.exit(await runPreview());
  }

  if (command === "render" || command === "batch") {
    const string = { type: "string" } as const;
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        output: { type: "string", short: "o" },
        quality: { type: "string", short: "q" },
        gpu: string,
        "keep-frames": { type: "boolean" },
        "caption-mode": string,
        format: string,
        width: string,
        height: string,
        fps: string,
        duration: string,
        seed: string,
      },
    });
    const [input] = positionals;
    if (!input || positionals.length !== 1) throw new Error(command + " needs one input path");
    const common = {
      quality:
        values.quality === undefined
          ? undefined
          : choice("quality", QualityPresetSchema, values.quality),
      gpuBackend: choice("gpu", gpu, values.gpu ?? "auto"),
      keepFrames: values["keep-frames"],
      captionMode: choice(
        "caption-mode",
        z.enum(["burn-in", "soft", "none"]),
        values["caption-mode"] ?? "burn-in",
      ),
    };
    if (command === "batch") {
      for (const key of ["format", "width", "height", "fps", "duration", "seed"] as const) {
        if (values[key] !== undefined) throw new Error("--" + key + " requires render");
      }
      process.exit(await runBatch({ ...common, scenesDir: input, outDir: values.output }));
    }
    const { width, height, fps, duration, seed } = values;
    process.exit(
      await runRender({
        ...common,
        sceneFile: input,
        outputPath: values.output,
        format: choice("format", z.enum(["mp4", "sequence"]), values.format ?? "mp4"),
        overrides: { width, height, fps, duration, seed },
      }),
    );
  }

  console.error(`Unknown command: ${command}\n`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
