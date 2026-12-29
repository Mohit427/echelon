"use client";
import { useEffect, useState } from "react";
import { PlatformMark } from "@/components/platform/PlatformMark";
import { getEngine } from "@/lib/engineClient";
import { PLATFORM_NAME } from "@/lib/format";
import { useWarRoom } from "@/lib/warRoom";
import type { CoverageView } from "@/workers/protocol";

const nf = new Intl.NumberFormat("en-IN");
const pct = (x: number) => `${Math.round(x * 100)}%`;
const TYPES = [
  ["text", "text"],
  ["image", "images"],
  ["video", "videos"],
  ["audio", "voice notes"],
  ["forward", "forwards"],
] as const;

function minutes(m: number) {
  if (m < 1) return "under a minute";
  const r = Math.round(m);
  return r < 60 ? `${r} min` : `${Math.floor(r / 60)} h ${r % 60} min`;
}

/**
 * The watch loop's coverage: what it read, per app and per kind of post, how much went through
 * the checks, and how fast stories were flagged. Every number is counted by the engine.
 */
export function Coverage() {
  const analysis = useWarRoom((s) => s.analysis);
  const [c, setC] = useState<CoverageView | null>(null);

  // Time to flag is measured story by story in the background; poll until it is complete.
  useEffect(() => {
    if (!analysis) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const v = await getEngine().coverage();
      if (gone) return;
      setC(v);
      if (v && v.flagProgress.measured < v.flagProgress.total) timer = setTimeout(poll, 1500);
    };
    void poll();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [analysis]);

  if (!c) return null;
  const { counts, summary } = c;
  const total = counts.seen || 1;
  const measuring = c.flagProgress.measured < c.flagProgress.total;

  return (
    <section aria-labelledby="coverage-h" className="mt-[min(3rem,5vh)] border-t border-line pt-6">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="coverage-h" className="font-display text-[17px] font-medium text-text">
          What Echelon read this morning
        </h2>
        <p className="text-[13px] text-dim">
          {c.source}, {c.stepMinutes} simulated minutes per read.
        </p>
      </div>

      <div className="mt-5 grid gap-x-10 gap-y-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* By app, then by kind of post */}
        <div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={(["chirp", "relay", "reel"] as const).map((p) => `${PLATFORM_NAME[p]} ${counts.byPlatform[p]}`).join(", ")}>
            {(["chirp", "relay", "reel"] as const).map((p) => (
              <span key={p} style={{ width: `${(counts.byPlatform[p] / total) * 100}%`, background: `var(--p-${p})` }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-dim">
            {(["chirp", "relay", "reel"] as const).map((p) => (
              <li key={p} className="inline-flex items-center gap-1.5">
                <PlatformMark platform={p} size={14} className="shrink-0" />
                <span style={{ color: `var(--p-${p})` }}>{PLATFORM_NAME[p]}</span>
                <span className="font-mono tabular text-text">{nf.format(counts.byPlatform[p])}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] leading-relaxed text-dim">
            {TYPES.filter(([k]) => counts.byType[k] > 0)
              .map(([k, word]) => `${nf.format(counts.byType[k])} ${word}`)
              .join(" · ")}
          </p>
        </div>

        {/* The ledger */}
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 text-[13px]">
          <dt className="text-dim">Posts read, each once</dt>
          <dd className="text-right font-mono tabular text-text">
            {nf.format(counts.seen)}
            {counts.backlog > 0 && <span className="text-faint"> · {nf.format(counts.backlog)} waiting</span>}
          </dd>

          <dt className="text-dim">Screened: fingerprints, names, placed in a story or chatter</dt>
          <dd className="text-right font-mono tabular text-text">{pct(summary.screenedShare)}</dd>

          <dt className="text-dim">In a story the agents verified</dt>
          <dd className="text-right font-mono tabular text-text">{pct(summary.deepShare)}</dd>

          <dt className="text-dim">
            Stories flagged, and how long after their first post
            {measuring && (
              <span className="block text-faint" role="status">
                Measuring: {c.flagProgress.measured} of {c.flagProgress.total} stories replayed
              </span>
            )}
          </dt>
          <dd className="text-right font-mono tabular text-text">
            {summary.flagged}
            {summary.medianMinutesToFlag !== null && <span className="text-dim"> · median {minutes(summary.medianMinutesToFlag)}</span>}
          </dd>

          <dt className="text-dim">
            Flagged before anyone reported it
            {!summary.beforeReport && <span className="block text-faint">This feed records no report times to compare against.</span>}
          </dt>
          <dd className="text-right">
            {summary.beforeReport ? (
              <span className="font-mono tabular text-text">
                {summary.beforeReport.flaggedFirst} of {summary.beforeReport.withReportTime}
              </span>
            ) : (
              <span className="text-faint">Not measured</span>
            )}
          </dd>

          {c.drops > 0 && (
            <>
              <dt className="text-dim">Your drops, checked as they arrived</dt>
              <dd className="text-right font-mono tabular text-text">{nf.format(c.drops)}</dd>
            </>
          )}
        </dl>
      </div>
    </section>
  );
}
