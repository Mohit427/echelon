"use client";
import { useEffect, useState } from "react";
import { Pause, Play, Radio } from "lucide-react";
import { getEngine } from "@/lib/engineClient";
import { SPEEDS, useClock } from "@/lib/clock";
import { clockIST, nf } from "@/lib/format";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import type { Pulse } from "@/workers/protocol";

/**
 * The core, always visible: what the monitor is watching and what it has seen,
 * as of the playback clock. Counts come from the engine (pulse), never from the UI.
 */
export function StatusLine() {
  const analysis = useWarRoom((s) => s.analysis);
  const phase = useWarRoom((s) => s.phase);
  const { t, playing, speed, play, pause, live, setSpeed } = useClock();
  const [pulse, setPulse] = useState<Pulse | null>(null);

  const at = t ?? analysis?.simEnd ?? null;
  useEffect(() => {
    if (phase !== "ready" || at === null) return;
    let gone = false;
    void getEngine()
      .pulse(at)
      .then((p) => !gone && setPulse(p));
    return () => {
      gone = true;
    };
  }, [phase, at, analysis]);

  if (phase !== "ready" || !analysis || !pulse) {
    return <p className="font-mono text-[12px] text-faint">Starting the monitor…</p>;
  }
  const end = t === null;
  const yours = analysis.stories.filter((s) => s.fromUpload).length;
  return (
    <div className="flex items-center gap-3 font-mono text-[12px] text-dim tabular">
      <span className="flex items-center gap-2" role="status">
        <span className="relative flex size-2" aria-hidden>
          <span className={cn("absolute inset-0 rounded-full bg-acid", playing && "motion-safe:animate-ping")} />
          <span className="relative size-2 rounded-full bg-acid" />
        </span>
        <span>
          Monitoring Chirp · Relay · Reel · {nf.format(pulse.posts)} posts · {pulse.stories} stories{end && yours ? ` + ${yours} yours` : ""} · 5 agents
        </span>
      </span>
      <span className="h-4 w-px bg-line" aria-hidden />
      <span className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => (playing ? pause() : play(analysis.simStart))}
          aria-label={playing ? "Pause the morning" : end ? "Replay the morning from 06:00" : "Play the morning"}
          className="grid size-6 place-items-center rounded text-text hover:bg-ink-800"
        >
          {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
        </button>
        <span className="text-text">{end ? "12:00" : clockIST(t!)}</span>
        {!end && (
          <>
            <button
              type="button"
              onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length])}
              aria-label={`Speed: ${speed} simulated minutes a second. Change speed`}
              className="rounded px-1.5 py-0.5 text-dim ring-1 ring-line hover:text-text"
            >
              {speed} min/s
            </button>
            <button type="button" onClick={live} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-acid hover:bg-ink-800">
              <Radio className="size-3" aria-hidden />
              Jump to now
            </button>
          </>
        )}
      </span>
    </div>
  );
}
