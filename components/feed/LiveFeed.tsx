"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Comlink from "comlink";
import { Download, FileUp, FolderOpen, Link2, Loader2, Pause, Play, SkipForward, X } from "lucide-react";
import { keyframe } from "@/lib/forensics/video";
import { byQueue, type FeedPost, type FeedStory } from "@/lib/feed";
import { PLATFORM_NAME, clockIST } from "@/lib/format";
import { CALL_COLOR, VERDICT } from "@/lib/verdict";
import { flagKind, type FeedApi, type FeedEvent, type FeedSource, type LiveStory } from "@/lib/watchFeed";
import { cn } from "@/lib/utils";
import { Count, Lane } from "./parts";
import { StoryCard } from "./StoryCard";

const SAMPLES = [
  { label: "Try the sample feed", file: "/samples/new-city-feed.csv" },
  { label: "Sample with pictures", file: "/samples/picture-feed/feed.csv" },
];
const FEED_FILE = /\.(csv|json|jsonl|ndjson)$/i;
const pathOf = (f: File) => f.webkitRelativePath || f.name;
const MAX_BYTES = 5 * 1024 * 1024;
const FIELD: Record<string, string> = { t: "time", author: "account", authorCreated: "account age", followers: "followers", verified: "verified accounts", forwardCount: "forwards", replyTo: "replies", lang: "language", media: "pictures and video", text: "words", platform: "app" };
/** Fields whose absence weakens a check, and which check. */
const WEAKENS: Record<string, string> = { verified: "no official account can be recognised, so denials and changed facts are weaker", authorCreated: "new accounts cannot be told from old ones", t: "posting times are unknown, so bursts cannot be seen" };

let worker: Worker | null = null;
let remote: Comlink.Remote<FeedApi> | null = null;
function watcher() {
  if (!remote) {
    worker = new Worker(new URL("../../workers/feed.worker.ts", import.meta.url), { type: "module", name: "echelon-feed" });
    remote = Comlink.wrap<FeedApi>(worker);
  }
  return remote;
}

interface State {
  source: FeedSource | null;
  name: string;
  total: number | null;
  missing: string[];
  meaning: boolean;
  stage: { line: string; progress: number | null } | null;
  posts: FeedPost[];
  stories: LiveStory[];
  storyOf: Record<string, string>;
  now: number;
  lastRead: number | null;
  done: boolean;
  setAside: number;
  reach: { inStory: number; alone: number; notChecked: number };
  pictures: { read: number; videos: number; failed: number };
  error: string | null;
}
const EMPTY: State = { source: null, name: "", total: null, missing: [], meaning: true, stage: null, posts: [], stories: [], storyOf: {}, now: 0, lastRead: null, done: false, setAside: 0, reach: { inStory: 0, alone: 0, notChecked: 0 }, pictures: { read: 0, videos: 0, failed: 0 }, error: null };

function step(s: State, e: FeedEvent): State {
  switch (e.type) {
    case "stage":
      return { ...s, stage: { line: e.line, progress: e.progress } };
    case "opened":
      return { ...s, stage: null, name: e.name, total: e.total, missing: e.missing, meaning: e.meaning };
    case "read":
      return { ...s, stage: null, error: null, posts: e.posts.length ? [...s.posts, ...e.posts] : s.posts, stories: e.stories, storyOf: e.storyOf, now: e.now, lastRead: e.at, done: e.done, setAside: e.setAside, reach: e.reach, pictures: e.pictures };
    case "error":
      return e.fatal ? { ...EMPTY, error: e.line } : { ...s, error: e.line };
  }
}

const card = (s: LiveStory): FeedStory => ({ ...s, kind: s.call === "needs_human" && s.label !== "unverified" ? "Undecided" : flagKind(s.label, s.signals, VERDICT[s.label].en), decideAt: 0 });

