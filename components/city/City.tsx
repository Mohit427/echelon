"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { Platform } from "@/engine/contracts";
import { PLATFORM_NAME } from "@/lib/format";
import { useWarRoom } from "@/lib/warRoom";
import { AgentPanel } from "./AgentPanel";
import { CityFile } from "./CityFile";
import { Phone } from "./Phone";
import { BEATS, ROUNDS } from "./script";
import { useCity } from "./useCity";
import { useSet } from "./useSet";
import { Viewer } from "./Viewer";
import "./city.css";

const PLATFORMS: Platform[] = ["chirp", "relay", "reel"];

/** The city, three phones taking turns, and the agent beside them. */
export function City() {
  const { feed, round, beat, playing, results, error, start, toggle, next, restart } = useCity();
  const accounts = useWarRoom((s) => s.accounts);
  const placeholderSrcs = useWarRoom((s) => s.placeholderSrcs);
  const [open, setOpen] = useState<number | null>(null);
  const resume = useRef(false);
  const set = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const active = PLATFORMS.indexOf(ROUNDS[round].platform);
  const live = useSet(set, row, { round, beat, active, playing, call: results[round]?.check.call }, !!feed);
  // Without the 3D set the phones stand in a row, which a narrow screen scrolls: bring the one in use into view.
  useEffect(() => {
    const el = row.current?.children[active] as HTMLElement | undefined;
    if (!live && el) row.current!.scrollTo({ left: el.offsetLeft - (row.current!.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [active, live, feed]);
  useEffect(() => {
    void start();
  }, [start]);

  if (error) return <p role="alert" className="m-auto max-w-[46ch] p-6 text-center text-[15px] text-text">The city could not start. Reload the page to try again. <span className="text-dim">({error})</span></p>;
  if (!feed) return <p role="status" className="m-auto flex items-center gap-3 p-6 text-[16px] text-text"><Loader2 className="size-5 animate-spin text-acid motion-reduce:animate-none" aria-hidden /> Setting up the city and its phones…</p>;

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
        <button type="button" onClick={toggle} className="flex min-h-8 items-center gap-1.5 text-[13px] text-text hover:text-acid">
          {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
          {playing ? "Pause" : "Play"}
        </button>
        <button type="button" onClick={next} className="flex min-h-8 items-center gap-1.5 text-[13px] text-dim hover:text-text">
          <SkipForward className="size-3.5" aria-hidden />
          Next
        </button>
        <button type="button" onClick={restart} className="flex min-h-8 items-center gap-1.5 text-[13px] text-dim hover:text-text">
          <RotateCcw className="size-3.5" aria-hidden />
          Restart
        </button>
        <span className="ml-auto font-mono text-[12px] text-dim">
          {finished ? "Done" : `${round + 1} of ${ROUNDS.length} · ${PLATFORM_NAME[ROUNDS[round].platform]}`}
        </span>
      </div>
      <div ref={set} data-live={live || undefined} className="city-set grid min-h-0 flex-1 grid-cols-1 overflow-y-auto xl:grid-cols-[230px_1fr_330px] xl:overflow-hidden">
        <CityFile sources={feed.sources} />
        <div ref={row} className="city-row">
          {PLATFORMS.map((p) => {
            // The last round that has run on this app stays on its screen.
            let i = round;
            while (i >= 0 && ROUNDS[i].platform !== p) i--;
            const active = i === round;
            return (
              <Phone
                key={p}
                platform={p}
                round={ROUNDS[i]}
                upNext={ROUNDS.find((r, k) => k > round && r.platform === p)?.topic}
                result={results[i]}
                beat={active ? beat : BEATS.length - 1}
                active={active}
                accounts={accounts}
                placeholderSrcs={placeholderSrcs}
                onOpen={() => openRound(i)}
              />
            );
          })}
        </div>
        <AgentPanel />
      </div>
      {shown && <Viewer result={shown} author={accounts.get(shown.post.authorId)} onClose={close} />}
    </div>
  );
}
