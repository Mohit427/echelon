"use client";
import Link from "next/link";
import { Pause, Play, RotateCcw } from "lucide-react";
import ShinyText from "@/components/reactbits/ShinyText";
import { SPEEDS, useWarRoom } from "@/lib/store";
import { clockIST, nf, tPlus } from "@/lib/format";
import { replay } from "@/lib/useSimulation";
import { cn } from "@/lib/utils";

export function TopBar() {
  const { now, simStart, simEnd, playing, speed, done, narratives, candidates, setPlaying, setSpeed } = useWarRoom();
  const progress = simEnd > simStart ? (now - simStart) / (simEnd - simStart) : 0;

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-6 border-b border-line bg-void/90 px-4 backdrop-blur-sm">
      <Link href="/" className="font-display text-[19px] font-semibold tracking-[0.06em] text-text">
        ECHELON
      </Link>

      <div className="flex items-center gap-2" aria-live="off">
        <span className={cn("size-2 rounded-full", playing && !done ? "bg-cyan shadow-[0_0_10px_var(--neon-cyan)]" : "bg-pending")} aria-hidden />
        {playing && !done ? (
          <ShinyText text="LIVE" color="#00b8cc" shineColor="#e9fdff" speed={2.4} className="font-mono text-[12px] font-semibold tracking-[0.18em]" />
        ) : (
          <span className="font-mono text-[12px] font-semibold tracking-[0.18em] text-dim">{done ? "REPLAY END" : "PAUSED"}</span>
        )}
      </div>

      <div className="flex items-baseline gap-2 font-mono tabular">
        <span className="text-[15px] text-text">{tPlus(now, simStart)}</span>
        <span className="text-[12px] text-faint">{clockIST(now)} IST · simulated</span>
      </div>

      <div className="ml-auto flex items-center gap-5">
        <dl className="hidden items-baseline gap-4 font-mono text-[12px] tabular lg:flex">
          <div className="flex gap-1.5">
            <dt className="text-faint">narratives</dt>
            <dd className="text-text">{nf.format(narratives.length)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-faint">candidates</dt>
            <dd className="text-dim">{nf.format(candidates)}</dd>
          </div>
        </dl>

        <div role="group" aria-label="Playback speed" className="flex items-center rounded-md bg-ink-800 p-0.5 ring-1 ring-line">
          {done ? (
            <button
              type="button"
              onClick={() => replay()}
              className="flex h-7 items-center gap-1.5 rounded px-2.5 text-[12px] font-medium text-cyan hover:bg-ink-700"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Replay
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPlaying(!playing)}
              aria-label={playing ? "Pause" : "Play"}
              className="grid h-7 w-8 place-items-center rounded text-text hover:bg-ink-700"
            >
              {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
            </button>
          )}
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s && playing}
              onClick={() => setSpeed(s)}
              className={cn(
                "h-7 min-w-9 rounded px-2 font-mono text-[12px] tabular transition-colors",
                speed === s && playing ? "bg-cyan/15 text-cyan" : "text-dim hover:bg-ink-700 hover:text-text",
              )}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      {/* Replay progress: a hairline along the bar's bottom edge. */}
      <div className="absolute inset-x-0 -bottom-px h-px" aria-hidden>
        <div className="h-full bg-cyan/70" style={{ width: `${progress * 100}%` }} />
      </div>
    </header>
  );
}
