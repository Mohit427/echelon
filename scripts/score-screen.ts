/**
 * Scores the /feed screen itself, pictures included: opens it in the Chrome on this machine, picks the
 * feed's folder, reads it to the end, saves the results and compares them with the key (id, truth, story).
 *   npx next start -p 3220     (in another window)
 *   npx tsx scripts/score-screen.ts <folder with feed.csv> <key.csv> <saved results.json>     (scores a saved run again)
 *   npx tsx scripts/score-screen.ts <folder with feed.csv and media/> <key.csv> [http://localhost:3220] [results.json]
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { parseCsv } from "../engine/feed/csv";

const [dir, keyFile, base = "http://localhost:3220", outFile] = process.argv.slice(2);
interface Saved {
  postsRead: number;
  reach: { inStory: number; alone: number; notChecked: number };
  pictures: { read: number; videos: number; failed: number };
  storyOf: Record<string, string>;
  stories: { id: string; call: string; kind: string; probability: number; why: string; findings: string[]; posts: string[]; spreading: string[]; pictures: { name: string; lines: string[] }[] }[];
}

async function main() {
  const key = parseCsv(fs.readFileSync(keyFile, "utf8")).filter((r) => r.length >= 3 && r[0] !== "id").map(([id, truth, story]) => ({ id, truth, story }));
  if (base.endsWith(".json")) return score(JSON.parse(fs.readFileSync(base, "utf8")) as Saved, key);
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1366, height: 900 } });
  const outside = new Set<string>();
  page.on("request", (r) => /^https?:/.test(r.url()) && !r.url().startsWith(base) && outside.add(new URL(r.url()).host));
  page.on("pageerror", (e) => console.log("page error:", e.message));
  const t0 = Date.now();
  await page.goto(`${base}/feed`);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose a folder" }).click();
  await (await chooser).setFiles(path.resolve(dir));
  await page.getByRole("button", { name: "Read the rest at once" }).click({ timeout: 60_000 });
  await page.getByText("Read to the end").waitFor({ timeout: 400_000 });
  const got = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save results" }).click();
  const file = outFile ?? path.join(path.dirname(await (await got).path()), "results.json");
  await (await got).saveAs(file);
  await browser.close();
  const r = JSON.parse(fs.readFileSync(file, "utf8")) as Saved;
  score(r, key);
  console.log(`took ${Math.round((Date.now() - t0) / 1000)} s · other hosts contacted: ${outside.size ? [...outside].join(", ") : "none"}`);
}

type Key = { id: string; truth: string; story: string }[];
function score(r: Saved, answers: Key) {
  // A feed whose id column the watcher did not recognise is numbered by row; find the row that holds each key id.
  const rows0 = parseCsv(fs.readFileSync(path.join(dir, "feed.csv"), "utf8")).slice(1);
  const byRow = !answers.some((k) => r.storyOf[k.id]);
  const key = byRow ? answers.map((k) => ({ ...k, id: `feed-${rows0.findIndex((x) => x.includes(k.id)) + 1}` })) : answers;
  const nameOf = new Map(key.map((k, i) => [k.id, answers[i].id]));

  const byId = new Map(r.stories.map((s) => [s.id, s]));
  const flagged = (c?: string) => c === "fake" || c === "misleading";
  const rows = [...new Set(key.map((k) => k.story))].map((name) => {
    const mine = key.filter((k) => k.story === name);
    const n = new Map<string, number>();
    for (const k of mine) if (r.storyOf[k.id]) n.set(r.storyOf[k.id], (n.get(r.storyOf[k.id]) ?? 0) + 1);
    // Split over several groups: the group with most of its posts stands for it, a flagged one first on a tie.
    const best = [...n].sort((a, b) => b[1] - a[1] || Number(flagged(byId.get(b[0])?.call)) - Number(flagged(byId.get(a[0])?.call)))[0];
    return { name, truth: mine[0].truth, posts: mine.length, gathered: best?.[1] ?? 0, s: best && byId.get(best[0]) };
  });
  for (const x of rows) console.log(`${x.truth.padEnd(5)} ${(x.s?.call ?? "no call").padEnd(12)} ${x.s ? `${Math.round(x.s.probability * 100)}%` : "   "} ${x.gathered}/${x.posts} | ${x.name} | ${x.s?.kind ?? ""} | ${x.s?.findings[0] ?? "nothing found either way"}${x.s?.spreading.length ? ` | flag on ${x.s.spreading.map((i) => nameOf.get(i) ?? i).join(" ")}` : ""}`);
  for (const t of ["fake", "real"]) {
    const of = rows.filter((x) => x.truth === t);
    const c = (f: (c?: string) => boolean) => of.filter((x) => f(x.s?.call)).length;
    console.log(`${t}: ${of.length} stories · flagged ${c(flagged)} · needs a human ${c((y) => y === "needs_human")} · looks real ${c((y) => y === "looks_real")} · no call ${c((y) => !y)}`);
  }
  const carry = new Set(r.stories.flatMap((s) => s.spreading));
  const bad = key.filter((k) => carry.has(k.id) && k.truth === "real").map((k) => nameOf.get(k.id)!);
  console.log(`posts: ${key.filter((k) => k.truth === "fake" && carry.has(k.id)).length} of ${key.filter((k) => k.truth === "fake").length} fake posts flagged · ${bad.length} of ${key.filter((k) => k.truth === "real").length} real posts flagged${bad.length ? ` (${bad.join(" ")})` : ""}`);
  console.log(`read ${r.postsRead} posts ·`, r.reach, r.pictures);
}
main().catch((e) => (console.error(e), process.exit(1)));
