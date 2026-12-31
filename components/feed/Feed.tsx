"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, Loader2, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { CALL_EN } from "@/engine/contracts/call";
import { useCaseDrop } from "@/lib/caseDrop";
import { byQueue, fromBatch, loadRecorded, type FeedStory, type Recorded } from "@/lib/feed";
import { PLATFORM_NAME, clockIST, nf } from "@/lib/format";
import { CALL_COLOR } from "@/lib/verdict";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import { StoryCard } from "./StoryCard";

/** The recorded six hours play in 90 seconds at 1×. */
const BASE_RATE = (6 * 3600_000) / 90_000;
const SPEEDS = [1, 4] as const;
const FILE_SAMPLES = [
  { label: "A coordinated campaign", file: "/samples/coordinated-campaign.csv" },
  { label: "Genuine news", file: "/samples/genuine-news.csv" },
];

/**
 * Plug in a feed: posts arrive, stories form, and the queue says which a human should look at
 * first. Opens on the watcher's recorded run of the dev feed; a CSV or JSON export runs through
 * the engine in this browser instead.
 */
export function Feed() {
  const [source, setSource] = useState<"recorded" | "file">("recorded");
  const [rec, setRec] = useState<Recorded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [showReal, setShowReal] = useState(false);
  const [file, setFile] = useState<{ name: string; rows: number; skipped: number; stories: FeedStory[] } | null>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadRecorded().then(
      (r) => {
        setRec(r);
        setClock(r.posts[0]?.t ?? 0);
      },
      (e) => setLoadError((e as Error).message),
    );
  }, []);

  const start = rec?.posts[0]?.t ?? 0;
  const end = rec?.posts[rec.posts.length - 1]?.t ?? 0;
  const done = rec !== null && clock >= end;

  useEffect(() => {
    if (!rec || !playing || source !== "recorded" || done) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      setClock((c) => Math.min(end, c + (now - last) * BASE_RATE * speed));
      last = now;
    }, 100);
    return () => window.clearInterval(id);
  }, [rec, playing, speed, source, done, end]);

  // Posts read so far: the feed is sorted, so the count is the first post still in the future.
  const read = useMemo(() => {
    if (!rec) return 0;
    let lo = 0;
    let hi = rec.posts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rec.posts[mid].t <= clock) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }, [rec, clock]);

  const live = useMemo(() => {
    if (source === "file") return (file?.stories ?? []).map((s) => ({ s, seen: s.postIds.length, decided: true, firstT: null as number | null }));
    if (!rec) return [];
    const seen = new Map<string, { n: number; first: number }>();
    for (let i = 0; i < read; i++) {
      const p = rec.posts[i];
      if (!p.story) continue;
      const v = seen.get(p.story);
      seen.set(p.story, { n: (v?.n ?? 0) + 1, first: v?.first ?? p.t });
    }
    return rec.stories.filter((s) => seen.has(s.id)).map((s) => ({ s, seen: seen.get(s.id)!.n, decided: clock >= s.decideAt, firstT: seen.get(s.id)!.first }));
  }, [source, file, rec, read, clock]);

  const decided = live.filter((x) => x.decided).sort((a, b) => byQueue(a.s, b.s));
  const watching = live.filter((x) => !x.decided).sort((a, b) => b.seen - a.seen);
  const flagged = decided.filter((x) => x.s.call === "fake" || x.s.call === "misleading");
  const human = decided.filter((x) => x.s.call === "needs_human");
  const real = decided.filter((x) => x.s.call === "looks_real");
  // Until the judge picks one, the card follows the top of the queue.
  const shown = live.find((x) => x.s.id === picked) ?? flagged[0] ?? human[0] ?? watching[0] ?? real[0] ?? null;
  const pick = (id: string) => {
    setPicked(id);
    if (window.matchMedia("(max-width: 1023px)").matches) card.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const newest = source === "recorded" && rec && read > 0 ? rec.posts[read - 1] : null;

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-5 pb-16 pt-7 lg:px-8">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] font-semibold leading-tight text-text">Plug in a feed</h1>
            <p className="mt-1 max-w-[62ch] text-[15px] text-dim">Posts arrive, stories form, and the queue says which one a person should look at first.</p>
          </div>
          <div role="tablist" aria-label="Feed source" className="ml-auto flex rounded-xl p-1 ring-1 ring-line">
            {(
              [
                ["recorded", "Recorded run"],
                ["file", "Your file"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={source === id}
                onClick={() => {
                  setSource(id);
                  setPicked(null);
                }}
                className={cn("h-9 rounded-lg px-3.5 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-acid", source === id ? "bg-ink-800 text-text ring-1 ring-line-strong" : "text-dim hover:text-text")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {source === "recorded" ? (
          <RecordedBar rec={rec} error={loadError} read={read} clock={clock} start={start} end={end} playing={playing && !done} speed={speed} counts={{ stories: live.length, flagged: flagged.length, human: human.length }} onPlay={() => (done ? (setClock(start), setPicked(null), setPlaying(true)) : setPlaying(!playing))} onSpeed={setSpeed} onSkip={() => setClock(end)} done={done} />
        ) : (
          <FileBar file={file} onFile={setFile} />
        )}

        {newest && (
          <p className="mt-3 truncate text-[13px] text-faint" aria-live="off">
            <span className="text-dim">Arriving</span> · @{newest.handle} on {PLATFORM_NAME[newest.platform]}: {newest.text}
          </p>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-label="Triage queue" className="min-w-0">
            {live.length === 0 ? (
              <p className="rounded-2xl p-6 text-[14px] leading-relaxed text-dim ring-1 ring-line">
                {source === "recorded" ? "Watching the feed. A story shows here as soon as a post joins one." : "Drop a file above, or try one of the sample files. Its stories show here, most urgent first."}
              </p>
            ) : (
              <div className="space-y-5">
                <Lane title="Flagged" hint="Fake or Misleading, most harmful and widest-reaching first" items={flagged} shown={shown?.s.id} onPick={pick} />
                <Lane title="Needs a human" hint="The evidence does not settle it" items={human} shown={shown?.s.id} onPick={pick} />
                {watching.length > 0 && <Lane title="Watching" hint="No call yet" items={watching} shown={shown?.s.id} onPick={pick} />}
                {real.length > 0 && (
                  <div>
                    <button type="button" aria-expanded={showReal} onClick={() => setShowReal(!showReal)} className="text-[14px] text-dim hover:text-text focus-visible:outline-2 focus-visible:outline-acid">
                      {showReal ? "Hide" : "Show"} {real.length} that {real.length === 1 ? "looks" : "look"} real
                    </button>
                    {showReal && <Lane title="Looks real" items={real} shown={shown?.s.id} onPick={pick} />}
                  </div>
                )}
              </div>
            )}
          </section>
          <div ref={card} className="min-w-0 scroll-mt-4 lg:sticky lg:top-0 lg:self-start">
            {shown && <StoryCard key={shown.s.id} story={shown.s} decided={shown.decided} seen={shown.seen} firstT={shown.firstT} />}
          </div>
        </div>
      </div>
    </main>
  );
}

function RecordedBar(p: {
  rec: Recorded | null;
  error: string | null;
  read: number;
  clock: number;
  start: number;
  end: number;
  playing: boolean;
  done: boolean;
  speed: number;
  counts: { stories: number; flagged: number; human: number };
  onPlay: () => void;
  onSpeed: (s: (typeof SPEEDS)[number]) => void;
  onSkip: () => void;
}) {
  if (p.error) return <p className="mt-6 text-[14px] text-blood-text">The recorded run could not be loaded: {p.error}</p>;
  if (!p.rec) return <p className="mt-6 text-[14px] text-dim">Loading the recorded run…</p>;
  const progress = p.end > p.start ? (p.clock - p.start) / (p.end - p.start) : 1;
  return (
    <div className="mt-6 rounded-2xl bg-ink-900 p-5 ring-1 ring-line">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <Count n={p.read} of={p.rec.posts.length} label="posts read" live />
        <Count n={p.counts.stories} label="stories" />
        <Count n={p.counts.flagged} label="flagged" color={CALL_COLOR.fake} />
        <Count n={p.counts.human} label="need a human" color={CALL_COLOR.needs_human} />
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={p.onPlay} aria-label={p.done ? "Play again" : p.playing ? "Pause" : "Play"} className="grid size-10 place-items-center rounded-lg text-text ring-1 ring-line hover:ring-line-strong focus-visible:outline-2 focus-visible:outline-acid">
            {p.done ? <RotateCcw className="size-4" aria-hidden /> : p.playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          </button>
          {SPEEDS.map((s) => (
            <button key={s} type="button" aria-pressed={p.speed === s} onClick={() => p.onSpeed(s)} className={cn("h-10 rounded-lg px-3 font-mono text-[13px] tabular ring-1 focus-visible:outline-2 focus-visible:outline-acid", p.speed === s ? "text-acid ring-acid/50" : "text-dim ring-line hover:text-text")}>
              {s}×
            </button>
          ))}
          <button type="button" onClick={p.onSkip} disabled={p.done} aria-label="Skip to the end" className="grid size-10 place-items-center rounded-lg text-dim ring-1 ring-line hover:text-text disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-acid">
            <SkipForward className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <span className="font-mono text-[12px] text-dim tabular">{clockIST(p.clock)} IST</span>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-label="Feed time" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-acid" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="font-mono text-[12px] text-faint tabular">{clockIST(p.end)}</span>
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-faint">
        Recorded run of the Marrowick dev feed (fictional town) with the local tools, {new Date(p.rec.recordedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. Six hours replayed in 90 seconds; every call, trace and flag time is the watcher&apos;s own output.
      </p>
    </div>
  );
}

function FileBar({ file, onFile }: { file: { name: string; rows: number; skipped: number; stories: FeedStory[] } | null; onFile: (f: { name: string; rows: number; skipped: number; stories: FeedStory[] }) => void }) {
  const dropBatch = useCaseDrop((s) => s.dropBatch);
  const busy = useWarRoom((s) => s.uploadBusy);
  const lines = useWarRoom((s) => s.uploadLines);
  const error = useWarRoom((s) => s.uploadError);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const run = async (f: File | undefined | null) => {
    if (!f || busy) return;
    const b = await dropBatch(f);
    if (b) onFile({ name: b.name, rows: b.rows, skipped: b.skipped.length, stories: fromBatch(b) });
  };
  const sample = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    await run(new File([blob], url.split("/").pop()!, { type: "text/csv" }));
  };
  return (
    <div
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => (e.preventDefault(), setOver(false), void run(e.dataTransfer.files[0]))}
      className={cn("mt-6 rounded-2xl bg-ink-900 p-5 ring-1 transition-colors", over ? "ring-acid/60" : "ring-line")}
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        {file && !busy ? (
          <>
            <Count n={file.rows} label={`posts read from ${file.name}`} />
            <Count n={file.stories.length} label="stories" />
            <Count n={file.stories.filter((s) => s.call === "fake" || s.call === "misleading").length} label="flagged" color={CALL_COLOR.fake} />
          </>
        ) : (
          <div className="min-w-0">
            <p className="text-[16px] text-text">Drop a CSV or JSON export of posts, up to 500 rows.</p>
            <p className="mt-1 text-[13px] text-dim">Columns: text, account, time, platform; account age, followers and media links help. It is read in this browser and nothing is uploaded.</p>
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept=".csv,text/csv,.json,application/json" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void run(e.target.files?.[0])} />
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-acid px-4 text-[14px] font-semibold text-void hover:brightness-110 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid">
            <FileUp className="size-4" aria-hidden />
            {file ? "Another file" : "Choose a file"}
          </button>
          {FILE_SAMPLES.map((s) => (
            <button key={s.file} type="button" disabled={busy} onClick={() => void sample(s.file)} className="h-10 rounded-lg px-3 text-[14px] text-dim ring-1 ring-line hover:text-text disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-acid">
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {busy && (
        <p className="mt-4 flex items-center gap-2 font-mono text-[12px] text-dim" aria-live="polite">
          <Loader2 className="size-3.5 animate-spin text-acid motion-reduce:animate-none" aria-hidden />
          {lines[lines.length - 1] ?? "Reading the file"}
        </p>
      )}
      {error && !busy && <p className="mt-4 text-[14px] text-blood-text">The file could not be checked: {error}.</p>}
      {file && !busy && file.skipped > 0 && <p className="mt-3 text-[12px] text-faint">{file.skipped} rows were skipped because they could not be read.</p>}
    </div>
  );
}

function Count({ n, of, label, color, live }: { n: number; of?: number; label: string; color?: string; live?: boolean }) {
  return (
    <p className="flex items-baseline gap-2" aria-live={live ? "off" : undefined}>
      <span className="font-display text-[30px] font-semibold leading-none tabular" style={{ color: color ?? "var(--text)" }}>
        {nf.format(n)}
      </span>
      {of !== undefined && <span className="font-mono text-[13px] text-faint tabular">/ {nf.format(of)}</span>}
      <span className="text-[14px] text-dim">{label}</span>
    </p>
  );
}

function Lane({ title, hint, items, shown, onPick }: { title: string; hint?: string; items: { s: FeedStory; seen: number; decided: boolean }[]; shown?: string; onPick: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <div>
      <h2 className="mb-2 flex items-baseline gap-2 text-[14px] font-semibold text-text">
        {title} <span className="font-normal text-faint tabular">{items.length}</span>
        {hint && <span className="hidden truncate font-normal text-faint sm:inline">· {hint}</span>}
      </h2>
      <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl ring-1 ring-line">
        {items.map(({ s, seen, decided }) => (
          <li key={s.id} className="queue-in">
            <button
              type="button"
              aria-current={shown === s.id ? "true" : undefined}
              onClick={() => onPick(s.id)}
              className={cn("grid w-full grid-cols-[5.75rem_minmax(0,1fr)] items-baseline gap-3 px-4 py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acid", shown === s.id ? "bg-ink-800" : "hover:bg-ink-900")}
            >
              <span className="text-[14px] font-semibold" style={{ color: decided ? CALL_COLOR[s.call] : "var(--text-dim)" }}>
                {decided ? CALL_EN[s.call] : "Watching"}
              </span>
              <span className="min-w-0">
                <span className="line-clamp-1 text-[14px] text-text">{s.claim}</span>
                <span className="mt-0.5 block text-[12px] text-faint tabular">
                  {seen > 0 ? `${seen} ${seen === 1 ? "post" : "posts"}` : s.why}
                  {decided && ` · ${s.kind}`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
