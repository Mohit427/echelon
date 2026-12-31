/**
 * The watcher and the eval check a feed the same way: one shared pipeline, the feed's own
 * archive, the feed-trained judge and the officials read from the feed. Here the dev feed is
 * read both ways, as the eval reads it (a replay, five simulated minutes at a time) and as the
 * watcher reads it (tailing the file), and every story must end with the same call.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FeedItem } from "../feed/schema";
import { WatchLoop, type WatchSource } from "../watch/loop";
import { fileTailSource } from "../watch/node";
import { replaySource } from "../watch/sources";
import { emptyEngine, feedContext, feedSink, finalChecks, nodeTools, ROOT } from "../../scripts/lib/pipeline";

const dir = path.join(ROOT, "data/feeds/dev");
const file = path.join(dir, "feed.jsonl");

async function run(source: (items: FeedItem[]) => WatchSource, simStart: number, end: number) {
  const items = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => FeedItem.parse(JSON.parse(l)));
  const tools = await nodeTools({ model: false, mediaBase: dir });
  const engine = emptyEngine();
  const ctx = feedContext(engine, { dir, simStart, namespace: "dev", embed: tools.embed });
  const calls = new Map<string, string>();
  const onCheck = (nid: string, _t: number, r: Awaited<ReturnType<typeof import("../../scripts/lib/pipeline").verifyNarrative>>) => {
    calls.set(nid, `${r.verdict.abstained ? "abstain" : r.verdict.label} ${r.verdict.probability.toFixed(3)}`);
  };
  const loop = new WatchLoop(source(items), feedSink(engine, tools, ctx, { minStory: 3, onCheck }), { maxPerRead: Number.MAX_SAFE_INTEGER });
  for (let k = 0; k < 10_000; k++) {
    const r = await loop.tick();
    if (r.done || (r.fresh === 0 && r.backlog === 0 && k > 0)) break;
  }
  const finals = new Map<string, string>();
  await finalChecks(engine, ctx, 3, end, (nid, t, r) => {
    onCheck(nid, t, r);
    finals.set(nid, calls.get(nid)!);
  });
  return { finals, ctx, seen: loop.coverage().seen, items: items.length };
}

describe("watcher and eval share one pipeline", () => {
  it("both read the feed's own archive and the feed-trained judge, never the Velmora files", () => {
    const ctx = feedContext(emptyEngine(), { dir, simStart: 0 });
    expect(ctx.sources.archive).toBe(path.join(dir, "archive.json"));
    expect(ctx.factChecks).toEqual([]);
    expect(ctx.weights?.version).toMatch(/feed/);
    expect(typeof ctx.officials).toBe("function");
    const watch = fs.readFileSync(path.join(ROOT, "scripts/watch.ts"), "utf8");
    expect(watch).toContain("feedSink(");
    expect(watch).not.toContain("public/data/hash-index.json");
    expect(watch).not.toContain("public/data/factchecks.json");
    expect(fs.readFileSync(path.join(ROOT, "scripts/eval.ts"), "utf8")).toContain("feedSink(");
  });

  it("gives every story of the dev feed the same final call whether it is replayed or tailed", async () => {
    const key = JSON.parse(fs.readFileSync(path.join(ROOT, "simulator/answer-keys/dev.json"), "utf8"));
    const simStart = Date.parse(key.simStart);
    const end = Date.parse(key.simEnd);
    const asEval = await run((items) => replaySource("dev", items, { start: simStart, stepMs: 5 * 60_000, end }), simStart, end);
    const asWatch = await run(() => fileTailSource(file), simStart, end);
    expect(asWatch.seen).toBe(asWatch.items);
    expect(asEval.seen).toBe(asEval.items);
    expect(asEval.finals.size).toBeGreaterThan(5);
    expect(Object.fromEntries(asWatch.finals)).toEqual(Object.fromEntries(asEval.finals));
  }, 240_000);
});
