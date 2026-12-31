import { expect, test, type Page } from "@playwright/test";

// What a first-time visitor ran into: every check here enters the way they did, and works with outside services down.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost:3200)/, (route) => route.abort());
  await page.route("**/api/factcheck", (route) => route.fulfill({ json: { available: false, matches: [], queries: [], note: "Live fact-check search is not set up on this server." } }));
});

const NO_WEB = { kind: "text", status: "not_checked", note: "The wider web search was not available just now, so news sites were not checked.", lang: null, claims: [], summary: null, cues: [], sources: [], factChecks: [], provider: null, factCheckSearched: true, sentTo: [] };
const noWeb = (page: Page) => page.route("**/api/inspect/text", (route) => route.fulfill({ json: NO_WEB }));
const ready = (page: Page) => expect(page.getByText(/[\d,]+ posts · \d+ stories/).first()).toBeVisible({ timeout: 90_000 });
const paint = (page: Page) =>
  page.evaluate(() => {
    const at = document.elementFromPoint(innerWidth / 2, innerHeight - 4)!;
    const seen = [document.body, document.documentElement].map((e) => [getComputedStyle(e).backgroundImage, getComputedStyle(e).backgroundColor]);
    return { seen, vault: !!at.closest(".vault") };
  });
const check = async (page: Page, text: string) => {
  await page.getByLabel("Text of the forward").fill(text);
  await page.getByRole("button", { name: "Check it" }).click();
};

/** A chat screenshot with these words in it, drawn in the browser. */
async function screenshotOf(page: Page, lines: string[]) {
  const url = await page.evaluate((ls) => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 220 + ls.length * 52;
    const g = c.getContext("2d")!;
    g.fillStyle = "#e5ddd5";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#fff";
    g.fillRect(40, 60, 820, 80 + ls.length * 52);
    g.fillStyle = "#111";
    g.font = "34px Arial";
    ls.forEach((l, i) => g.fillText(l, 70, 120 + i * 52));
    return c.toDataURL("image/png");
  }, lines);
  return { name: "forward.png", mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") };
}

test("the landing page's background stays on the landing page, both ways", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".vault")).toBeVisible();
  await page.locator(".vault header").getByRole("link", { name: "Start watching" }).click();
  await ready(page);
  for (const tab of ["Case File", "Try to fool it", "Briefing"]) {
    await page.getByRole("navigation", { name: "Echelon" }).getByRole("link", { name: tab }).click();
    await expect(page.locator(".vault")).toBeHidden();
    const p = await paint(page);
    expect(p.vault).toBe(false);
    expect(p.seen[0]).toEqual(["none", "rgb(6, 3, 4)"]);
  }
  await page.getByRole("link", { name: "ECHELON", exact: true }).click();
  await expect(page.locator(".vault")).toBeVisible();
  expect(await page.locator(".vault").evaluate((e) => getComputedStyle(e, "::before").backgroundImage)).toContain("linear-gradient");
  await page.goBack();
  await expect(page.locator(".vault")).toBeHidden();
  expect((await paint(page)).seen[0]).toEqual(["none", "rgb(6, 3, 4)"]);
});

test("pasting the demo's own fake gives its verdict and a link to its case file", async ({ page }) => {
  await noWeb(page);
  await page.goto("/case");
  await ready(page);
  await check(page, "Kastrel Bay tap water is poisoned, Velmora Water Board says do not drink it");
  const verdict = page.getByRole("heading", { name: "This is fake" });
  await expect(verdict).toBeVisible();
  await expect(page.getByRole("button", { name: "Check something else" })).toBeVisible();
  await expect(verdict).toBeInViewport();
  await page.getByRole("link", { name: "Open its case file" }).click();
  await expect(page).toHaveURL(/\/case\/N-045$/);
});

