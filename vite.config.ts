import { defineConfig } from "vite";
import path from "node:path";

export default defineConfig({
  root: path.resolve(import.meta.dirname, "src/preview"),
  publicDir: false,
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "src/shared"),
      "@engine": path.resolve(import.meta.dirname, "src/engine"),
      "@components": path.resolve(import.meta.dirname, "src/components"),
      "@templates": path.resolve(import.meta.dirname, "src/templates"),
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/web"),
    emptyOutDir: true,
    sourcemap: true,
    target: "es2022",
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: false,
  },
});
