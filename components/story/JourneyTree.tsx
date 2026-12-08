"use client";
import type { Post } from "@/engine/contracts";
import type { Journey, JourneyStep } from "@/engine/lineage/journey";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { PLATFORM_VAR, readingOrder, stepTitle } from "@/lib/story";
import { cn } from "@/lib/utils";

const LANE = 16;

function viaClass(step: JourneyStep) {
  if (step.via.kind === "origin") return "text-acid";
  if (step.via.kind === "change") return "text-amber";
  return "text-text";
}

/**
 * A story's family tree, read top to bottom: patient zero first, then every jump
 * to another app and every change to the content, each under the step it came from.
 */
export function JourneyTree({
  journey,
  posts,
  selected,
  onSelect,
  playhead,
  rowHeight = 64,
  maxRows,
}: {
  journey: Journey;
  posts: Map<string, Post>;
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** Steps that start after the playhead are dimmed. */
  playhead?: number | null;
  rowHeight?: number;
  maxRows?: number;
}) {
  const rows = readingOrder(journey).slice(0, maxRows);
  const index = new Map(rows.map((s, i) => [s.id, i]));
  const maxDepth = Math.min(8, Math.max(0, ...rows.map((s) => s.depth)));
  const laneW = (maxDepth + 1) * LANE + 4;
  const x = (s: JourneyStep) => Math.min(s.depth, 8) * LANE + LANE / 2;
  const y = (i: number) => i * rowHeight + rowHeight / 2;
  const seen = (s: JourneyStep) => playhead == null || s.firstT <= playhead;

  return (
    <div className="relative" role="list" aria-label="Story journey, oldest first">
      <svg
        className="pointer-events-none absolute left-[64px] top-0"
        width={laneW}
        height={rows.length * rowHeight}
        aria-hidden
      >
        {rows.map((s, i) => {
          if (!s.parent || !index.has(s.parent)) return null;
          const p = rows[index.get(s.parent)!];
          const pi = index.get(s.parent)!;
          const x0 = x(p);
          const x1 = x(s);
          const y0 = y(pi) + 6;
          const y1 = y(i);
          const r = Math.min(8, Math.abs(x1 - x0), y1 - y0);
          const d = x1 === x0 ? `M${x0},${y0} V${y1 - 6}` : `M${x0},${y0} V${y1 - r} Q${x0},${y1} ${x0 + r},${y1} H${x1 - 6}`;
          return (
            <path
              key={s.id}
              d={d}
              fill="none"
              stroke={s.via.kind === "change" ? "var(--signal-amber)" : "var(--line-strong)"}
              strokeOpacity={seen(s) ? (s.via.kind === "change" ? 0.55 : 1) : 0.25}
              strokeWidth={1.25}
              strokeDasharray={s.via.kind === "jump" ? "3 3" : undefined}
            />
          );
        })}
        {rows.map((s, i) => (
          <g key={s.id} opacity={seen(s) ? 1 : 0.25}>
            {s.via.kind === "origin" && <circle cx={x(s)} cy={y(i)} r={9} fill="var(--acid-glow)" />}
            <circle
              cx={x(s)}
              cy={y(i)}
              r={s.via.kind === "origin" ? 5.5 : 4.5}
              fill={PLATFORM_VAR[s.platform]}
              stroke="var(--void)"
              strokeWidth={2}
            />
          </g>
        ))}
      </svg>

      {rows.map((s) => {
        const first = posts.get(s.firstPostId);
        const isSel = selected === s.id;
        const Tag = onSelect ? "button" : "div";
        return (
          <div role="listitem" key={s.id}>
            <Tag
              {...(onSelect ? { type: "button" as const, onClick: () => onSelect(s.id), "aria-pressed": isSel } : {})}
              style={{ height: rowHeight }}
              className={cn(
                "group grid w-full grid-cols-[64px_auto_1fr] items-center rounded-lg text-left transition-[background-color,opacity] duration-200",
                onSelect && "hover:bg-ink-800/70",
                isSel && "bg-ink-800 ring-1 ring-acid/45 hover:bg-ink-800",
                !seen(s) && "opacity-40",
              )}
            >
              <time dateTime={new Date(s.firstT).toISOString()} className="pl-3 font-mono text-[12px] text-faint tabular">
                {clockIST(s.firstT)}
              </time>
              <span style={{ width: laneW }} aria-hidden />
              <span className="min-w-0 pr-3">
                <span className="flex items-baseline gap-2">
                  <span className={cn("truncate text-[13.5px] font-semibold", viaClass(s))}>{stepTitle(s)}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[12px] text-dim tabular">
                    <PlatformMark platform={s.platform} size={13} className={PLATFORM_TEXT[s.platform]} />
                    <span className="sr-only">{PLATFORM_NAME[s.platform]},</span>
                    {s.postIds.length} {s.postIds.length === 1 ? "post" : "posts"}
                  </span>
                </span>
                {first && (
                  <span lang={first.lang} className="mt-0.5 block truncate text-[13px] text-dim">
                    {first.text}
                  </span>
                )}
              </span>
            </Tag>
          </div>
        );
      })}
    </div>
  );
}