test("a denial does not get the fake's verdict, and an unknown claim is called unproven in plain words", async ({ page }) => {
  await noWeb(page);
  await page.goto("/case");
  await ready(page);
  await check(page, "No chemical poison was found in the Kastrel Bay supply, Velmora Water Board says. Tap water is safe to drink.");
  await expect(page.getByRole("button", { name: "Check something else" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This is fake" })).toHaveCount(0);
  await page.getByRole("button", { name: "Check something else" }).click();
  await check(page, "RBI has banned Rs 500 notes from Monday, exchange them now");
  await expect(page.getByRole("heading", { name: /^Unproven/ })).toBeVisible();
  await expect(page.getByText(/17 stories it is watching and published fact-checks/)).toBeVisible();
  await expect(page.getByText(/quota|gemini|API key/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Check something else" }).click();
  await check(page, "Don't use the taps in Kastrel Bay, they put toxic chemicals in the water and officials are hiding it");
  await expect(page.getByRole("region", { name: "Stories about the same place" })).toContainText("Velmora Water Board");
});

test("genuine stories show a small chance of misleading, and edited ones headline the edited version", async ({ page }) => {
  await page.goto("/case/N-024");
  await ready(page);
  const chance = await page.getByText(/chance it misleads/).innerText();
  expect(chance.startsWith("under 1%") || Number.parseInt(chance) < 50).toBe(true);
  await page.goto("/case/N-066");
  await ready(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Boats capsized");
  await expect(page.getByText(/It began as:/)).toContainText("All 40 fishing boats");
});

test("a screenshot is judged by its words, which can be corrected", async ({ page }) => {
  await noWeb(page);
  await page.goto("/case");
  await ready(page);
  await page.locator('input[type="file"]').first().setInputFiles(await screenshotOf(page, ["URGENT: Velmora Water Board has", "found chemical poison in the Kastrel", "Bay supply. Do NOT drink tap water", "today. Share with family!"]));
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByRole("heading", { name: "This is fake" })).toBeVisible({ timeout: 80_000 });
  const words = page.getByLabel("The words in the image");
  await expect(words).toHaveValue(/Kastrel/);
  await words.fill("The library opens on Sunday with a new reading room for children");
  await page.getByRole("button", { name: "Check these words" }).click();
  await expect(page.getByRole("heading", { name: /^Unproven/ })).toBeVisible();
});

test("a screenshot whose words cannot be read says so instead of reassuring", async ({ page }) => {
  await page.route("**/ocr/**", (route) => route.abort());
  await page.route("**/api/inspect/image", (route) =>
    route.fulfill({ json: { kind: "image", aiGenerated: { status: "ok", score: 0.02, note: null }, deepfake: { status: "ok", score: 0.02, note: null }, generators: [], provider: "sightengine" } }),
  );
  await page.goto("/case");
  await ready(page);
  await page.locator('input[type="file"]').first().setInputFiles(await screenshotOf(page, ["Do not drink the water"]));
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByRole("heading", { name: "The words in this image were not checked" })).toBeVisible({ timeout: 80_000 });
  await expect(page.getByLabel("What does the image say?")).toBeVisible();
});

test("Try to fool it sees the shared place and admits the meaning was not compared", async ({ page }) => {
  await page.goto("/mutate?story=N-045");
  await ready(page);
  await page.getByLabel("The fake, edit it").fill("Don't use the taps in Kastrel Bay, they put toxic chemicals in the water and officials are hiding it");
  await expect(page.getByText(/Can't tell yet/)).toBeVisible();
  await expect(page.getByText(/It names Kastrel Bay, like the original/)).toBeVisible();
  await expect(page.getByText(/no longer names the same places/)).toHaveCount(0);
});

test("a sample file runs with one click", async ({ page }) => {
  await page.goto("/case");
  await ready(page);
  await page.getByRole("button", { name: "a coordinated campaign" }).click();
  await expect(page.getByRole("status").filter({ hasText: "coordinated-campaign.csv" })).toContainText("Coordinated campaign");
});

test("the Results link stops where the answer can be read", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-ready] > .vault-stage")).toBeVisible();
  await page.locator(".vault header").getByRole("link", { name: "Results" }).click();
  const answer = page.locator("#results .v-ans");
  await expect(answer).toBeInViewport();
  await expect(answer).toHaveCSS("opacity", "1");
});

test("on a phone the case file keeps its tree and its text box, and every tab is whole", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("/case/N-045");
  await ready(page);
  for (const link of await page.getByRole("navigation", { name: "Echelon" }).getByRole("link").all()) {
    const box = (await link.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(await link.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
  const node = page.getByRole("button", { name: /^First post on/ });
  await node.scrollIntoViewIfNeeded();
  await expect(node).toBeInViewport();
  const input = page.getByLabel("Text of the forward");
  await input.scrollIntoViewIfNeeded();
  expect((await input.boundingBox())!.width).toBeGreaterThan(280);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await context.close();
});

test("the How Echelon checked this panel scrolls with the wheel, wherever the pointer is", async ({ page }) => {
  await page.goto("/case");
  await ready(page);
  await page.locator('main a[href^="/case/"]').first().click();
  await page.getByRole("button", { name: "How Echelon checked this" }).click();
  const panel = page.getByRole("dialog", { name: "How Echelon checked this" });
  await expect(panel.getByRole("list").first().getByText("Claim Check")).toBeVisible();
  const body = panel.getByTestId("how-body");
  await expect.poll(() => body.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(300);
  for (const over of [panel.getByRole("list").first().getByText("Claim Check"), panel.getByRole("heading", { name: "Agents", exact: true })]) {
    await body.evaluate((e) => e.scrollTo(0, 0));
    await over.hover();
    await page.mouse.wheel(0, 300);
    await expect.poll(() => body.evaluate((e) => e.scrollTop), { timeout: 5_000 }).toBeGreaterThan(100);
  }
});
