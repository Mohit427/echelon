/**
 * Scores the watcher on a text feed with a per-story answer key (id, truth, story):
 *   npx tsx scripts/score-feed.ts data/feeds/blind/feed.csv data/feeds/blind/key.csv
 * The feed is replayed five minutes of its own time per read, through the same pipeline as npm run watch.
 */
import fs from "node:fs";
import path from "node:path";
import { callOf, CALL_EN, type Call } from "../engine/contracts/call";
import { originalPosts, carriesFlag } from "../engine/explain/attribution";
import { adaptFeed } from "../engine/feed/adapter";
import { parseCsv } from "../engine/feed/csv";
import { buildJourney } from "../engine/lineage/journey";
import type { VerificationResult } from "../engine/router/router";
import { WatchLoop } from "../engine/watch/loop";
import { replaySource } from "../engine/watch/sources";
import { reachOf } from "../engine/watch/watcher";
import { emptyEngine, feedContext, feedSink, finalChecks, nodeTools } from "./lib/pipeline";

const [feed, keyFile] = process.argv.slice(2);

async function main() {
  const { items, skipped } = adaptFeed(fs.readFileSync(feed, "utf8"), path.basename(feed));
  const key = new Map(parseCsv(fs.readFileSync(keyFile, "utf8")).filter((r) => r.length >= 3).map(([id, truth, story]) => [id, { truth, story }]));
  const start = Math.min(...items.map((i) => Date.parse(i.t)));
  const tools = await nodeTools({ mediaBase: path.dirname(feed) });
  const engine = emptyEngine();
  const ctx = feedContext(engine, { dir: null, simStart: start, namespace: "score", embed: tools.embed });
  const last = new Map<string, VerificationResult>();
  const flaggedAt = new Map<string, number>();
  const onCheck = (id: string, t: number, r: VerificationResult) => {
    last.set(id, r);
    const c = callOf(r.verdict.label, r.verdict.abstained);
    if ((c === "fake" || c === "misleading") && !flaggedAt.has(id)) flaggedAt.set(id, t);
  };
  const loop = new WatchLoop(replaySource("score", items, { start: start - 1, stepMs: 5 * 60_000 }), feedSink(engine, tools, ctx, { minStory: 3, onCheck }));
  while (!(await loop.tick()).done);
  const ids = new Set(await finalChecks(engine, ctx, 3, loop.coverage().feedNow!, onCheck));
  tools.flush();

  const flags = (c: Call) => c === "fake" || c === "misleading";
  const stories = [...new Set([...key.values()].map((k) => k.story))].map((name) => {
    const mine = [...key].filter(([, k]) => k.story === name).map(([id]) => id);
    const count = new Map<string, number>();
    for (const id of mine) {
      const n = engine.clusterer.narrativeOf(id);
      if (n && ids.has(n)) count.set(n, (count.get(n) ?? 0) + 1);
    }
    const best = [...count].sort((a, b) => b[1] - a[1])[0];
    const r = best && last.get(best[0]);
    const call = r ? callOf(r.verdict.label, r.verdict.abstained) : null;
    const members = best ? engine.clusterer.narratives.get(best[0])!.members : [];
    const originals = r ? originalPosts(r.evidence, buildJourney(engine.lineage(best[0])!, members.map((m) => m.post)), new Set(members.filter((m) => m.post.media.length).map((m) => m.post.id))) : new Set<string>();
    const carry = call && flags(call) ? members.filter((m) => carriesFlag(m.post, originals)).map((m) => m.post.id) : [];
    const firstT = Math.min(...items.filter((i) => mine.includes(i.id)).map((i) => Date.parse(i.t)));
    return { name, truth: key.get(mine[0])!.truth, posts: mine.length, gathered: best?.[1] ?? 0, mixed: members.length - (best?.[1] ?? 0), call, p: r?.verdict.probability ?? null, minutes: best && flaggedAt.has(best[0]) ? Math.round((flaggedAt.get(best[0])! - firstT) / 60_000) : null, carry, why: r?.evidence.filter((e) => e.status === "ok" && e.strength > 0).sort((a, b) => b.strength - a.strength)[0]?.reason ?? "nothing found either way" };
  });
  for (const s of stories) console.log(`${s.truth.padEnd(5)} ${(s.call ? CALL_EN[s.call] : "No story").padEnd(14)} ${s.p === null ? "   " : `${Math.round(s.p * 100)}%`} ${s.gathered}/${s.posts}${s.mixed ? ` +${s.mixed} others` : ""} ${s.minutes === null ? "" : `flagged at ${s.minutes} min `}| ${s.name} | ${s.why}${s.carry.length ? ` | flag on ${s.carry.join(" ")}` : ""}`);
  const n = (truth: string, f: (c: Call | null) => boolean) => stories.filter((s) => s.truth === truth && f(s.call)).length;
  const of = (truth: string) => stories.filter((s) => s.truth === truth).length;
  for (const t of ["fake", "real"]) console.log(`${t}: ${of(t)} stories · flagged ${n(t, (c) => c !== null && flags(c))} · Needs a human ${n(t, (c) => c === "needs_human")} · Looks real ${n(t, (c) => c === "looks_real")} · no story ${n(t, (c) => c === null)}`);
  const flaggedReal = [...key].filter(([id, k]) => k.truth === "real" && stories.some((s) => s.carry.includes(id))).map(([id]) => id);
  const reach = reachOf(engine, 3);
  console.log(`posts: ${reach.inStory} in a checked story · ${reach.alone} checked on their own, nothing firm found · ${reach.notChecked} not checked · real posts carrying a flag: ${flaggedReal.join(" ") || "none"}`);
  console.log(`${items.length} posts read, ${skipped.length} skipped`);
}
main().catch((e) => (console.error(e), process.exit(1)));
