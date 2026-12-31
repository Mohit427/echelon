import { expect, test } from "@playwright/test";

// The watcher runs in the browser: nothing outside this app may be needed.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost:3200)/, (route) => route.abort());
});

test("Watch a feed: a file plays in, stories are flagged by themselves, posts that deny it are not", async ({ page }) => {
  await page.goto("/feed");
  await page.getByRole("button", { name: "Try the sample feed" }).click();
  await page.getByRole("button", { name: "Read the rest at once" }).click({ timeout: 60_000 });
  await expect(page.getByText("Read to the end")).toBeVisible({ timeout: 90_000 });
  const queue = page.getByRole("region", { name: "Queue for reviewers" });
  await expect(queue.getByRole("button").filter({ hasText: "Fake" })).not.toHaveCount(0);
  await queue.getByRole("button").filter({ hasText: "Denied by an official account" }).first().click();
  const posts = page.getByRole("list", { name: "Posts in this story" });
  await expect(posts.getByText("Spreads it").first()).toBeVisible();
  await expect(posts.getByText("Not flagged").first()).toBeVisible();
});

test("Watch a feed: a bad address says so and leaves the choices open", async ({ page }) => {
  await page.goto("/feed");
  await page.getByLabel("Web address of a feed").fill("http://localhost:9/none");
  await page.getByRole("button", { name: "Watch it" }).click();
  await expect(page.getByText(/could not be read/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
});
