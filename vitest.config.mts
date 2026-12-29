import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // "server-only" exists to break browser bundles. Tests run on the server side.
  resolve: { alias: { "@": at("./src"), "server-only": at("./tests/support/empty.ts") } },
  test: { hookTimeout: 60_000, testTimeout: 30_000 },
});
