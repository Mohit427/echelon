/**
 * Watch a feed from the command line: the same engine and agents as the browser, in Node.
 *
 *   npx tsx scripts/watch.ts --feed fixtures/feeds/chirp-export.json
 *   npx tsx scripts/watch.ts --feed fixtures/feeds/reel-folder --save-mapping reel-folder
 *   npx tsx scripts/watch.ts --feed some/growing-file.jsonl --follow          (keeps watching)
 *   npx tsx scripts/watch.ts --feed https://host/items?since={since} --follow
 *
 * Options:
 *   --mapping <file>       use a saved field mapping instead of the guess
 *   --save-mapping <name>  save the guessed mapping as feed-mappings/<name>.json
 *   --follow               keep watching after the feed is read (Ctrl+C to stop)
 *   --interval <ms>        time between reads when following (default 2000)
 *   --state <file>         keep the cursor here, so a restart resumes (default data/.cache/watch-state.json)
 *   --fresh                ignore any saved cursor
 *   --min-story <n>        posts a cluster needs before the agents verify it (default 3)
 *   --no-model             skip the meaning model (fingerprints and names only)
 *   --archive <file>       the feed's photo archive (default: archive.json in the feed's folder, else none)
 *   --factchecks <file>    the feed's fact desk (default: factchecks.json in the feed's folder, else none)
 *   --tools auto|live|none the tool service: auto uses it when it answers (default auto)
 *   --weights feed|seed    the judge (default feed: weights trained on the dev feed)
 *
 * Stories are checked exactly as scripts/eval.ts checks them (scripts/lib/pipeline.ts), so a new feed
 * gets the same agents, judge and context the published numbers come from.
 */
import fs from "node:fs";
import path from "node:path";
import { adaptFeed, readMediaFolder, guessMapping } from "../engine/feed/adapter";
import type { FeedMapping } from "../engine/feed/schema";
import { ingestItems } from "../engine/feed/ingest";
import type { VerificationResult } from "../engine/router/router";
import { GIVE_UP_AFTER, WatchLoop, summarizeCoverage, type WatchSource } from "../engine/watch/loop";
import { fileStateStore, fileTailSource, folderSource } from "../engine/watch/node";
import { httpSource } from "../engine/watch/sources";
import { emptyEngine, feedContext, feedSink, feedWeights, finalChecks, nodeTools, ROOT, toolsFor } from "./lib/pipeline";

const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (k: string) => args.includes(`--${k}`);
const feed = opt("feed") ?? "";
if (!feed) {
  console.error("Usage: npx tsx scripts/watch.ts --feed <file | folder | url> [--follow] [--mapping file] [--save-mapping name]");
  process.exit(1);
}
const minStory = Number(opt("min-story") ?? 3);
const isUrl = /^https?:\/\//.test(feed);
const isDir = !isUrl && fs.statSync(feed).isDirectory();

