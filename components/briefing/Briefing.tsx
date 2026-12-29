"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, ImagePlus, LayoutDashboard } from "lucide-react";
import { Sparks } from "@/components/fx/Sparks";
import { HowChecked } from "@/components/shell/HowChecked";
import { Coverage } from "@/components/briefing/Coverage";
import { WarRoomShell } from "@/components/war-room/WarRoomShell";
import { useClock } from "@/lib/clock";
import { getEngine } from "@/lib/engineClient";
import { clockIST } from "@/lib/format";
import { VERDICT } from "@/lib/verdict";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import type { Briefing as BriefingData, StoryTimeline } from "@/workers/protocol";

const BUCKET = 5 * 60_000;

/** The first page as a morning briefing: three sentences first, the raw data one click away. */
export function Briefing() {
  const analysis = useWarRoom((s) => s.analysis);
  const t = useClock((s) => s.t);
  const reduce = useReducedMotion();
  const [data, setData] = useState(false);
  const [brief, setBrief] = useState<BriefingData | null>(null);
  const [timelines, setTimelines] = useState<Record<string, StoryTimeline | null>>({});
  const [hover, setHover] = useState<string | null>(null);

  const now = t ?? analysis?.simEnd ?? 0;
  const bucket = Math.floor(now / BUCKET);

  // The sentences are rebuilt from engine output as the playback clock moves (every five simulated minutes).
  useEffect(() => {
    if (!analysis) return;
    let gone = false;
    void getEngine()
      .briefing(Math.min(analysis.simEnd, (bucket + 1) * BUCKET))
      .then((b) => !gone && setBrief(b));
    return () => {
      gone = true;
    };
  }, [analysis, bucket]);

  const feed = useMemo(() => (analysis?.stories ?? []).filter((s) => !s.fromUpload), [analysis]);
  useEffect(() => {
    let gone = false;
    void Promise.all(feed.map((s) => getEngine().timeline(s.id).then((tl) => [s.id, tl] as const))).then((all) => !gone && setTimelines(Object.fromEntries(all)));
    return () => {
      gone = true;
    };
  }, [feed]);

  if (!analysis) return null;
  if (data) {
    return (
      <div className="relative flex min-h-0 flex-1 flex-col">
        <button type="button" onClick={() => setData(false)} className="absolute bottom-4 left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-ink-800 px-4 py-2 text-[13px] text-text shadow-2xl ring-1 ring-line-strong hover:bg-ink-700">
          <ArrowLeft className="size-4" aria-hidden />
          Back to the briefing
        </button>
        <Sparks>
          <WarRoomShell />
        </Sparks>
      </div>
    );
  }

  const { simStart, simEnd } = analysis;
  const x = (tt: number) => ((tt - simStart) / (simEnd - simStart)) * 100;
  const labelAt = (id: string) => {
    const s = feed.find((f) => f.id === id)!;
    const tl = timelines[id];
    const pt = tl ? [...tl.points].reverse().find((p) => p.t <= now) : null;
    if (t === null || !pt) return s.verdict ? (s.verdict.abstained ? "unverified" : s.verdict.label) : null;
    return pt.abstained ? "unverified" : pt.label;
  };
  const dots = feed
    .map((s) => ({ s, at: timelines[s.id]?.spottedT ?? s.firstT }))
    .filter((d) => d.at <= now)
    .sort((a, b) => a.at - b.at);
  const hovered = dots.find((d) => d.s.id === hover);

  return (
    <main className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto my-auto flex w-full max-w-[1040px] flex-col px-6 py-8">
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-dim">
          <span className="font-mono text-faint">Morning briefing · Updated {clockIST(brief?.asOf ?? now)}</span>
          <span className="ml-auto flex gap-2">
            <Link href="/case" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-acid ring-1 ring-acid/50 hover:bg-acid/10">
              <ImagePlus className="size-4" aria-hidden />
              Check evidence
            </Link>
          </span>
        </div>

        {/* The hero: three sentences */}
        <ol className="mt-6 space-y-[min(1.75rem,3.5vh)]" aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false}>
            {(brief?.sentences ?? []).map((s, i) => {
              const color = s.label ? VERDICT[s.label].color : "var(--text-dim)";
              const body = (
                <>
                  <span className="mr-3 inline-block size-2.5 -translate-y-1 rounded-full align-middle" style={{ background: color, boxShadow: `0 0 12px ${color}` }} aria-hidden />
                  <span className="decoration-2 underline-offset-[10px] group-hover:underline" style={{ textDecorationColor: color }}>
                    {s.text}
                  </span>
                </>
              );
              return (
                <motion.li
                  key={s.text}
                  initial={reduce ? false : { opacity: 0, y: 10, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={reduce ? undefined : { opacity: 0, filter: "blur(4px)" }}
                  transition={{ duration: 0.5, delay: i * 0.06 }}
                  className={cn("font-display font-medium leading-[1.25] text-text", i === 2 ? "text-[clamp(1.05rem,min(1.7vw,3vh),1.5rem)] text-dim" : "text-[clamp(1.25rem,min(2.5vw,4.6vh),2.2rem)]")}
                  style={{ borderBottom: `1px solid color-mix(in oklab, ${color} 35%, transparent)`, paddingBottom: "0.6rem" }}
                >
                  <Link href={s.storyId ? `/case/${s.storyId}` : "/case"} className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid">
                    {body}
                  </Link>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
        {!brief && (
          <p className="mt-8 font-display text-[clamp(1.2rem,2vw,1.6rem)] text-faint" role="status">
            <span className="motion-safe:animate-pulse">Writing the briefing from the morning&apos;s checks…</span>
          </p>
        )}
        {brief && brief.sentences[0]?.storyId && (
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={`/case/${brief.sentences[0].storyId}`} className="inline-flex items-center gap-1.5 rounded-lg bg-acid px-3 py-1.5 text-[13px] font-semibold text-void hover:brightness-110">
              Open the top story
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <HowChecked storyId={brief.sentences[0].storyId} />
          </div>
        )}

        {/* The morning's shape: every story as a dot on a time axis */}
        <figure className="mt-[min(3rem,6vh)]">
          <figcaption className="sr-only">Stories this morning by the time Echelon spotted them, coloured by verdict</figcaption>
          <div className="relative h-16" onMouseLeave={() => setHover(null)}>
            <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" aria-hidden />
            {t !== null && <div className="absolute top-1 bottom-1 w-px bg-acid/70" style={{ left: `${x(now)}%` }} aria-hidden />}
            {dots.map(({ s, at }, i) => {
              const l = labelAt(s.id);
              const color = l ? VERDICT[l].color : "var(--pending)";
              const size = 8 + Math.min(14, Math.sqrt(s.posts) * 1.3);
              return (
                <Link
                  key={s.id}
                  href={`/case/${s.id}`}
                  onMouseEnter={() => setHover(s.id)}
                  onFocus={() => setHover(s.id)}
                  aria-label={`${clockIST(at)}: ${s.claim}. ${l ? VERDICT[l].en : "Still checking"}.`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid"
                  style={{ left: `${x(at)}%`, top: `${50 + (i % 2 ? 14 : -14) * (dots.length > 10 ? 1 : 0)}%`, width: size, height: size, background: color, boxShadow: `0 0 10px ${color}` }}
                />
              );
            })}
            {hovered && (
              <p className="pointer-events-none absolute -top-9 max-w-[360px] -translate-x-1/2 truncate rounded-lg bg-ink-800 px-3 py-1.5 text-[13px] text-text ring-1 ring-line-strong" style={{ left: `${Math.min(85, Math.max(15, x(hovered.at)))}%` }}>
                <span className="mr-2 font-mono text-faint">{clockIST(hovered.at)}</span>
                {hovered.s.claim}
              </p>
            )}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[11px] text-faint tabular" aria-hidden>
            {[0, 1, 2, 3, 4, 5, 6].map((h) => (
              <span key={h}>{clockIST(simStart + h * 3_600_000)}</span>
            ))}
          </div>
        </figure>

        <Coverage />

        <div className="mt-[min(3rem,5vh)] flex justify-center">
          <button type="button" onClick={() => setData(true)} className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] text-dim ring-1 ring-line hover:text-text">
            <LayoutDashboard className="size-4" aria-hidden />
            Show all data
          </button>
        </div>
      </div>
    </main>
  );
}
