import { expect, test } from "@playwright/test";

// The watcher runs in the browser: nothing outside this app may be needed.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost:\d)/, (route) => route.abort());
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

test("Watch a feed: pictures picked in a folder are read, and the untouched ones are not blamed", async ({ page }) => {
  // Reading words takes 5 to 10 s a picture on a busy laptop.
  test.setTimeout(300_000);
  const outside: string[] = [];
  page.on("request", (r) => /^https?:/.test(r.url()) && !r.url().startsWith("http://localhost:") && outside.push(r.url()));
  await page.goto("/feed");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose a folder" }).click();
  await (await chooser).setFiles("public/samples/picture-feed");
  await page.getByRole("button", { name: "Read the rest at once" }).click({ timeout: 60_000 });
  await expect(page.getByText("Read to the end")).toBeVisible({ timeout: 200_000 });
  await expect(page.getByText(/7 pictures opened · 1 video, one frame/)).toBeVisible();
  const queue = page.getByRole("region", { name: "Queue for reviewers" });
  // A phishing message that is only in the picture.
  await queue.getByRole("button").filter({ hasText: "Check this" }).click();
  await expect(page.getByText(/Read from the picture/)).toBeVisible();
  // A stamped copy is flagged; the photo and the clip it was made from are not.
  await queue.getByRole("button").filter({ hasText: "boats missing" }).click();
  await expect(page.getByText("2 of 4 posts spread it")).toBeVisible();
  // The detector gives this real flood photo 99%, and it still looks real.
  await page.getByRole("button", { name: /Show 1 that looks real/ }).click();
  await queue.getByRole("button").filter({ hasText: "Lower Quay Street" }).click();
  await expect(page.getByText(/Possibly AI-made: the Community Forensics detector gives 99%/)).toBeVisible();
  expect(outside).toEqual([]);
});
