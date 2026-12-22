import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".hdr": "application/octet-stream",
  ".exr": "application/octet-stream",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
};

export interface LocalServerHandle {
  url: string;
  close: () => Promise<void>;
}

function resolveSafePath(rootDir: string, requestPath: string): string | null {
  const clean = decodeURIComponent(requestPath.split("?")[0] ?? "/");
  const relative = clean.replace(/^\/+/, "");
  const resolved = path.resolve(rootDir, relative);
  const rootResolved = path.resolve(rootDir);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    return null;
  }
  return resolved;
}

export async function startLocalServer(options: {
  webRoot: string;
  assetsRoot: string;
}): Promise<LocalServerHandle> {
  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = req.url ?? "/";
      const pathname = reqUrl.split("?")[0] ?? "/";

      let filePath: string | null = null;
      if (pathname.startsWith("/clipforge-assets/")) {
        filePath = resolveSafePath(options.assetsRoot, pathname.slice("/clipforge-assets/".length));
      } else {
        const target = pathname === "/" ? "/index.html" : pathname;
        filePath = resolveSafePath(options.webRoot, target);
      }

      if (!filePath) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const data = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(data);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      res.writeHead(500);
      res.end("Internal Server Error");
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind local HTTP server");
  }

  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
