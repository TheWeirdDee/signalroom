import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
export default defineConfig({ resolve: { alias: { "@": path.dirname(fileURLToPath(import.meta.url)) } }, test: { fileParallelism: false, environment: "jsdom", setupFiles: ["./tests/setup.ts"], clearMocks: true } });