async function main() {
  // ── The mapping: saved, or guessed and shown ──
  let mapping: FeedMapping | undefined = opt("mapping") ? JSON.parse(fs.readFileSync(opt("mapping")!, "utf8")) : undefined;
  if (!mapping && !isUrl) {
    const guess = isDir
      ? (() => {
          const files = fs.readdirSync(feed);
          const side = files.find((f) => /\.(csv|json|jsonl)$/i.test(f));
          const { records } = readMediaFolder(files, side ? { src: fs.readFileSync(path.join(feed, side), "utf8"), name: side } : null);
          return guessMapping(records, path.basename(feed));
        })()
      : adaptFeed(fs.readFileSync(feed, "utf8"), path.basename(feed)).guess;
    console.log(`Field mapping guessed for ${path.basename(feed)}:`);
    for (const [field, g] of Object.entries(guess.fields)) console.log(`  ${field.padEnd(14)} ← ${g.path ?? "(not in this feed)"}${g.by ? `  [${g.by}]` : ""}${g.samples[0] ? `  e.g. ${g.samples[0]}` : ""}`);
    mapping = guess.mapping;
    if (opt("save-mapping")) {
      const out = path.join(ROOT, "feed-mappings", `${opt("save-mapping")}.json`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify({ ...mapping, name: opt("save-mapping") }, null, 2) + "\n");
      console.log(`Saved the mapping to ${path.relative(ROOT, out)}`);
    }
  }

  // ── Tools and an engine with no seed: the same pipeline the eval harness scores ──
  const tools = await nodeTools({ model: !flag("no-model"), mediaBase: isDir ? feed : isUrl ? ROOT : path.dirname(path.resolve(feed)) });
  const engine = emptyEngine();
  const dir = isUrl ? null : isDir ? feed : path.dirname(path.resolve(feed));
  const tl = await toolsFor(opt("tools") ?? "auto", "", dir ?? ROOT);
  // Account ages are measured from the feed's first item, set when the first batch arrives.
  const ctx = feedContext(engine, { dir, archive: opt("archive"), factChecks: opt("factchecks"), simStart: NaN, tools: tl.client, namespace: path.basename(feed), embed: tools.embed, weights: feedWeights(opt("weights") === "seed" ? "seed" : "feed") });
  console.log(`Judge ${ctx.weights!.version} · tools ${tl.mode} · archive ${ctx.sources.archive ? path.relative(ROOT, ctx.sources.archive) : "none"} · fact desk ${ctx.sources.factChecks ? path.relative(ROOT, ctx.sources.factChecks) : "none"}`);

  // Items read so far, one per line, so a restart rebuilds the engine's memory before it resumes the cursor.
  const statePath = opt("state") ?? path.join(ROOT, "data/.cache/watch-state.json");
  const logPath = statePath.replace(/\.json$/, "") + ".items.jsonl";
  if (flag("fresh")) fs.rmSync(logPath, { force: true });

  const source: WatchSource = isUrl ? httpSource("http", feed, { mapping }) : isDir ? folderSource(feed, { mapping }) : fileTailSource(feed, { mapping });
  const store = fileStateStore(statePath);
  const verdictOf = new Map<string, string>();

  // What the watcher does with each story check: say when its call changes, count it, record its first flag.
  const onCheck = (id: string, feedNow: number, r: VerificationResult) => {
    const st = engine.clusterer.narratives.get(id)!;
    const s = engine.summary(st);
    loop.markDeepChecked(st.members.map((m) => m.post.id));
    const v = r.verdict;
    const line = `${v.abstained ? "Needs a human" : v.label} (${Math.round(v.probability * 100)}%)`;
    if (verdictOf.get(id) !== line) console.log(`  ▸ ${id} · ${s.size} posts · ${line} · “${s.claim.slice(0, 70)}”`);
    verdictOf.set(id, line);
    if (!v.abstained && v.label !== "likely_authentic") loop.recordFlag({ storyId: id, firstPostT: s.firstSeen, flaggedT: feedNow, reportedT: null, label: v.label });
  };
  const sink = feedSink(engine, tools, ctx, { minStory, onNotes: (r) => r.notes.forEach((n) => console.log(`  · ${r.item.id}: ${n}`)), onCheck });

  const loop = new WatchLoop(
    source,
    async (items, feedNow) => {
      if (Number.isNaN(ctx.simStart)) ctx.simStart = Math.min(...items.map((i) => Date.parse(i.t)));
      const out = await sink(items, feedNow);
      // Logged only once placed, so a restart never restores an item that was not.
      fs.appendFileSync(logPath, items.map((i) => JSON.stringify(i)).join("\n") + "\n");
      return out;
    },
    {
      store,
      intervalMs: Number(opt("interval") ?? 2000),
      onTick: (r, l) => {
        if (!r.fresh) return;
        const c = summarizeCoverage(l.coverage());
        console.log(`read ${r.fresh} new · seen ${c.seen} (chirp ${c.byPlatform.chirp}, relay ${c.byPlatform.relay}, reel ${c.byPlatform.reel}) · in verified stories ${Math.round(c.deepShare * 100)}% · flagged ${c.flagged} · backlog ${c.backlog}${c.setAside ? ` · set aside ${c.setAside}` : ""}`);
      },
    },
  );
  if (!flag("fresh") && (await loop.restore())) {
    // Rebuild memory from the items already read: placed into stories again, not checked again.
    const old = fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    if (old.length) ctx.simStart = Math.min(...old.map((i: { t: string }) => Date.parse(i.t)));
    await ingestItems(engine, old, tools);
    console.log(`Resuming ${source.name} from its saved cursor (${loop.coverage().seen} items already read, ${old.length} restored into memory).`);
  }

  if (flag("follow")) {
    console.log(`Watching ${source.name}. Ctrl+C to stop.`);
    loop.start();
    process.on("SIGINT", () => {
      loop.stop();
      console.log("\nStopped.", JSON.stringify(summarizeCoverage(loop.coverage())));
      process.exit(0);
    });
  } else {
    for (let k = 0; k < 1000; k++) {
      const r = await loop.tick();
      if (r.done || (r.fresh === 0 && r.backlog === 0)) break;
    }
    // One last check of every story as it stands, as the eval does, so both report the same calls.
    await finalChecks(engine, ctx, minStory, loop.coverage().feedNow ?? Date.now(), onCheck);
    tools.flush();
    const c = summarizeCoverage(loop.coverage());
    console.log(`\nDone: ${c.seen} items, ${Math.round(c.screenedShare * 100)}% screened, ${Math.round(c.deepShare * 100)}% in verified stories, ${c.flagged} stories flagged${c.setAside ? `, ${c.setAside} items set aside after failing ${GIVE_UP_AFTER} times (see the saved state)` : ""}.`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
