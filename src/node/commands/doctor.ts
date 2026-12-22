import {
  checkFfmpeg,
  probeChromiumWebGL,
  type GpuBackendOption,
} from "../pipeline/GpuDiagnostics.js";

export async function runDoctor(options: { gpuBackend?: GpuBackendOption } = {}): Promise<number> {
  console.log("ClipForge Environment Diagnostics\n");
  console.log(`Node.js: ${process.version} (${process.platform}/${process.arch})`);

  const ffmpeg = await checkFfmpeg();
  if (ffmpeg.available) {
    console.log(`FFmpeg:  OK (${ffmpeg.version})`);
    console.log(`  libx264: ${ffmpeg.hasLibx264 ? "yes" : "NO"}`);
    console.log(`  aac:     ${ffmpeg.hasAac ? "yes" : "NO"}`);
  } else {
    console.log(`FFmpeg:  MISSING (${ffmpeg.error ?? "not found"})`);
  }

  let webglOk = false;
  try {
    const probe = await probeChromiumWebGL(options.gpuBackend ?? "auto");
    webglOk = probe.ok;
    console.log(`Chromium WebGL2: ${probe.ok ? "OK" : "FAILED"}`);
    console.log(`  Vendor:   ${probe.gpuInfo.vendor}`);
    console.log(`  Renderer: ${probe.gpuInfo.renderer}`);
    console.log(`  Backend:  ${probe.gpuInfo.backend}`);
    if (probe.gpuInfo.backend === "swiftshader") {
      console.log("  Note: Running on CPU software fallback (SwiftShader).");
    }
    if (
      process.platform === "win32" &&
      probe.gpuInfo.renderer.toLowerCase().includes("intel")
    ) {
      console.log(
        "  Tip: Dual-GPU laptop detected using Intel iGPU. Set Chromium to High Performance in Windows Graphics Settings to use discrete GPU.",
      );
    }
  } catch (err) {
    console.log(
      `Chromium WebGL2: FAILED (${err instanceof Error ? err.message : String(err)})`,
    );
  }

  const allOk = ffmpeg.available && ffmpeg.hasLibx264 && ffmpeg.hasAac && webglOk;
  console.log(`\nStatus: ${allOk ? "READY" : "ISSUES DETECTED"}`);
  return allOk ? 0 : 1;
}
