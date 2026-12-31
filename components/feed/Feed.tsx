"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { byQueue, loadRecorded, type Recorded } from "@/lib/feed";
import { PLATFORM_NAME, clockIST } from "@/lib/format";
import { CALL_COLOR } from "@/lib/verdict";
import { cn } from "@/lib/utils";
import { LiveFeed } from "./LiveFeed";
import { Count, Lane } from "./parts";
import { StoryCard } from "./StoryCard";

/** The recorded six hours play in 90 seconds at 1×. */
const BASE_RATE = (6 * 3600_000) / 90_000;
const SPEEDS = [1, 4] as const;
/**
 * Point the watcher at a feed: posts arrive, stories form, and the queue says which a human should
 * look at first. "Your feed" runs the watcher here, in this browser; "Recorded run" replays its run on
 * the dev feed, which used the local tools for pictures, video and voice.
 */
export function Feed() {
  const [source, setSource] = useState<"live" | "recorded">("live");
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-5 pb-16 pt-7 lg:px-8">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] font-semibold leading-tight text-text">Watch a feed</h1>
            <p className="mt-1 max-w-[62ch] text-[15px] text-dim">Posts arrive, stories form, and the queue says which one a person should look at first.</p>
          </div>
          <div role="tablist" aria-label="Feed source" className="ml-auto flex rounded-xl p-1 ring-1 ring-line">
            {(
              [
                ["live", "Your feed"],
                ["recorded", "Recorded run"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={source === id}
                onClick={() => setSource(id)}
                className={cn("h-9 rounded-lg px-3.5 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-acid", source === id ? "bg-ink-800 text-text ring-1 ring-line-strong" : "text-dim hover:text-text")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {/* Hidden, not removed: a feed keeps being watched while the recorded run is open. */}
        <div hidden={source !== "live"}>
          <LiveFeed />
        </div>
        {source === "recorded" && <RecordedFeed />}
      </div>
    </main>
  );
}

function RecordedFeed() {
  const [rec, setRec] = useState<Recorded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [showReal, setShowReal] = useState(false);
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
    if (!rec || !playing || done) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      setClock((c) => Math.min(end, c + (now - last) * BASE_RATE * speed));
      last = now;
    }, 100);
    return () => window.clearInterval(id);
  }, [rec, playing, speed, done, end]);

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
    if (!rec) return [];
    const seen = new Map<string, { n: number; first: number }>();
    for (let i = 0; i < read; i++) {
      const p = rec.posts[i];
      if (!p.story) continue;
      const v = seen.get(p.story);
      seen.set(p.story, { n: (v?.n ?? 0) + 1, first: v?.first ?? p.t });
    }
    return rec.stories.filter((s) => seen.has(s.id)).map((s) => ({ s, seen: seen.get(s.id)!.n, decided: clock >= s.decideAt, firstT: seen.get(s.id)!.first }));
  }, [rec, read, clock]);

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
  const newest = rec && read > 0 ? rec.posts[read - 1] : null;

  return (
    <>
        <RecordedBar rec={rec} error={loadError} read={read} clock={clock} start={start} end={end} playing={playing && !done} speed={speed} counts={{ stories: live.length, flagged: flagged.length, human: human.length }} onPlay={() => (done ? (setClock(start), setPicked(null), setPlaying(true)) : setPlaying(!playing))} onSpeed={setSpeed} onSkip={() => setClock(end)} done={done} />

        {newest && (
          <p className="mt-3 truncate text-[13px] text-faint" aria-live="off">
            <span className="text-dim">Arriving</span> · @{newest.handle} on {PLATFORM_NAME[newest.platform]}: {newest.text}
          </p>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-label="Triage queue" className="min-w-0">
            {live.length === 0 ? (
              <p className="rounded-2xl p-6 text-[14px] leading-relaxed text-dim ring-1 ring-line">
                Watching the feed. A story shows here as soon as a post joins one.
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
    </>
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
