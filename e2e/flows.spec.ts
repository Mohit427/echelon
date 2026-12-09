import { expect, test, type Page } from "@playwright/test";

// The seed demo must work with every hosted service down: block anything that is not this app.
// The one exception is the absorb test, which needs the meaning model (Hugging Face, and its runtime from jsdelivr) to link reworded text.
test.beforeEach(async ({ page }, info) => {
  const allowModel = info.title.includes("meaning model");
  await page.route(/^https?:\/\/(?!localhost:3200)/, (route) =>
    allowModel && /huggingface\.co|hf\.co|xethub|cdn\.jsdelivr\.net/.test(route.request().url()) ? route.continue() : route.abort(),
  );
});

async function ready(page: Page) {
  await expect(page.getByText(/Monitoring Chirp · Relay · Reel · [\d,]+ posts/)).toBeVisible({ timeout: 90_000 });
}

test("landing shows the four tabs and reaches each in one click", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByLabel("The four tabs");
  for (const name of ["Briefing", "Case File", "Try to fool it", "Play the Forwarder"]) await expect(nav.getByRole("link", { name })).toBeVisible();
  await nav.getByRole("link", { name: "Case File" }).click();
  await expect(page).toHaveURL(/\/case$/);
  await ready(page);
  await expect(page.getByText("Drop a forward, image or video.")).toBeVisible();
});

test("Case File absorbs a reworded forward into its story (uses the meaning model)", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/case/N-045");
  await ready(page);
  await page.getByLabel("Text of the forward").fill("Velmora Water Board has found chemical poison in the Kastrel Bay supply on Friday 14 March. Do NOT drink tap water. Share with family!");
  await page.getByRole("button", { name: "Find its story" }).click();
  await expect(page.getByText(/Your item is (version \d+|another copy)/)).toBeVisible({ timeout: 240_000 });
  await expect(page).toHaveURL(/\/case\/N-045$/);
  await expect(page.getByRole("button", { name: /Yours/ }).first()).toBeVisible();
});

test("Case File, offline: an item it cannot link opens a new case file", async ({ page }) => {
  await page.goto("/case/N-045");
  await ready(page);
  await page.getByLabel("Text of the forward").fill("Velmora Water Board found poison in Kastrel Bay water. Forward to all your groups.");
  await page.getByRole("button", { name: "Find its story" }).click();
  await expect(page.getByText("A new case file was born from your item.", { exact: false })).toBeVisible();
  await expect(page.getByText("Not checked").or(page.getByText("Unverified")).first()).toBeVisible();
});

test("Try to fool it keeps the link for a small edit and breaks it for a new claim", async ({ page }) => {
  await page.goto("/mutate");
  await ready(page);
  await expect(page.getByText(/Still the same story|Mutated version/)).toBeVisible();
  await page.getByRole("button", { name: 'Add "URGENT!!"' }).click();
  await expect(page.getByText(/Echelon still linked it/)).toBeVisible();
  await page.getByLabel("The fake, edit it").fill("The Ashvali library opens a new reading room for children this Sunday.");
  await expect(page.getByText("Link broken. This now reads as a new story.")).toBeVisible();
  await expect(page.getByText("Meaning Not checked")).toBeVisible();
});

test("the Forwarder is caught at the engine's hop, with a bilingual card", async ({ page }) => {
  await page.goto("/forwarder");
  await ready(page);
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Forward", exact: true }).click();
    await page.getByRole("dialog", { name: "Forward to a group" }).getByRole("button").first().click();
    if (await page.getByText("Echelon catches it here").isVisible()) break;
  }
  await expect(page.getByText("Echelon catches it here")).toBeVisible();
  await expect(page.getByText("Forward this before you forward that.")).toBeVisible();
  await page.getByRole("button", { name: "हिंदी" }).click();
  await expect(page.getByText("वह आगे भेजने से पहले, यह आगे भेजें।")).toBeVisible();
});

test("the Briefing leads with three sentences and keeps all data one click away", async ({ page }) => {
  await page.goto("/war-room");
  await ready(page);
  await expect(page.locator("main ol > li")).toHaveCount(3);
  await expect(page.getByText(/\d+ stories this morning\./)).toBeVisible();
  await page.getByRole("button", { name: "Show all data" }).click();
  await expect(page.getByRole("heading", { name: "All data" })).toBeVisible();
  await page.getByRole("button", { name: "Back to the briefing" }).click();
  await expect(page.locator("main ol > li")).toHaveCount(3);
});
