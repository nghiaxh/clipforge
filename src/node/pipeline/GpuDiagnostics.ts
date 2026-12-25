import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegStatic from "ffmpeg-static";
import { chromium } from "playwright";
import type { GpuInfo } from "../../shared/types/core.js";

const execFileAsync = promisify(execFile);

export type GpuBackendOption = "auto" | "d3d11" | "vulkan" | "egl" | "swiftshader";

export interface FfmpegCheckResult {
  available: boolean;
  executable: string;
  version: string | null;
  hasLibx264: boolean;
  hasAac: boolean;
  error?: string;
}

export function getFfmpegExecutable(): string {
  const bundled = typeof ffmpegStatic === "string" ? ffmpegStatic : undefined;
  return process.env.CLIPFORGE_FFMPEG_PATH || bundled || "ffmpeg";
}

export function getChromiumLaunchArgs(backend: GpuBackendOption = "auto"): string[] {
  const base = ["--headless=new", "--disable-dev-shm-usage"];

  if (backend === "swiftshader") {
    return [...base, "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  }

  if (backend === "d3d11" || (backend === "auto" && process.platform === "win32")) {
    return [...base, "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=d3d11"];
  }

  if (backend === "egl") {
    return [
      ...base,
      "--no-sandbox",
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      "--use-angle=gl-egl",
    ];
  }

  return [
    ...base,
    "--no-sandbox",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=vulkan",
    "--enable-features=Vulkan",
    "--disable-vulkan-surface",
  ];
}

export async function checkFfmpeg(): Promise<FfmpegCheckResult> {
  const executable = getFfmpegExecutable();
  try {
    const { stdout: verOut } = await execFileAsync(executable, ["-version"]);
    const firstLine = verOut.split(/\r?\n/)[0]?.trim() ?? null;
    const { stdout: encodersOut } = await execFileAsync(executable, ["-hide_banner", "-encoders"]);
    return {
      available: true,
      executable,
      version: firstLine,
      hasLibx264: encodersOut.includes("libx264"),
      hasAac: /\baac\b/.test(encodersOut),
    };
  } catch (err) {
    return {
      available: false,
      executable,
      version: null,
      hasLibx264: false,
      hasAac: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function probeChromiumWebGL(
  backend: GpuBackendOption = "auto",
): Promise<{ ok: boolean; gpuInfo: GpuInfo; error?: string }> {
  const browser = await chromium.launch({
    headless: true,
    args: getChromiumLaunchArgs(backend),
  });

  try {
    const page = await browser.newPage();
    const result = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      if (!gl) {
        return { ok: false, vendor: "", renderer: "" };
      }
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const vendor = ext
        ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL))
        : String(gl.getParameter(gl.VENDOR));
      const renderer = ext
        ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
      return { ok: true, vendor, renderer };
    });

    const lower = result.renderer.toLowerCase();
    const detectedBackend: GpuInfo["backend"] =
      lower.includes("swiftshader") || lower.includes("llvmpipe") || lower.includes("software")
        ? "swiftshader"
        : result.ok
          ? "hardware-gpu"
          : "unknown";

    return {
      ok: result.ok,
      gpuInfo: {
        vendor: result.vendor || "unknown",
        renderer: result.renderer || "unknown",
        backend: detectedBackend,
      },
      error: result.ok ? undefined : "WebGL2 context creation failed",
    };
  } finally {
    await browser.close();
  }
}
