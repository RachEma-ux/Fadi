import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Bancs de l'API qui ont besoin des doubles de vitest (base simulée de Studio) : hors de `npm test`, lancés à la main
 * depuis apps/api (`npx vitest run --config ../../scripts/bench/vitest-banc-api.config.mts`).
 */
export default defineConfig({
  test: {
    root: fileURLToPath(new URL("../../apps/api", import.meta.url)),
    dir: fileURLToPath(new URL(".", import.meta.url)),
    include: ["**/*.banc.ts"],
    setupFiles: [fileURLToPath(new URL("../../apps/api/vitest.setup.ts", import.meta.url))],
    fileParallelism: false,
    testTimeout: 3_600_000,
  },
});
