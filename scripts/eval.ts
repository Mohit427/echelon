/**
 * The eval harness: `npm run eval -- --feed <dev|tuning|validation|heldout>`.
 * The tuning feed only sets thresholds: its results go to data/.cache, never to the site or docs.
 *
 * Watches the feed exactly as the agent would (the watch loop on a replay clock, five
 * simulated minutes per read, stories verified as they grow), then scores what it did
 * against the answer key, which only this script reads. Writes
 *   public/data/eval/<feed>.json   every number, for the landing page and the deck
 *   docs/eval/<feed>.md            the same, as a report
 * No number is typed by hand anywhere else.
 *
 * Options: --no-model (fingerprints and names only), --step <minutes> (default 5), --min-story <n> (default 3),
 *          --tools auto|live|replay|none (default auto: the tool service if it answers, else the replay file)
 *          --weights feed|seed (default feed: engine/judge/weights.feed.json when it exists),
 *          --rows (write one row per check to data/.cache/judge-rows-<feed>.json, for scripts/train-judge-feed.ts)
 * A live run writes public/data/replay/<feed>.tools.json, so the site and later runs can replay it.
 */
import fs from "node:fs";
import path from "node:path";
import type { Evidence } from "../engine/contracts";
import type { VerificationResult } from "../engine/router/router";
import { callOf, CALL_EN, type Call } from "../engine/contracts/call";
import { carriesFlag, originalPosts } from "../engine/explain/attribution";
import { buildJourney } from "../engine/lineage/journey";
import { calibration, confusion, median, rates, CALLS, type Scored } from "../engine/eval/detection";
import { explain as explainStory } from "../engine/explain/templates";
import { triage } from "../engine/triage/score";
import { FeedItem } from "../engine/feed/schema";
import { features, mechanism, misleadingProbability, type JudgeWeights } from "../engine/judge/judge";
import { WatchLoop } from "../engine/watch/loop";
import { replaySource } from "../engine/watch/sources";
import type { AnswerKey } from "../simulator/v2/generate";
import { emptyEngine, feedContext, feedSink, feedWeights, finalChecks, nodeTools, ROOT, toolsFor, FEED_WEIGHTS } from "./lib/pipeline";
import type { VerificationResult as Checked } from "../engine/router/router";

const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const feed = opt("feed") ?? "dev";
const STEP = Number(opt("step") ?? 5) * 60_000;
const MIN_STORY = Number(opt("min-story") ?? 3);
const TOOLS = opt("tools") ?? "auto";
const WEIGHTS = opt("weights") ?? "feed";


interface Check {
  nid: string;
  t: number;
  call: Call;
  p: number;
  label: string;
  abstained: boolean;
}

