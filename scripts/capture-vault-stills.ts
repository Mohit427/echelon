/*
 * Captures the landing page's still images from the real 3D scene, wide and tall.
 * They stand in for the scene under reduced motion, without WebGL, and on machines
 * that cannot keep up. Run it again after changing the scene.
 *
 *   npm run build && npx next start -p 3200      (in another terminal)
 *   npm run capture:vault [-- http://localhost:3200]
 */
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { STILLS, stillSrc } from "../components/vault/stillFrames";

const base = process.argv[2] ?? "http://localhost:3200";
const SHAPES = [
  { shape: "land" as const, width: 1440, height: 810 },
  { shape: "port" as const, width: 480, height: 1040 },
];

async function main() {
  mkdirSync("public/vault", { recursive: true });
  // The system Chrome, as the e2e tests use (playwright.config.ts), with the GPU on.
  const browser = await chromium.launch({ channel: "chrome", args: ["--ignore-gpu-blocklist"] });
  let total = 0;
  const capture = async (s: (typeof SHAPES)[number]) => {
    const page = await browser.newPage({ viewport: { width: s.width, height: s.height } });
    for (const at of STILLS) {
      await page.goto(`${base}/?still=${at}`);
      await page.waitForSelector("[data-ready] > .vault-stage", { timeout: 30_000 });
      // The scene's fade-in, and lettering that waits for its fonts.
      await page.waitForTimeout(1800);
      const file = join("public", stillSrc(at, s.shape));
      await page.screenshot({ path: file, type: "jpeg", quality: 76 });
      total += statSync(file).size;
    }
    await page.close();
  };
  await Promise.all(SHAPES.map(capture));
  await browser.close();
  console.log(`${STILLS.length * SHAPES.length} stills, ${(total / 1024 / 1024).toFixed(1)} MB`);
}
main();
