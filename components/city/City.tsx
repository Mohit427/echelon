"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { Platform } from "@/engine/contracts";
import { PLATFORM_NAME } from "@/lib/format";
import { useWarRoom } from "@/lib/warRoom";
import { AgentPanel } from "./AgentPanel";
import { CityFile } from "./CityFile";
import { Phone } from "./Phone";
import { BEATS, ROUNDS } from "./script";
import { useCity } from "./useCity";
import { Viewer } from "./Viewer";

const PLATFORMS: Platform[] = ["chirp", "relay", "reel"];

/** The city, three phones taking turns, and the agent beside them. */
export function City() {
  const { feed, round, beat, playing, results, error, start, toggle, next, restart } = useCity();
  const accounts = useWarRoom((s) => s.accounts);
  const placeholderSrcs = useWarRoom((s) => s.placeholderSrcs);
  const [open, setOpen] = useState<number | null>(null);
  const resume = useRef(false);
  useEffect(() => {
    void start();
  }, [start]);

  if (error) return <p className="p-6 text-[13px] text-blood-text">The city could not run: {error}</p>;
  if (!feed) return <p className="p-6 text-[13px] text-dim">Opening the city…</p>;

  // Reading a post holds the show, so nothing moves on behind you.
  const openRound = (i: number) => {
    resume.current = playing;
    if (playing) toggle();
    setOpen(i);
  };
  const close = () => {
    setOpen(null);
    if (resume.current) toggle();
    resume.current = false;
  };
  const shown = open === null ? undefined : results[open];
  const finished = round === ROUNDS.length - 1 && beat === BEATS.length - 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-4 border-b border-line px-4 py-2">
        <button type="button" onClick={toggle} className="flex items-center gap-1.5 text-[13px] text-text hover:text-acid">
          {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
          {playing ? "Pause" : "Play"}
        </button>
        <button type="button" onClick={next} className="flex items-center gap-1.5 text-[13px] text-dim hover:text-text">
          <SkipForward className="size-3.5" aria-hidden />
          Next
        </button>
        <button type="button" onClick={restart} className="flex items-center gap-1.5 text-[13px] text-dim hover:text-text">
          <RotateCcw className="size-3.5" aria-hidden />
          Restart
        </button>
        <span className="ml-auto font-mono text-[12px] text-dim">
          {finished ? "Done" : `${round + 1} of ${ROUNDS.length} · ${PLATFORM_NAME[ROUNDS[round].platform]}`}
        </span>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto xl:grid-cols-[230px_1fr_330px] xl:overflow-hidden">
        <CityFile sources={feed.sources} />
        <div className="flex h-[75dvh] min-h-0 gap-3 overflow-x-auto p-3 xl:h-auto xl:justify-center">
          {PLATFORMS.map((p) => {
            // The last round that has run on this app stays on its screen.
            let i = round;
            while (i >= 0 && ROUNDS[i].platform !== p) i--;
            const active = i === round;
            return (
              <div key={p} className="flex min-h-0 w-[300px] shrink-0 justify-center xl:w-auto xl:min-w-0 xl:flex-1 xl:shrink">
                <Phone
                  platform={p}
                  round={ROUNDS[i]}
                  result={results[i]}
                  beat={active ? beat : BEATS.length - 1}
                  active={active}
                  accounts={accounts}
                  placeholderSrcs={placeholderSrcs}
                  onOpen={() => openRound(i)}
                />
              </div>
            );
          })}
        </div>
        <AgentPanel />
      </div>
      {shown && <Viewer result={shown} author={accounts.get(shown.post.authorId)} onClose={close} />}
    </div>
  );
}
