import { defineConfig } from "@playwright/test";

/**
 * End-to-end checks of the four feature flows against a production build.
 * Uses the Chrome already installed on the machine (no browser download).
 * Run: npm run build && npm run e2e  (starts `next start` on port 3200 if nothing is there).
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 45_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3200",
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "npx next start -p 3200",
    url: "http://localhost:3200",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
