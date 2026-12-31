import { defineConfig } from "@playwright/test";

/**
 * End-to-end checks of the four feature flows against a production build.
 * Uses the Chrome already installed on the machine (no browser download).
 * Run: npm run build && npm run e2e  (starts `next start` on port 3200 if nothing is there).
 */
/** Another project may already hold 3200: set E2E_PORT to use a different one. */
const PORT = process.env.E2E_PORT ?? "3200";

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 45_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