/** The watcher itself: point it at a file or an address, and it runs until the file ends or it is stopped. */
export function LiveFeed() {
  const [st, setSt] = useState<State>(EMPTY);
  const [paused, setPaused] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [showReal, setShowReal] = useState(false);
  const [url, setUrl] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Leaving the page stops the watching.
  useEffect(
    () => () => {
      worker?.terminate();
      worker = null;
      remote = null;
    },
    [],
  );

  const watch = (source: FeedSource) => {
    setPicked(null);
    setPaused(false);
    setSt({ ...EMPTY, source, name: source.kind === "file" ? source.name : source.url, stage: { line: "Opening the feed", progress: null } });
    watcher()
      .watch(source, Comlink.proxy((e: FeedEvent) => setSt((s) => (s.source === source ? step(s, e) : s))), Comlink.proxy(keyframe))
      .catch((e: Error) => setSt({ ...EMPTY, error: `The watcher stopped: ${e.message}` }));
  };
  /** One feed file, and any pictures picked with it. In a folder, the feed is the file named so, else the largest. */
  const files = async (list: FileList | null | undefined) => {
    const all = [...(list ?? [])];
    if (!all.length) return;
    const feeds = all.filter((f) => FEED_FILE.test(f.name) && !/^(archive|factchecks)\.json$/i.test(f.name) && !/key|answer/i.test(f.name));
    const f = feeds.find((x) => /^feed\./i.test(x.name)) ?? feeds.sort((a, b) => b.size - a.size)[0];
    if (!f) return setSt({ ...EMPTY, error: "None of those files is a CSV, JSON or JSON Lines feed." });
    const pictures = all.filter((x) => x !== f && (/^(image|video)\//.test(x.type) || /^archive\.json$/i.test(x.name))).map((x) => ({ path: pathOf(x), file: x as Blob }));
    if (f.size > MAX_BYTES) return setSt({ ...EMPTY, error: `${f.name} is ${(f.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.` });
    watch({ kind: "file", name: f.name, text: await f.text(), pictures });
  };
  const sample = async (path: string) => {
    const r = await fetch(path).catch(() => null);
    if (!r?.ok) return setSt({ ...EMPTY, error: "The sample feed could not be loaded. Check the connection and try again." });
    watch({ kind: "file", name: path.replace("/samples/", ""), text: await r.text(), base: new URL(path, window.location.origin).href });
  };
  const address = () => {
    const u = url.trim();
    if (!/^https?:\/\/\S+$/.test(u)) return setSt({ ...EMPTY, error: "Give a web address that starts with http:// or https://." });
    watch({ kind: "url", url: u });
  };
  const save = () => {
    const out = { feed: st.name, savedAt: new Date().toISOString(), postsRead: st.posts.length, reach: st.reach, pictures: st.pictures, storyOf: st.storyOf, stories: live.map((x) => ({ id: x.s.id, call: x.s.call, kind: x.s.kind, probability: x.s.probability, claim: x.s.claim, why: x.s.explanation.headline, findings: x.s.explanation.top.map((e) => e.line), notChecked: x.s.explanation.notChecked, flaggedAt: x.s.flaggedAt, posts: x.s.postIds, spreading: x.live.spreading, pictures: x.live.pictures.map((p) => ({ name: p.name, lines: p.lines })), trace: x.s.trace })) };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: "application/json" }));
    a.download = "echelon-feed-results.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const stop = () => {
    void watcher().stop();
    setSt(EMPTY);
  };

  const byId = useMemo(() => new Map(st.posts.map((p) => [p.id, p])), [st.posts]);
  const live = st.stories.map((x) => ({ s: card(x), live: x, seen: x.postIds.length, decided: true })).sort((a, b) => byQueue(a.s, b.s));
  const flagged = live.filter((x) => x.s.call === "fake" || x.s.call === "misleading");
  const human = live.filter((x) => x.s.call === "needs_human");
  const real = live.filter((x) => x.s.call === "looks_real");
  const shown = live.find((x) => x.s.id === picked) ?? flagged[0] ?? human[0] ?? real[0] ?? null;
  const newest = st.posts[st.posts.length - 1];
  const pick = (id: string) => {
    setPicked(id);
    if (window.matchMedia("(max-width: 1023px)").matches) cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const weak = st.missing.filter((f) => WEAKENS[f]);

  if (!st.source)
    return (
      <div
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), void files(e.dataTransfer.files))}
        className={cn("mt-6 rounded-2xl bg-ink-900 p-4 ring-1 transition-colors sm:p-6", over ? "ring-acid/60" : "ring-line")}
      >
        <p className="text-[18px] text-text">Point Echelon at a feed it has never seen.</p>
        <p className="mt-1 max-w-[68ch] text-[14px] leading-relaxed text-dim">
          Drop a CSV, JSON or JSON Lines file, or give an address that returns one. Column names can be anything: Echelon works out which is which. If its pictures are separate files, pick them together with it or choose the folder.
        </p>
        <div className="mt-5 grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:gap-3">
          <input ref={input} type="file" multiple accept=".csv,.json,.jsonl,.ndjson,text/csv,application/json,image/*,video/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void files(e.target.files).then(() => input.current && (input.current.value = ""))} />
          <input ref={folder} type="file" multiple {...{ webkitdirectory: "" }} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void files(e.target.files).then(() => folder.current && (folder.current.value = ""))} />
          <button type="button" onClick={() => input.current?.click()} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-acid px-2 sm:px-4 text-[14px] font-semibold text-void hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid">
            <FileUp className="size-4" aria-hidden /> Choose a file
          </button>
          <button type="button" onClick={() => folder.current?.click()} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-2 text-[14px] text-text ring-1 ring-line hover:ring-line-strong sm:px-4 focus-visible:outline-2 focus-visible:outline-acid">
            <FolderOpen className="size-4" aria-hidden /> Choose a folder
          </button>
          {SAMPLES.map((x) => (
            <button key={x.file} type="button" onClick={() => void sample(x.file)} className="h-11 rounded-xl px-2 text-[14px] text-dim sm:px-4 ring-1 ring-line hover:text-text hover:ring-line-strong focus-visible:outline-2 focus-visible:outline-acid">
              {x.label}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => (e.preventDefault(), address())} className="mt-4 flex max-w-[640px] gap-2">
          <label htmlFor="feed-url" className="sr-only">
            Web address of a feed
          </label>
          <input id="feed-url" type="text" inputMode="url" autoComplete="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/feed.csv" className="h-11 min-w-0 flex-1 rounded-xl bg-ink-800 px-3 text-[14px] text-text ring-1 ring-line placeholder:text-faint focus-visible:outline-2 focus-visible:outline-acid" />
          <button type="submit" disabled={!url.trim()} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-[14px] text-text ring-1 ring-line hover:ring-line-strong disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-acid">
            <Link2 className="size-4" aria-hidden /> Watch it
          </button>
        </form>
        <p className="mt-4 max-w-[68ch] text-[13px] leading-relaxed text-faint">Pictures are read in this browser. Only the AI-image score uses this app&apos;s own server. The watcher sends nothing to an outside checking service.</p>
        {st.error && (
          <p role="alert" className="mt-4 text-[14px] text-blood-text">
            {st.error}
          </p>
        )}
      </div>
    );

  const isFile = st.source.kind === "file";
  return (
    <>
      <div className="mt-6 rounded-2xl bg-ink-900 p-5 ring-1 ring-line">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <Count n={st.posts.length} of={st.total ?? undefined} label="posts read" live />
          <Count n={live.length} label="stories" />
          <Count n={flagged.length} label="flagged" color={CALL_COLOR.fake} />
          <Count n={human.length} label="need a human" color={CALL_COLOR.needs_human} />
          <div className="ml-auto flex items-center gap-2">
            {!st.done && (
              <button type="button" onClick={() => (setPaused(!paused), void watcher().pause(!paused))} aria-label={paused ? "Go on" : "Pause"} className="grid size-11 place-items-center rounded-xl text-text ring-1 ring-line hover:ring-line-strong focus-visible:outline-2 focus-visible:outline-acid">
                {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
              </button>
            )}
            {isFile && !st.done && (
              <button type="button" onClick={() => (setPaused(false), void watcher().hurry())} aria-label="Read the rest at once" className="grid size-11 place-items-center rounded-xl text-dim ring-1 ring-line hover:text-text focus-visible:outline-2 focus-visible:outline-acid">
                <SkipForward className="size-4" aria-hidden />
              </button>
            )}
            {live.length > 0 && (
              <button type="button" onClick={save} aria-label="Save results" title="Save results" className="grid size-11 place-items-center rounded-xl text-dim ring-1 ring-line hover:text-text focus-visible:outline-2 focus-visible:outline-acid">
                <Download className="size-4" aria-hidden />
              </button>
            )}
            <button type="button" onClick={stop} className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-[14px] text-dim ring-1 ring-line hover:text-text focus-visible:outline-2 focus-visible:outline-acid">
              <X className="size-4" aria-hidden /> Another feed
            </button>
          </div>
        </div>
        {st.stage ? (
          <p className="mt-4 flex items-center gap-2 text-[13px] text-dim" role="status">
            <Loader2 className="size-3.5 animate-spin text-acid motion-reduce:animate-none" aria-hidden />
            {st.stage.line}
            {st.stage.progress !== null && st.stage.progress < 1 && <span className="tabular">{Math.round(st.stage.progress * 100)}%</span>}
          </p>
        ) : (
          <p className="mt-4 text-[13px] leading-relaxed text-dim" role="status">
            {st.done ? "Read to the end" : paused ? "Paused" : "Watching"} <span className="text-text">{st.name}</span>
            {st.now > 0 && (isFile ? ` · feed time ${clockIST(st.now)} IST` : st.lastRead ? ` · last read ${clockIST(st.lastRead)} IST` : "")}
            {st.setAside > 0 && ` · ${st.setAside} could not be read`}
          </p>
        )}
        {st.posts.length > 0 && (
          <p className="mt-1 text-[13px] leading-relaxed text-dim">
            <span className="tabular text-text">{st.reach.inStory}</span> posts in a checked story · <span className="tabular text-text">{st.reach.alone}</span> checked on their own, nothing firm found · <span className="tabular text-text">{st.reach.notChecked}</span> not checked (too few posts and no risky claim)
          </p>
        )}
        {st.pictures.read + st.pictures.videos + st.pictures.failed > 0 && (
          <p className="mt-1 text-[13px] leading-relaxed text-dim">
            <span className="tabular text-text">{st.pictures.read}</span> pictures opened
            {st.pictures.videos > 0 && ` · ${st.pictures.videos} ${st.pictures.videos === 1 ? "video, one frame" : "videos, one frame each"}`}
            {st.pictures.failed > 0 && <span className="text-amber"> · {st.pictures.failed} could not be opened, so not checked</span>} · voice and face swap not checked
          </p>
        )}
        {!st.meaning && <p className="mt-2 text-[13px] text-amber">The meaning model could not be loaded, so only near-identical posts are joined into stories. Connect to the internet and start again.</p>}
        {weak.length > 0 && <p className="mt-2 text-[13px] text-amber">This feed does not give {weak.map((f) => `${FIELD[f]} (${WEAKENS[f]})`).join("; ")}.</p>}
        {st.error && (
          <p role="alert" className="mt-2 text-[13px] text-blood-text">
            {st.error}
          </p>
        )}
      </div>

      {newest && !st.done && (
        <p className="mt-3 truncate text-[13px] text-faint">
          <span className="text-dim">Arriving</span> · @{newest.handle} on {PLATFORM_NAME[newest.platform]}: {newest.text}
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label="Queue for reviewers" className="min-w-0">
          {live.length === 0 ? (
            <p className="rounded-2xl p-6 text-[14px] leading-relaxed text-dim ring-1 ring-line">{st.done ? "No three posts tell the same story, and no post on its own could be shown false." : "A story shows here once three posts tell it, or sooner when one post can already be shown false."}</p>
          ) : (
            <div className="space-y-5">
              <Lane title="Flagged" hint="Most harmful and widest-reaching first" items={flagged} shown={shown?.s.id} onPick={pick} />
              <Lane title="Needs a human" hint="The evidence does not settle it" items={human} shown={shown?.s.id} onPick={pick} />
              {real.length > 0 && (
                <div>
                  <button type="button" aria-expanded={showReal} onClick={() => setShowReal(!showReal)} className="min-h-6 text-[14px] text-dim hover:text-text focus-visible:outline-2 focus-visible:outline-acid">
                    {showReal ? "Hide" : "Show"} {real.length} that {real.length === 1 ? "looks" : "look"} real
                  </button>
                  {showReal && <Lane title="Looks real" items={real} shown={shown?.s.id} onPick={pick} />}
                </div>
              )}
            </div>
          )}
        </section>
        <div ref={cardRef} className="min-w-0 scroll-mt-4">
          {shown && <StoryCard key={shown.s.id} story={shown.s} decided seen={shown.seen} firstT={byId.get(shown.s.postIds[0])?.t ?? null} posts={shown.s.postIds.map((id) => byId.get(id)).filter((p): p is FeedPost => Boolean(p))} spreading={shown.live.spreading} pictures={shown.live.pictures} />}
        </div>
      </div>
    </>
  );
}
