import { expect, test, type Page } from "@playwright/test";

/** Attack the city runs the real engine offline: nothing it needs is on another server. */
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost:3200)/, (route) => route.abort());
  await page.goto("/attack");
  await page.locator("[data-ready]").waitFor({ state: "attached" });
});

async function attack(page: Page, who: string, pic: string) {
  await page.getByLabel("Write a lie").fill("A tiger escaped from the zoo near Ashvali. Lock your doors!");
  await page.locator(`[name=who][value=${who}]`).check({ force: true });
  await page.locator(`[name=pic][value=${pic}]`).check({ force: true });
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator("[data-el=end]")).not.toHaveAttribute("inert");
  return page.locator("[data-el=end]");
}

test("Attack the city: an old photo is caught, with the engine's own verdict", async ({ page }) => {
  const end = await attack(page, "one", "old");
  await expect(end).toContainText(/Caught in \d+ minutes/);
  await expect(end).toContainText("Missing context");
});

test("Attack the city: a hacked official account fools it, and the page says so", async ({ page }) => {
  const end = await attack(page, "official", "none");
  await expect(end).toContainText("You fooled Echelon.");
  await page.getByRole("button", { name: "Attack again" }).click();
  await expect(page.getByRole("button", { name: "Launch" })).toBeEnabled();
});
