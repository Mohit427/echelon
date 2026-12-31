/**
 * The Feed tab's recorded run: the dev feed's 700 posts (text cut to 240 characters) plus which
 * story each joined, from the watcher's recorded run in public/data/replay/dev.stories.json.
 * Nothing here is computed for show: the calls, traces and flag times are the eval's own output.
 *
 *   npx tsx scripts/build-feed-replay.ts
 */
import fs from "node:fs";

interface Row { id: string; t: string; platform: string; type: string; text: string; lang: string; media: unknown[]; author: { handle: string; verified: boolean; followers: number } }

const rows: Row[] = fs.readFileSync("data/feeds/dev/feed.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const rec = JSON.parse(fs.readFileSync("public/data/replay/dev.stories.json", "utf8")) as { recordedAt: string; tools: string; judge: string; stories: { id: string; posts: string[] }[] };
const storyOf: Record<string, string> = {};
for (const s of rec.stories) for (const p of s.posts) storyOf[p] = s.id;
rows.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
const posts = rows.map((r) => ({
  id: r.id,
  t: Date.parse(r.t),
  platform: r.platform,
  type: r.type,
  lang: r.lang,
  handle: r.author.handle,
  verified: r.author.verified,
  text: r.text.length > 240 ? `${r.text.slice(0, 239)}…` : r.text,
  media: r.media.length > 0,
  story: storyOf[r.id] ?? null,
}));
const out = { feed: "dev", recordedAt: rec.recordedAt, tools: rec.tools, judge: rec.judge, posts };
fs.writeFileSync("public/data/replay/dev.feed.json", JSON.stringify(out));
console.log(`${posts.length} posts, ${posts.filter((p) => p.story).length} in ${rec.stories.length} stories → public/data/replay/dev.feed.json (${(fs.statSync("public/data/replay/dev.feed.json").size / 1024).toFixed(0)} KB)`);
