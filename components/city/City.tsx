"use client";
import { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { Platform, Post } from "@/engine/contracts";
import { clockIST } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useWarRoom } from "@/lib/warRoom";
import { AgentPanel } from "./AgentPanel";
import { CityFile } from "./CityFile";
import { Phone } from "./Phone";
import { CITY_SPEEDS, useCity } from "./useCity";
import { Viewer } from "./Viewer";

const PLATFORMS: Platform[] = ["chirp", "relay", "reel"];
/** Each phone keeps this many posts on screen. */
const KEEP = 20;

/** The city, three phones, and the agent beside them. */
export function City() {
  const { feed, clock, playing, speed, checks, error, start, toggle, setSpeed, restart } = useCity();
  const accounts = useWarRoom((s) => s.accounts);
  const placeholderSrcs = useWarRoom((s) => s.placeholderSrcs);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    void start();
  }, [start]);

  const posts = useMemo(() => new Map(feed?.posts.map((p) => [p.id, p])), [feed]);
  const lanes = useMemo(() => {
    const out: Record<Platform, Post[]> = { chirp: [], relay: [], reel: [] };
    for (let i = (feed?.posts.length ?? 0) - 1; i >= 0; i--) {
      const p = feed!.posts[i];
      if (out[p.platform].length < KEEP && Date.parse(p.createdAt) <= clock) out[p.platform].push(p);
    }
    return out;
  }, [feed, clock]);

  if (error) return <p className="p-6 text-[13px] text-blood-text">The city could not start: {error}</p>;
  if (!feed) return <p className="p-6 text-[13px] text-dim">Opening the city…</p>;

  const checkOf = (id: string) => checks[feed.index.versionOf[id]];
  const shown = open ? posts.get(open) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-1.5">
        <button type="button" onClick={toggle} className="flex items-center gap-1.5 text-[13px] text-text hover:text-acid">
          {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
          {playing ? "Pause" : "Play"}
        </button>
        <button type="button" onClick={restart} className="flex items-center gap-1.5 text-[13px] text-dim hover:text-text">
          <RotateCcw className="size-3.5" aria-hidden />
          Restart
        </button>
        <div role="group" aria-label="Speed" className="flex gap-1">
          {CITY_SPEEDS.map((s) => (
            <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} className={cn("rounded-sm px-1.5 font-mono text-[11px]", speed === s ? "bg-ink-700 text-acid" : "text-dim hover:text-text")}>
              {s}×
            </button>
          ))}
        </div>
        <span className="ml-auto font-mono text-[12px] text-dim">
          Simulated {clockIST(clock)} · ends {clockIST(feed.simEnd)}
        </span>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto xl:grid-cols-[230px_1fr_340px] xl:overflow-hidden">
        <CityFile sources={feed.sources} />
        <div className="flex h-[70dvh] min-h-0 gap-3 overflow-x-auto p-3 xl:h-auto xl:justify-center">
          {PLATFORMS.map((p) => (
            <div key={p} className="flex min-h-0 w-[280px] shrink-0 justify-center xl:w-auto xl:min-w-0 xl:flex-1 xl:shrink">
              <Phone platform={p} posts={lanes[p]} accounts={accounts} placeholderSrcs={placeholderSrcs} clock={clock} checkOf={checkOf} onOpen={setOpen} />
            </div>
          ))}
        </div>
        <AgentPanel posts={posts} accounts={accounts} onOpen={setOpen} />
      </div>
      {shown && <Viewer key={shown.id} post={shown} posts={posts} author={accounts.get(shown.authorId)} onClose={() => setOpen(null)} />}
    </div>
  );
}
