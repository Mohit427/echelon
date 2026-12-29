import { expect, test, type Page } from "@playwright/test";

// The landing page (the Vault): all meaning lives in the HTML; the 3D scene only shows it.
test.beforeEach(async ({ page }) => {
  // Nothing may come from another site: the scene, its fonts and three.js are all bundled.
  await page.route(/^https?:\/\/(?!localhost:3200)/, (route) => route.abort());
});

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("landing: one h1, a skip link, and a scene that screen readers skip", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Echelon tracks stories");
  await expect(page.locator(".vault-scene")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".vault-stage, .vault-stills").first()).toBeAttached();
  await expect(page.locator(".vault-stage, .vault-stills").first()).toHaveCSS("pointer-events", "none");
  // The skip link is the first stop for the keyboard.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /skip/i })).toBeFocused();
});

test("landing: the scene runs with no outside requests and no errors, and an answer appears as its lock is solved", async ({ page }) => {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("request", (r) => /^https?:\/\/(?!localhost:3200)/.test(r.url()) && outside.push(r.url()));
  await page.goto("/");
  await expect(page.locator("[data-ready] > .vault-stage")).toBeVisible();
  const block = page.locator('[data-s="12"]');
  const answer = block.locator(".v-ans");
  await expect(answer).toHaveCSS("opacity", "0");
  await block.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().bottom + scrollY - innerHeight * 1.1));
  await expect(answer).toHaveCSS("opacity", "1");
  await expect(answer).toBeInViewport();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test("landing: every button leads to a real page, and the scene comes back after leaving", async ({ page, request }) => {
  await page.goto("/");
  const hrefs = await page.locator(".vault a[href^='/']").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
  expect(hrefs.sort()).toEqual(["/attack", "/case", "/city", "/mutate", "/war-room"]);
  for (const href of hrefs) expect((await request.get(href)).status()).toBe(200);
  await page.getByRole("link", { name: "Open the Case File" }).click();
  await expect(page).toHaveURL(/\/case$/);
  await expect(page.locator(".vault-stage")).toHaveCount(0);
  await page.goBack();
  await expect(page.locator("[data-ready] > .vault-stage")).toHaveCount(1);
});

test("landing: five dots lead to the main parts, and mark where you are", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-ready] > .vault-stage")).toBeVisible();
  const dots = page.getByRole("navigation", { name: "Parts of this page" }).getByRole("link");
  await expect(dots).toHaveCount(5);
  await expect(dots.first()).toHaveAttribute("aria-current", "step");
  for (const [name, text] of [
    ["The city", "The lights never went out."],
    ["The verdict", "There was no blackout."],
    ["Inside the vault", "Where did it start?"],
  ]) {
    await dots.and(page.getByRole("link", { name })).click();
    await expect(page.getByRole("heading", { name: text })).toBeInViewport();
    await expect(dots.and(page.getByRole("link", { name }))).toHaveAttribute("aria-current", "step");
  }
});

test("landing with reduced motion shows still images, not the live scene", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".vault-stills img").first()).toBeVisible();
  await expect(page.locator(".vault-stage")).toHaveCount(0);
  await expect(page.locator(".v-ans").first()).toHaveCSS("opacity", "1");
  await context.close();
});

test("landing without WebGL shows still images", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await expect(page.locator(".vault-stills img").first()).toBeVisible();
  await expect(page.locator(".vault-stage")).toHaveCount(0);
});

test("landing on a phone keeps every button and does not spill sideways", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".vault-stage, .vault-stills").first()).toBeAttached();
  await expect(page.getByRole("link", { name: "Open the Case File" })).toBeAttached();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await context.close();
});

test("landing reads without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("There was no blackout.")).toBeVisible();
  await expect(page.locator(".v-ans").first()).toHaveCSS("opacity", "1");
  await context.close();
});
