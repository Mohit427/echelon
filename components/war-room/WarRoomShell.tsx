"use client";
import { useSimulation } from "@/lib/useSimulation";
import { useWarRoom } from "@/lib/store";
import { AlertTicker } from "./AlertTicker";
import { Constellation } from "./Constellation";
import { FeedStream } from "./FeedStream";
import { NarrativePanel } from "./NarrativePanel";
import { TopBar } from "./TopBar";

function Boot() {
  const boot = useWarRoom((s) => s.boot);
  const error = useWarRoom((s) => s.error);
  const last = boot[boot.length - 1];
  const pct = Math.round((last?.progress ?? 0) * 100);
  return (
    <div className="grid h-full place-items-center">
      <div className="w-[min(420px,90vw)]">
        <p className="font-display text-2xl font-semibold tracking-[0.06em]">ECHELON</p>
        <div className="mt-4 h-px w-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Loading engine">
          <div className="h-px bg-cyan transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
        <ol className="mt-3 space-y-0.5 font-mono text-[12px] text-dim" aria-live="polite">
          {boot.map((b, i) => (
            <li key={i} className={i === boot.length - 1 ? "text-text" : undefined}>
              <span className="text-faint tabular">{String(Math.round(b.progress * 100)).padStart(3, " ")}% </span>
              {b.line}
            </li>
          ))}
        </ol>
        {error && (
          <p role="alert" className="mt-4 text-sm text-blood-text">
            The engine could not start: {error}. Reload the page to try again.
          </p>
        )}
      </div>
    </div>
  );
}

export function WarRoomShell() {
  useSimulation();
  const phase = useWarRoom((s) => s.phase);

  if (phase !== "ready") return <Boot />;

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar />
      <main className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(320px,1fr)_auto] lg:grid-cols-[minmax(300px,24rem)_1fr_minmax(280px,22rem)] lg:grid-rows-1">
        <div className="order-2 hidden min-h-0 border-r border-line lg:order-none lg:flex lg:flex-col">
          <FeedStream />
        </div>
        <div className="relative min-h-0">
          <h1 className="sr-only">Echelon War Room: live narratives</h1>
          <Constellation />
          <Legend />
        </div>
        <div className="grid min-h-0 grid-rows-[minmax(0,1.5fr)_minmax(0,1fr)] border-t border-line lg:border-l lg:border-t-0">
          <div className="min-h-0 border-b border-line">
            <NarrativePanel />
          </div>
          <AlertTicker />
        </div>
      </main>
    </div>
  );
}

function Legend() {
  return (
    <div className="pointer-events-none absolute bottom-3 left-4 flex items-center gap-4 text-[11px] text-dim">
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full border border-pending bg-pending/25" aria-hidden />
        narrative, sized by posts
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-0.5 w-4 rounded bg-chirp" aria-hidden />
        <span className="h-0.5 w-4 rounded bg-relay" aria-hidden />
        <span className="h-0.5 w-4 rounded bg-reel" aria-hidden />
        ring: Chirp · Relay · Reel share
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full border border-cyan shadow-[0_0_8px_var(--neon-cyan)]" aria-hidden />
        receiving posts
      </span>
    </div>
  );
}
