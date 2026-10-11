import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright end-to-end tests (`npm run test:e2e`). See e2e/README.md.
 *
 * Needs a configured .env.local (Supabase + DATABASE_URL) because the app talks to Supabase
 * at request time. Not run in CI. Set PLAYWRIGHT_BASE_URL to test an already-running
 * deployment; otherwise `npm run dev` is started (or reused if already running).
 */
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const useLocalServer = !process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: useLocalServer
    ? {
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: true,
        // First compile of a dev server can be slow.
        timeout: 120_000,
      }
    : undefined,
});
