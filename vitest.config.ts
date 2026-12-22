import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "src/shared"),
      "@engine": path.resolve(import.meta.dirname, "src/engine"),
      "@components": path.resolve(import.meta.dirname, "src/components"),
      "@templates": path.resolve(import.meta.dirname, "src/templates"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 60_000,
  },
});