async function main() {
  const dir = path.join(ROOT, "data/feeds", feed);
  const keyPath = path.join(ROOT, "simulator/answer-keys", `${feed}.json`);
  if (!fs.existsSync(path.join(dir, "feed.jsonl")) || !fs.existsSync(keyPath)) throw new Error(`No ${feed} feed. Build it with: npx tsx scripts/build-feed.ts ${feed}`);
  const items = fs.readFileSync(path.join(dir, "feed.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => FeedItem.parse(JSON.parse(l)));
  const key: AnswerKey = JSON.parse(fs.readFileSync(keyPath, "utf8"));
  const simStart = Date.parse(key.simStart);
  const t0 = Date.now();

  const tools = await nodeTools({ model: !args.includes("--no-model"), mediaBase: dir });
  const engine = emptyEngine();
  // The tuning feed is never reported: everything it writes stays in data/.cache.
  const PRIVATE = feed === "tuning";
  const out = (dir: string, file: string) => (PRIVATE ? path.join(ROOT, "data/.cache/tuning", file) : path.join(ROOT, dir, file));
  const replayPath = out("public/data/replay", `${feed}.tools.json`);
  const tl = await toolsFor(TOOLS, replayPath, dir);
  console.log(`${feed}: tools ${tl.mode}${tl.client ? ` (${tl.client.provider})` : ""}`);
  const J: JudgeWeights = feedWeights(WEIGHTS === "feed" ? "feed" : "seed");
  console.log(`${feed}: judge ${J.version}`);
  // The same context the watcher builds for any feed: this feed's own archive and fact desk, if it has them.
  const ctx = feedContext(engine, { dir, simStart, tools: tl.client, namespace: feed, embed: tools.embed, weights: J });
  const truthOf = (postId: string) => key.items[postId]?.truth ?? "real";
  const rows: { story: string | null; nid: string; t: number; n: number; y: number; x: ReturnType<typeof features> }[] = [];
  const checks: Check[] = [];
  const evidenceOf = new Map<string, Evidence[]>();
  const traceOf = new Map<string, VerificationResult["trace"]>();
  const verdictOf = new Map<string, VerificationResult["verdict"]>();
  const notes = new Map<string, number>();
  let verifications = 0;

  const check = (nid: string, t: number, r: Checked) => {
    verifications++;
    const v = r.verdict;
    const f = features(r.evidence);
    checks.push({ nid, t, call: callOf(v.label, v.abstained), p: misleadingProbability(f, J), label: v.label, abstained: v.abstained });
    // A training row: how much of what the story holds right now is fake or misleading.
    const members = engine.clusterer.narratives.get(nid)!.members;
    const bad = members.filter((m) => truthOf(m.post.id) !== "real").length;
    const planted = new Map<string, number>();
    for (const m of members) {
      const st = key.items[m.post.id]?.story;
      if (st) planted.set(st, (planted.get(st) ?? 0) + 1);
    }
    rows.push({ story: [...planted].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, nid, t, n: members.length, y: bad / members.length, x: f });
    evidenceOf.set(nid, r.evidence);
    traceOf.set(nid, r.trace);
    verdictOf.set(nid, r.verdict);
  };

  const loop = new WatchLoop(
    replaySource(feed, items, { start: simStart, stepMs: STEP, end: Date.parse(key.simEnd) }),
    feedSink(engine, tools, ctx, {
      minStory: MIN_STORY,
      onNotes: (r) => {
        for (const n of r.notes) notes.set(n.replace(/ \S+\.(jpg|mp4|wav|png)/, " <file>"), (notes.get(n.replace(/ \S+\.(jpg|mp4|wav|png)/, " <file>")) ?? 0) + 1);
      },
      onCheck: check,
    }),
    { maxPerRead: Number.MAX_SAFE_INTEGER },
  );
  for (;;) {
    const r = await loop.tick();
    process.stdout.write(`\r${feed}: read ${loop.coverage().seen} of ${items.length} · ${verifications} story checks`);
    if (r.done) break;
  }
  // One final check of every story as it stands, after the last merges.
  const endT = Date.parse(key.simEnd);
  const finalIds = await finalChecks(engine, ctx, MIN_STORY, endT, check);
  tools.flush();
  if (args.includes("--rows")) fs.writeFileSync(path.join(ROOT, "data/.cache", `judge-rows-${feed}.json`), JSON.stringify({ endT: Date.parse(key.simEnd), rows }));
  if (tl.recorder) {
    fs.mkdirSync(path.dirname(replayPath), { recursive: true });
    fs.writeFileSync(replayPath, JSON.stringify(tl.recorder.file()));
  }
  console.log(`\n${feed}: ${finalIds.length} stories verified, ${verifications} checks, ${((Date.now() - t0) / 1000).toFixed(0)} s`);

  // ── Score every item ──
  const final = new Map<string, Check>();
  for (const c of checks) if (c.t === endT) final.set(c.nid, c);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const originalsOf = new Map<string, Set<string>>();
  for (const nid of final.keys()) {
    const st = engine.clusterer.narratives.get(nid)!;
    originalsOf.set(nid, originalPosts(evidenceOf.get(nid)!, buildJourney(engine.lineage(nid)!, st.members.map((m) => m.post)), new Set(st.members.filter((m) => m.post.media.length).map((m) => m.post.id))));
  }
  const scored: (Scored & { id: string })[] = items.map((it) => {
    const truth = key.items[it.id].truth;
    const nid = engine.clusterer.resolve(engine.clusterer.narrativeOf(it.id)!);
    const c = final.get(nid);
    if (!c) return { id: it.id, truth, predicted: "unchecked", p: null };
    // A post that disputes, denies or asks about a flagged story is not spreading it.
    if ((c.call === "fake" || c.call === "misleading") && !carriesFlag(it, originalsOf.get(nid)!)) return { id: it.id, truth, predicted: "looks_real", p: null };
    return { id: it.id, truth, predicted: c.call, p: c.p };
  });
  // ── --choose-band (tuning feed only): the abstain band, chosen where no reported number can be fitted ──
  // Of the thresholds that do equally well here, the most cautious: flag only as high, and call
  // Looks real only as low, as still gives the best result. That is the widest band that costs nothing.
  if (args.includes("--choose-band")) {
    if (feed !== "tuning") throw new Error("The band is chosen on the tuning feed only, whose results are never reported.");
    const finalF = new Map([...final.keys()].map((nid) => [nid, features(evidenceOf.get(nid)!)]));
    const callAt = (lo: number, hi: number) =>
      items.map((it) => {
        const truth = key.items[it.id].truth;
        const nid = engine.clusterer.resolve(engine.clusterer.narrativeOf(it.id)!);
        const f = finalF.get(nid);
        if (!f) return { truth, predicted: "unchecked" as const, p: null };
        const pp = misleadingProbability(f, J);
        const mech = mechanism(f, J.mechanismFloor);
        const anything = evidenceOf.get(nid)!.some((e) => e.status === "ok" && e.strength > 0);
        let call: Call = !anything ? "needs_human" : pp >= hi ? (mech ? callOf(mech, false) : "needs_human") : pp <= lo ? "looks_real" : "needs_human";
        if ((call === "fake" || call === "misleading") && !carriesFlag(it, originalsOf.get(nid)!)) call = "looks_real";
        return { truth, predicted: call, p: pp };
      });
    const grid = Array.from({ length: 91 }, (_, i) => Math.round((0.05 + i * 0.01) * 100) / 100);
    let hi = 0.95;
    let bestRecall = -1;
    for (const h of grid) {
      const r = rates(callAt(0, h));
      if (args.includes("--verbose") && Math.round(h * 100) % 5 === 0) {
        const fa = callAt(0, h).map((x, i) => ({ ...x, id: items[i].id })).filter((x) => x.truth === "real" && (x.predicted === "fake" || x.predicted === "misleading"));
        const where = new Map<string, number>();
        for (const x of fa) where.set(key.items[x.id].story ?? "chatter", (where.get(key.items[x.id].story ?? "chatter") ?? 0) + 1);
        console.log(`hi ${h.toFixed(2)} recall ${((r.recall ?? 0) * 100).toFixed(1)}% false alarms ${((r.falseAlarmRate ?? 0) * 100).toFixed(1)}%`, Object.fromEntries(where));
      }
      // Ties go to the higher threshold: the same recall for less reliance on weak evidence.
      if ((r.falseAlarmRate ?? 0) <= 0.05 && (r.recall ?? 0) >= bestRecall - 1e-9) {
        bestRecall = r.recall ?? 0;
        hi = h;
      }
    }
    // Ties go to the lower threshold: as many real items cleared, with more evidence asked of each.
    let lo = 0.05;
    let bestCleared = -1;
    for (const l of grid.filter((g) => g < hi)) {
      const xs = callAt(l, hi).filter((x) => x.predicted === "looks_real");
      const wrong = xs.filter((x) => x.truth !== "real").length;
      const cleared = xs.length - wrong;
      if (args.includes("--verbose") && Math.round(l * 100) % 5 === 0) console.log(`lo ${l.toFixed(2)} looks real ${xs.length} items, ${xs.length ? ((wrong / xs.length) * 100).toFixed(1) : "0"}% of them fake or misleading`);
      if ((!xs.length || wrong / xs.length <= 0.05) && cleared > bestCleared) {
        bestCleared = cleared;
        lo = l;
      }
    }
    if (args.includes("--dry")) {
      console.log(`(dry run) band would be [${lo}, ${hi}], item recall ${(bestRecall * 100).toFixed(1)}%`);
      return;
    }
    const W = JSON.parse(fs.readFileSync(FEED_WEIGHTS, "utf8"));
    const previous = W.abstainBand;
    W.abstainBand = [lo, hi];
    W.bandChosenOn = {
      feed: "tuning",
      rule: "of the thresholds that do equally well on the tuning feed, the most cautious. Flag at or above hi: the highest hi with the best item recall while false alarms on real items stay at 5% or less. Looks real at or below lo: the lowest lo that clears the most real items while 5% or less of those called Looks real are fake or misleading.",
      itemRecall: bestRecall,
      realItemsCleared: bestCleared,
      replaces: previous,
    };
    fs.writeFileSync(FEED_WEIGHTS, JSON.stringify(W, null, 2) + "\n");
    console.log(`band chosen on the tuning feed: Looks real at or below ${lo}, flagged at or above ${hi} (item recall ${(bestRecall * 100).toFixed(1)}% at 5% false alarms). Rerun the eval to score with it.`);
  }

  const by = <K extends string>(f: (s: (typeof scored)[number]) => K | null) => {
    const g = new Map<K, Scored[]>();
    for (const s of scored) {
      const k = f(s);
      if (k === null) continue;
      g.set(k, [...(g.get(k) ?? []), s]);
    }
    return Object.fromEntries([...g].sort().map(([k, v]) => [k, rates(v)]));
  };
  const overall = rates(scored);
  const perMediaType = by((s) => itemById.get(s.id)!.type);
  const perPlatform = by((s) => itemById.get(s.id)!.platform);
  const recallPerFakeType = by((s) => key.items[s.id].fakeType);
  const falseAlarmPerHardReal = by((s) => (key.items[s.id].truth === "real" ? key.items[s.id].hardReal : null));
  const perAugmentation = by((s) => (key.items[s.id].augment.length ? key.items[s.id].augment.join("+") : "none"));
  const seenVsUnseen = by((s) => {
    const st = key.stories.find((x) => x.id === key.items[s.id].story);
    return st ? (st.seen ? "seen" : "unseen") : "no story";
  });
  const placeholders = rates(scored.filter((s) => key.items[s.id].placeholder));

  // ── Score every story: the engine story holding most of its items ──
  const stories = key.stories.map((st) => {
    const counts = new Map<string, number>();
    for (const id of st.itemIds) {
      const nid = engine.clusterer.resolve(engine.clusterer.narrativeOf(id)!);
      if (final.has(nid)) counts.set(nid, (counts.get(nid) ?? 0) + 1);
    }
    const best = [...counts].sort((a, b) => b[1] - a[1])[0];
    const nid = best?.[0] ?? null;
    const c = nid ? final.get(nid)! : null;
    const firstT = Math.min(...st.itemIds.map((id) => Date.parse(itemById.get(id)!.t)));
    // A flag counts for this story only once its own posts were there to be read.
    const flagged = nid ? checks.filter((x) => x.t >= firstT && engine.clusterer.resolve(x.nid) === nid && (x.call === "fake" || x.call === "misleading")).sort((a, b) => a.t - b.t)[0] : undefined;
    const ev = nid ? (evidenceOf.get(nid) ?? []) : [];
    const signals = ev.filter((e) => e.status === "ok" && e.direction !== "neutral" && e.strength >= 0.3).map((e) => `${e.agent}/${e.signal} ${e.direction === "supports_false" ? "→ false" : "→ true"} ${e.strength.toFixed(2)}`);
    return {
      id: st.id,
      template: st.template,
      truth: st.truth,
      fakeType: st.fakeType,
      hardReal: st.hardReal,
      seen: st.seen,
      items: st.itemIds.length,
      engineStory: nid,
      /** Share of the story's items that landed in that engine story. */
      gathered: best ? best[1] / st.itemIds.length : 0,
      call: c?.call ?? "unchecked",
      kind: c?.label ?? null,
      p: c ? Math.round(c.p * 1000) / 1000 : null,
      flaggedAt: flagged ? new Date(flagged.t).toISOString() : null,
      minutesToFlag: flagged ? Math.round((flagged.t - firstT) / 60_000) : null,
      reportedAt: st.reportedAt,
      flaggedBeforeReport: flagged && st.reportedAt ? flagged.t < Date.parse(st.reportedAt) : null,
      signals,
      reasons: ev.filter((e) => e.status === "ok" && e.direction !== "neutral" && e.strength >= 0.3).map((e) => e.reason),
      trace: nid ? (traceOf.get(nid) ?? []).map((t) => `${t.i}. ${t.tool} on ${t.on}: ${t.output}`) : [],
    };
  });
  const storyScored: Scored[] = stories.map((s) => ({ truth: s.truth, predicted: s.call as Scored["predicted"], p: s.p }));
  const fakeStories = stories.filter((s) => s.truth !== "real");
  const withReport = fakeStories.filter((s) => s.reportedAt);

  // ── Detector bench: what each signal did on fake and on real stories ──
  const truthOfEngine = new Map(stories.filter((s) => s.engineStory).map((s) => [s.engineStory!, s.truth]));
  const bench: Record<string, { ok: number; notChecked: number; pointedFalseOnFake: number; pointedFalseOnReal: number; fakeStories: number; realStories: number }> = {};
  for (const [nid, ev] of evidenceOf) {
    if (!final.has(nid)) continue;
    const truth = truthOfEngine.get(nid);
    for (const e of ev) {
      const b = (bench[`${e.agent}/${e.signal}`] ??= { ok: 0, notChecked: 0, pointedFalseOnFake: 0, pointedFalseOnReal: 0, fakeStories: 0, realStories: 0 });
      if (e.status === "ok") b.ok++;
      else b.notChecked++;
      if (!truth) continue;
      if (truth === "real") b.realStories++;
      else b.fakeStories++;
      if (e.status === "ok" && e.direction === "supports_false" && e.strength >= 0.5) {
        if (truth === "real") b.pointedFalseOnReal++;
        else b.pointedFalseOnFake++;
      }
    }
  }

  // ── Triage: the queue at the end of the morning, and how much of its top is really fake ──
  const followersOf = new Map(items.map((i) => [i.id, i.author.followers ?? 0]));
  const queue = triage(
    [...final].map(([nid, c]) => {
      const members = engine.clusterer.narratives.get(nid)!.members;
      return { storyId: nid, call: c.call, probability: c.p, texts: members.map((m) => m.post.text), posts: members.map((m) => ({ t: m.t, followers: followersOf.get(m.post.id) ?? 0, forwards: m.post.forwardCount })) };
    }),
    endT,
  );
  const truthOfStory = (nid: string) => {
    const members = engine.clusterer.narratives.get(nid)!.members;
    return members.filter((m) => truthOf(m.post.id) !== "real").length / members.length >= 0.5;
  };
  const atK = (k: number) => {
    const top = queue.slice(0, k);
    return top.length ? { k, items: top.length, fakeOrMisleading: top.filter((q) => truthOfStory(q.storyId)).length } : null;
  };
  const triageReport = {
    queue: queue.map((q) => ({ ...q, truth: truthOfStory(q.storyId) ? "fake or misleading" : "real" })),
    top5: atK(5),
    top10: atK(10),
  };

  // ── Replay of every verified story, for the site (R4 deploys in replay mode) ──
  const reliability = calibration(scored).table;
  const replayStories = [...final].map(([nid, c]) => {
    const st = engine.clusterer.narratives.get(nid)!;
    const ev = evidenceOf.get(nid)!;
    const trace = traceOf.get(nid)!;
    return {
      id: nid,
      call: c.call,
      label: c.label,
      probability: c.p,
      explanation: explainStory(verdictOf.get(nid)!, ev, trace, reliability),
      evidence: ev.map((e) => ({ id: e.id, agent: e.agent, signal: e.signal, direction: e.direction, strength: e.strength, status: e.status, reason: e.reason, postIds: e.postIds })),
      trace,
      triage: queue.find((q) => q.storyId === nid) ?? null,
      flaggedAt: checks.filter((x) => x.nid === nid && (x.call === "fake" || x.call === "misleading")).sort((a, b) => a.t - b.t)[0]?.t ?? null,
      posts: st.members.map((m) => m.post.id),
      // Posts in the story that do not carry its flag: disputes, denials, questions, and the genuine original.
      notSpreading: st.members.filter((m) => !carriesFlag(m.post, originalsOf.get(nid)!)).map((m) => m.post.id),
    };
  });
  const replayOut = out("public/data/replay", `${feed}.stories.json`);
  fs.mkdirSync(path.dirname(replayOut), { recursive: true });
  fs.writeFileSync(replayOut, JSON.stringify({ feed, judge: J.version, tools: tl.client?.provider ?? null, recordedAt: new Date().toISOString(), stories: replayStories }));

  const report = {
    feed,
    world: key.world,
    generatedAt: new Date().toISOString(),
    judgeWeights: J.version,
    setup: { stepMinutes: STEP / 60_000, minStoryPosts: MIN_STORY, meaningModel: !args.includes("--no-model"), tools: tl.mode, toolProvider: tl.client?.provider ?? null },
    counts: { items: items.length, stories: key.stories.length, engineStoriesVerified: finalIds.length, checks: verifications },
    items: { overall, perMediaType, perPlatform, recallPerFakeType, falseAlarmPerHardReal, perAugmentation, seenVsUnseen, placeholders },
    confusion: confusion(scored),
    calibration: calibration(scored),
    stories: {
      overall: rates(storyScored),
      confusion: confusion(storyScored),
      list: stories,
    },
    proactivity: {
      fakeStories: fakeStories.length,
      flagged: fakeStories.filter((s) => s.flaggedAt).length,
      flaggedBeforeReport: withReport.filter((s) => s.flaggedBeforeReport).length,
      withReportTime: withReport.length,
      medianMinutesToFlag: median(fakeStories.flatMap((s) => (s.minutesToFlag === null ? [] : [s.minutesToFlag]))),
    },
    triage: triageReport,
    detectorBench: bench,
    notChecked: Object.fromEntries([...notes].sort((a, b) => b[1] - a[1])),
  };
  const jsonOut = out("public/data/eval", `${feed}.json`);
  fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
  fs.writeFileSync(jsonOut, JSON.stringify(report, null, 1) + "\n");
  const mdOut = out("docs/eval", `${feed}.md`);
  fs.mkdirSync(path.dirname(mdOut), { recursive: true });
  fs.writeFileSync(mdOut, markdown(report));
  console.log(`Wrote ${path.relative(ROOT, jsonOut)} and ${path.relative(ROOT, mdOut)}`);
  const pc = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
  console.log(`items: precision ${pc(overall.precision)} · recall ${pc(overall.recall)} · false alarms on real ${pc(overall.falseAlarmRate)} · abstained ${pc(overall.abstainRate)}`);
  console.log(`stories: ${fakeStories.filter((s) => s.call === "fake" || s.call === "misleading").length} of ${fakeStories.length} fake or misleading flagged; ${stories.filter((s) => s.truth === "real" && (s.call === "fake" || s.call === "misleading")).length} of ${stories.length - fakeStories.length} real flagged`);
}

type Report = Record<string, unknown> & { feed: string; items: { overall: ReturnType<typeof rates> } };
function markdown(r: Report): string {
  const R = r as unknown as {
    feed: string; world: string; generatedAt: string; judgeWeights: string; counts: Record<string, number>; setup: Record<string, unknown>;
    items: Record<string, unknown> & { overall: ReturnType<typeof rates> };
    confusion: Record<string, Record<string, number>>; calibration: ReturnType<typeof calibration>;
    stories: { overall: ReturnType<typeof rates>; list: { id: string; template: string; truth: string; call: string; kind: string | null; p: number | null; gathered: number; minutesToFlag: number | null; flaggedBeforeReport: boolean | null }[] };
    proactivity: Record<string, number | null>; detectorBench: Record<string, Record<string, number>>; notChecked: Record<string, number>;
  };
  const pc = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(1)}%`);
  const rateRow = (name: string, x: ReturnType<typeof rates>) => `| ${name} | ${x.items} | ${x.positives} | ${pc(x.precision)} | ${pc(x.recall)} | ${pc(x.falseAlarmRate)} | ${pc(x.abstainRate)} |`;
  const table = (title: string, g: Record<string, ReturnType<typeof rates>>) =>
    [`### ${title}`, "", "| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: |", ...Object.entries(g).map(([k, v]) => rateRow(k, v)), ""].join("\n");
  const L: string[] = [];
  L.push(`# Eval: ${R.feed} feed (${R.world})`, "", `Generated ${R.generatedAt} by \`npm run eval -- --feed ${R.feed}\`. Do not edit by hand.`, "");
  L.push(`Judge weights: ${R.judgeWeights}. ${R.counts.items} items, ${R.counts.stories} planted stories, ${R.counts.engineStoriesVerified} stories verified by the agents, ${R.counts.checks} checks. Read ${R.setup.stepMinutes} simulated minutes at a time.`, "");
  L.push("## Items", "", "| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: |", rateRow("All items", R.items.overall), "");
  for (const [k, title] of [["perMediaType", "By media type"], ["perPlatform", "By platform"], ["recallPerFakeType", "Recall by kind of fake"], ["falseAlarmPerHardReal", "False alarms on hard real items"], ["perAugmentation", "By augmentation"], ["seenVsUnseen", "Seen vs unseen templates and generators"]] as const)
    L.push(table(title, R.items[k] as Record<string, ReturnType<typeof rates>>));
  L.push("## Confusion (items)", "", `| True \\ called | ${CALLS.map((c) => (c === "unchecked" ? "Not in a verified story" : CALL_EN[c as Call])).join(" | ")} |`, `| --- | ${CALLS.map(() => "---:").join(" | ")} |`);
  for (const [t, row] of Object.entries(R.confusion)) L.push(`| ${t === "looks_real" ? "Real" : t[0].toUpperCase() + t.slice(1)} | ${CALLS.map((c) => row[c]).join(" | ")} |`);
  L.push("", "## Calibration", "", `Expected calibration error over ${R.calibration.n} items in verified stories: ${pc(R.calibration.ece)}.`, "", "| Probability | Items | Mean predicted | Actually fake or misleading |", "| --- | ---: | ---: | ---: |");
  for (const b of R.calibration.table) L.push(`| ${b.from.toFixed(1)}–${b.to.toFixed(1)} | ${b.n} | ${pc(b.meanP)} | ${pc(b.observed)} |`);
  L.push("", "## Stories", "", "| Story | Template | Truth | Called | Kind | p | Items gathered | Minutes to flag | Before first report |", "| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |");
  for (const s of R.stories.list) L.push(`| ${s.id} | ${s.template} | ${s.truth} | ${s.call === "unchecked" ? "not verified" : CALL_EN[s.call as Call]} | ${s.kind ?? ""} | ${s.p ?? ""} | ${pc(s.gathered)} | ${s.minutesToFlag ?? ""} | ${s.flaggedBeforeReport === null ? "" : s.flaggedBeforeReport ? "yes" : "no"} |`);
  L.push("", `Stories overall: precision ${pc(R.stories.overall.precision)}, recall ${pc(R.stories.overall.recall)}, false alarms on real stories ${pc(R.stories.overall.falseAlarmRate)}.`, "");
  L.push("## Proactivity", "", `${R.proactivity.flagged} of ${R.proactivity.fakeStories} fake or misleading stories flagged; ${R.proactivity.flaggedBeforeReport} of ${R.proactivity.withReportTime} before anyone reported them. Median ${R.proactivity.medianMinutesToFlag ?? "n/a"} minutes from first post to flag.`, "");
  const T = (r as unknown as { triage: { top5: { k: number; items: number; fakeOrMisleading: number } | null; top10: { k: number; items: number; fakeOrMisleading: number } | null; queue: { storyId: string; lane: string; priority: number; posts: number; why: string; truth: string }[] } }).triage;
  L.push("## Triage", "", `Top 5 of the queue: ${T.top5 ? `${T.top5.fakeOrMisleading} of ${T.top5.items} fake or misleading` : "empty"}. Top 10: ${T.top10 ? `${T.top10.fakeOrMisleading} of ${T.top10.items}` : "empty"}.`, "", "| # | Story | Lane | Priority | Posts | Why | Truth |", "| ---: | --- | --- | ---: | ---: | --- | --- |", ...T.queue.map((q, i) => `| ${i + 1} | ${q.storyId} | ${q.lane === "flagged" ? "Flagged" : "Needs a human"} | ${q.priority} | ${q.posts} | ${q.why} | ${q.truth} |`), "");
  L.push("## Detector bench", "", "Each signal over the final check of every verified story: how often it ran, and how often it pointed to false (strength 0.5 or more) on fake and on real stories.", "", "| Signal | Ran | Not checked | Pointed false on fake stories | Pointed false on real stories |", "| --- | ---: | ---: | ---: | ---: |");
  for (const [k, b] of Object.entries(R.detectorBench).sort()) L.push(`| ${k} | ${b.ok} | ${b.notChecked} | ${b.pointedFalseOnFake} of ${b.fakeStories} | ${b.pointedFalseOnReal} of ${b.realStories} |`);
  L.push("", "## What could not be checked", "", ...Object.entries(R.notChecked).map(([k, v]) => `- ${v} × ${k}`), "");
  return L.join("\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
