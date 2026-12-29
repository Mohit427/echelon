"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { Platform } from "@/engine/contracts";
import type { Journey } from "@/engine/lineage/journey";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { PLATFORM_VAR } from "@/lib/story";
import { pct, VERDICT } from "@/lib/verdict";
import type { StoryTimeline } from "@/workers/protocol";

const W = 600;
const H = 120;
const ORDER: Platform[] = ["chirp", "relay", "reel"];
const REPLAY_MS = 7000;

/**
 * How the story grew, app by app, as a stacked area of cumulative posts.
 * Replay and scrubbing move a playhead that the journey tree follows.
 */
export function SpreadChart({
  journey,
  playhead,
  onPlayhead,
  height = 120,
  timeline,
}: {
  journey: Journey;
  playhead: number | null;
  onPlayhead: (t: number | null) => void;
  height?: number;
  /** The judge replayed through time; draws the verdict line and the spotted and flagged marks. */
  timeline?: StoryTimeline | null;
}) {
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const raf = useRef(0);
  const { series, firstT, lastT } = journey;
  const span = Math.max(1, lastT - firstT);
  const max = Math.max(1, ...series.map((p) => p.chirp + p.relay + p.reel));
  const px = (t: number) => ((t - firstT) / span) * W;
  const py = (v: number) => H - (v / max) * (H - 6);

  // Stacked bands, bottom to top.
  const bands = ORDER.map((platform, k) => {
    const below = (p: (typeof series)[number]) => ORDER.slice(0, k).reduce((acc, q) => acc + p[q], 0);
    const top = series.map((p) => `${px(p.t).toFixed(1)},${py(below(p) + p[platform]).toFixed(1)}`);
    const bottom = series
      .slice()
      .reverse()
      .map((p) => `${px(p.t).toFixed(1)},${py(below(p)).toFixed(1)}`);
    return { platform, area: `M${top.join(" L")} L${bottom.join(" L")} Z`, line: `M${top.join(" L")}` };
  });

  useEffect(() => {
    if (!playing) return;
    const from = playhead != null && playhead < lastT ? playhead : firstT;
    const t0 = performance.now() - ((from - firstT) / span) * REPLAY_MS;
    const frame = (now: number) => {
      const k = Math.min(1, (now - t0) / REPLAY_MS);
      onPlayhead(firstT + k * span);
      if (k < 1) raf.current = requestAnimationFrame(frame);
      else setPlaying(false);
    };
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
    // Only (re)start when play is toggled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const at = playhead ?? lastT;
  const nowPoint = series.reduce((acc, p) => (p.t <= at ? p : acc), series[0]);
  const total = nowPoint.chirp + nowPoint.relay + nowPoint.reel;
  const apps = ORDER.filter((p) => nowPoint[p] > 0);
  const pts = timeline?.points ?? [];
  const judged = pts.reduce<(typeof pts)[number] | null>((acc, p) => (p.t <= at ? p : acc), null);
  const verdictLine = pts.length > 1 ? `M${pts.map((p) => `${px(p.t).toFixed(1)},${(H - p.misleading * (H - 6)).toFixed(1)}`).join(" L")}` : null;
  const mins = (t: number) => `${Math.round((t - firstT) / 60_000)} min after the first post`;
  const flagColor = timeline?.flaggedLabel ? VERDICT[timeline.flaggedLabel].color : "var(--text)";

  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setPlaying(false);
    onPlayhead(firstT + k * span);
  };

  const replay = () => {
    if (reduced) {
      onPlayhead(null);
      return;
    }
    if (playing) setPlaying(false);
    else {
      if (playhead == null || playhead >= lastT) onPlayhead(firstT);
      setPlaying(true);
    }
  };

  return (
    <figure className="m-0">
      <div className="mb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={replay}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-acid px-3.5 text-[13px] font-semibold text-void transition-[filter] hover:brightness-110"
        >
          {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5 fill-void" aria-hidden />}
          {playing ? "Pause" : reduced ? "Show all" : playhead == null || playhead >= lastT ? "Replay the spread" : "Resume"}
        </button>
        {playhead != null && (
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              onPlayhead(null);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] text-dim ring-1 ring-line hover:text-text"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Show all
          </button>
        )}
        <p className="ml-auto text-[13px] text-dim tabular" aria-live="polite">
          <span className="font-mono text-text">{clockIST(at)}</span>
          {"  "}
          {total} {total === 1 ? "post" : "posts"} on {apps.map((p) => PLATFORM_NAME[p]).join(", ") || "no app yet"}
        </p>
      </div>

      <div
        className="relative cursor-ew-resize touch-none select-none"
        style={{ height }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && scrub(e)}
        role="slider"
        tabIndex={0}
        aria-label="Story timeline"
        aria-valuemin={firstT}
        aria-valuemax={lastT}
        aria-valuenow={at}
        aria-valuetext={`${clockIST(at)}, ${total} posts`}
        onKeyDown={(e) => {
          const stepMs = span / 40;
          if (e.key === "ArrowRight") onPlayhead(Math.min(lastT, at + stepMs));
          else if (e.key === "ArrowLeft") onPlayhead(Math.max(firstT, at - stepMs));
          else if (e.key === "End" || e.key === "Escape") onPlayhead(null);
          else if (e.key === "Home") onPlayhead(firstT);
          else return;
          e.preventDefault();
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          {[0.5, 1].map((k) => (
            <line key={k} x1={0} x2={W} y1={py(max * k)} y2={py(max * k)} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
          {bands.map((b) => (
            <g key={b.platform}>
              <path d={b.area} fill={PLATFORM_VAR[b.platform]} fillOpacity={0.16} />
              <path d={b.line} fill="none" stroke={PLATFORM_VAR[b.platform]} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {verdictLine && <path d={verdictLine} fill="none" stroke="var(--text)" strokeWidth={1.25} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
          {timeline?.spottedT != null && (
            <line x1={px(timeline.spottedT)} x2={px(timeline.spottedT)} y1={0} y2={H} stroke="var(--text-dim)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          )}
          {timeline?.flaggedT != null && (
            <line x1={px(timeline.flaggedT)} x2={px(timeline.flaggedT)} y1={0} y2={H} stroke={flagColor} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          )}
          {playhead != null && (
            <rect x={px(playhead)} y={0} width={Math.max(0, W - px(playhead))} height={H} fill="var(--void)" fillOpacity={0.72} />
          )}
          {playhead != null && (
            <line x1={px(playhead)} x2={px(playhead)} y1={0} y2={H} stroke="var(--acid)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        <span className="pointer-events-none absolute right-0 top-0 -translate-y-1/2 font-mono text-[11px] text-faint tabular">{max}</span>
      </div>
      <figcaption className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-faint tabular">
        <span>{clockIST(firstT)}</span>
        <span className="flex gap-3 font-sans text-[12px]">
          {ORDER.filter((p) => journey.platformFirst.some((x) => x.platform === p)).map((p) => (
            <span key={p} className="inline-flex items-center gap-1.5 text-dim">
              <span className="h-[3px] w-3 rounded-full" style={{ background: PLATFORM_VAR[p] }} aria-hidden />
              {PLATFORM_NAME[p]}
            </span>
          ))}
        </span>
        <span>{clockIST(lastT)}</span>
      </figcaption>
      {timeline && (
        <div className="mt-3 grid gap-1 text-[13px] text-dim sm:grid-cols-[1fr_auto] sm:gap-4">
          <p>
            <span className="mr-1.5 inline-block w-4 border-t border-dashed border-text align-middle" aria-hidden />
            Chance it misleads, judged with only the posts that existed then.{" "}
            {timeline.spottedT != null && <>Spotted as a story at <span className="text-text tabular">{mins(timeline.spottedT)}</span>. </>}
            {timeline.flaggedT != null && timeline.flaggedLabel ? (
              <>
                First flagged at{" "}
                <span className="font-medium tabular" style={{ color: flagColor }}>
                  {mins(timeline.flaggedT)}
                </span>{" "}
                as {VERDICT[timeline.flaggedLabel].en.toLowerCase()}.
              </>
            ) : (
              "Never flagged: the judge did not call it misleading at any point."
            )}
          </p>
          <p className="tabular" aria-live="polite">
            {judged ? (
              <>
                At this moment: <span style={{ color: judged.abstained ? "var(--v-unverified)" : VERDICT[judged.label].color }}>{judged.abstained ? "abstains" : VERDICT[judged.label].en}</span>, {pct(judged.misleading)}
              </>
            ) : (
              "Too few posts to judge yet"
            )}
          </p>
        </div>
      )}
    </figure>
  );
}
