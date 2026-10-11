import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Unit tests: `npm test` (all) or `npx vitest run src/lib/srs`.
 * DB-backed tests run against an in-memory PGlite database (see src/test/db.ts).
 * Playwright specs live in e2e/ and are excluded here.
 */
export default defineConfig({
  resolve: {
    alias: {
      "server-only": path.resolve(import.meta.dirname, "src/test/server-only-stub.ts"),
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    exclude: ["node_modules/**", "e2e/**", ".next/**"],
    // PGlite boots a WASM Postgres per test file; give it room on slow machines.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
