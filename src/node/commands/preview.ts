import { spawn } from "node:child_process";

export async function runPreview(): Promise<number> {
  console.log("Starting ClipForge Preview UI (Vite dev server)...");
  const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["vite"], {
    stdio: "inherit",
  });

  return new Promise<number>((resolve) => {
    child.once("close", (code) => resolve(code ?? 0));
  });
}
