"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { VerdictChip } from "@/components/verdict/VerdictChip";
import { clockIST, nf, PLATFORM_NAME } from "@/lib/format";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import type { StorySummary } from "@/workers/protocol";

/**
 * The morning's stories as a field of floating bubbles, grouped by what the
 * judge decided. Size is the number of posts. Hover reads a story out below,
 * click opens it, the chips at the bottom pick out one group.
 */

type Group = "campaign" | "doctored" | "context" | "unproven" | "authentic";

const GROUPS: { id: Group; label: string; color: string; at: [number, number] }[] = [
  { id: "campaign", label: "Pushed by networks", color: "var(--v-coordinated-campaign)", at: [0.3, 0.17] },
  { id: "doctored", label: "Doctored media", color: "var(--blood-text)", at: [0.7, 0.34] },
  { id: "context", label: "Out of context", color: "var(--v-missing-context)", at: [0.3, 0.52] },
  { id: "unproven", label: "Not proven yet", color: "var(--v-unverified)", at: [0.7, 0.69] },
  { id: "authentic", label: "Checks out", color: "var(--v-likely-authentic)", at: [0.32, 0.86] },
];
const GROUP = Object.fromEntries(GROUPS.map((g) => [g.id, g])) as Record<Group, (typeof GROUPS)[number]>;

function groupOf(s: StorySummary): Group {
  const v = s.verdict;
  if (!v || v.abstained) return "unproven";
  switch (v.label) {
    case "coordinated_campaign":
      return "campaign";
    case "manipulated_media":
    case "synthetic_media":
      return "doctored";
    case "missing_context":
      return "context";
    case "likely_authentic":
      return "authentic";
    default:
      return "unproven";
  }
}

interface Bob {
  s: StorySummary;
  g: Group;
  r: number;
  x: number;
  y: number;
}

/** A small, deterministic relaxation: each bubble is pulled to its group and pushed off its neighbours. */
function layout(stories: StorySummary[], w: number, h: number): Bob[] {
  const maxPosts = Math.max(1, ...stories.map((s) => s.posts));
  const scale = Math.min(1.15, Math.max(0.6, Math.sqrt((w * h) / (340 * 500))));
  const bobs: Bob[] = stories.map((s, i) => {
    const g = groupOf(s);
    const [cx, cy] = GROUP[g].at;
    const r = (9 + 17 * Math.sqrt(s.posts / maxPosts)) * scale;
    const a = i * 2.39996; // golden angle spreads the starting points
    return { s, g, r, x: cx * w + Math.cos(a) * 14, y: cy * h + Math.sin(a) * 14 };
  });
  for (let it = 0; it < 220; it++) {
    for (const b of bobs) {
      const [cx, cy] = GROUP[b.g].at;
      b.x += (cx * w - b.x) * 0.04;
      b.y += (cy * h - b.y) * 0.04;
    }
    for (let i = 0; i < bobs.length; i++) {
      for (let j = i + 1; j < bobs.length; j++) {
        const a = bobs[i];
        const b = bobs[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = a.r + b.r + 7;
        if (d < min) {
          const push = (min - d) / 2;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
        }
      }
    }
    for (const b of bobs) {
      b.x = Math.min(w - b.r - 4, Math.max(b.r + 4, b.x));
      b.y = Math.min(h - b.r - 4, Math.max(b.r + 20, b.y));
    }
  }
  return bobs;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function StoryList() {
  const analysis = useWarRoom((s) => s.analysis);
  const storyId = useWarRoom((s) => s.storyId);
  const openStory = useWarRoom((s) => s.openStory);
  const reduced = useReducedMotion();
  const [fieldRef, { w, h }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const [focusGroup, setFocusGroup] = useState<Group | null>(null);
  const tilt = useRef<HTMLDivElement>(null);

  const stories = useMemo(() => analysis?.stories ?? [], [analysis]);
  const bobs = useMemo(() => (w && h ? layout(stories, w, h) : []), [stories, w, h]);
  // Each group's label sits just above its own cluster.
  const labels = useMemo(() => {
    const out: Partial<Record<Group, { x: number; y: number }>> = {};
    for (const g of GROUPS) {
      const mine = bobs.filter((b) => b.g === g.id);
      if (!mine.length) continue;
      const x = mine.reduce((a, b) => a + b.x, 0) / mine.length;
      const y = Math.min(...mine.map((b) => b.y - b.r));
      out[g.id] = { x: Math.min(w - 74, Math.max(74, x)), y: Math.max(2, y - 18) };
    }
    return out;
  }, [bobs, w]);
  const counts = useMemo(() => {
    const c: Record<Group, number> = { campaign: 0, doctored: 0, context: 0, unproven: 0, authentic: 0 };
    for (const s of stories) c[groupOf(s)]++;
    return c;
  }, [stories]);

  // The field leans a few pixels toward the pointer, so it reads as depth.
  useEffect(() => {
    const el = tilt.current;
    if (!el || reduced) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--px", `${(nx * 10).toFixed(1)}px`);
        el.style.setProperty("--py", `${(ny * 10).toFixed(1)}px`);
      });
    };
    const reset = () => {
      el.style.setProperty("--px", "0px");
      el.style.setProperty("--py", "0px");
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", reset);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", reset);
    };
  }, [reduced]);

  if (!analysis) return null;
  const { chatter, totalPosts } = analysis;
  const feedCount = stories.filter((s) => !s.fromUpload).length;
  const shown = stories.find((s) => s.id === (hover ?? storyId));

  return (
    <nav aria-labelledby="stories-h" className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain">
      <header className="px-5 pb-2 pt-5">
        <h2 id="stories-h" className="font-display text-[18px] font-medium text-text">
          {feedCount} stories
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-dim">
          From {nf.format(totalPosts)} posts. Each bubble is one story, sized by its posts and grouped by the verdict.
        </p>
      </header>

      {/* The field */}
      <div ref={tilt} className="relative min-h-[380px] flex-1 overflow-hidden" style={{ ["--px" as string]: "0px", ["--py" as string]: "0px" }}>
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage: "radial-gradient(circle, color-mix(in oklab, var(--line-strong) 70%, transparent) 1px, transparent 1.4px)",
            backgroundSize: "18px 18px",
            maskImage: "radial-gradient(80% 70% at 50% 50%, #000 40%, transparent 100%)",
          }}
          aria-hidden
        />
        <div ref={fieldRef} className="absolute inset-0 transition-transform duration-300 ease-out [transform:translate(var(--px),var(--py))]">
          {w > 0 && (
            <svg className="pointer-events-none absolute inset-0" width={w} height={h} aria-hidden>
              {bobs.map((b) => {
                const [cx, cy] = GROUP[b.g].at;
                const dim = focusGroup && focusGroup !== b.g;
                return (
                  <line
                    key={b.s.id}
                    x1={cx * w}
                    y1={cy * h}
                    x2={b.x}
                    y2={b.y}
                    stroke={GROUP[b.g].color}
                    strokeOpacity={dim ? 0.04 : 0.18}
                    strokeDasharray="2 4"
                  />
                );
              })}
            </svg>
          )}
          {GROUPS.map((g) =>
            labels[g.id] ? (
              <span
                key={g.id}
                className={cn(
                  "pointer-events-none absolute -translate-x-1/2 whitespace-nowrap font-mono text-[10.5px] uppercase tracking-[0.08em] transition-opacity",
                  focusGroup && focusGroup !== g.id ? "opacity-20" : "opacity-80",
                )}
                style={{ left: labels[g.id]!.x, top: labels[g.id]!.y, color: g.color }}
                aria-hidden
              >
                {g.label} · {counts[g.id]}
              </span>
            ) : null,
          )}
          <ul aria-label="Stories" className="contents">
            {bobs.map((b, i) => {
              const active = b.s.id === storyId;
              const dim = focusGroup && focusGroup !== b.g;
              const color = GROUP[b.g].color;
              return (
                <li key={b.s.id} className="contents">
                  <button
                    type="button"
                    onClick={() => void openStory(b.s.id)}
                    onPointerEnter={() => setHover(b.s.id)}
                    onPointerLeave={() => setHover((h0) => (h0 === b.s.id ? null : h0))}
                    onFocus={() => setHover(b.s.id)}
                    onBlur={() => setHover(null)}
                    aria-current={active ? "true" : undefined}
                    aria-label={`${b.s.claim}. ${b.s.posts} posts. ${GROUP[b.g].label}.`}
                    className={cn("bob group absolute rounded-full outline-none transition-opacity duration-300", dim && "opacity-15")}
                    style={{
                      left: b.x - b.r,
                      top: b.y - b.r,
                      width: b.r * 2,
                      height: b.r * 2,
                      ["--bob-d" as string]: `${5 + (i % 5) * 0.9}s`,
                      ["--bob-delay" as string]: `${-(i * 0.73) % 5}s`,
                      ["--bob-x" as string]: `${((i * 37) % 7) - 3}px`,
                      ["--bob-y" as string]: `${((i * 53) % 9) - 4}px`,
                    }}
                  >
                    {active && <span className="bob-halo absolute inset-[-7px] rounded-full ring-1" style={{ ["--tw-ring-color" as string]: color }} aria-hidden />}
                    <span
                      className={cn(
                        "absolute inset-0 grid place-items-center rounded-full border-[1.5px] font-mono text-[11px] tabular transition-transform duration-200 group-hover:scale-[1.18] group-focus-visible:scale-[1.18]",
                        b.s.fromUpload && "border-dashed",
                      )}
                      style={{
                        borderColor: color,
                        color: "var(--text)",
                        background: `radial-gradient(circle at 35% 30%, color-mix(in oklab, ${color} ${active ? 55 : 30}%, var(--ink-900)), color-mix(in oklab, ${color} 8%, var(--void)))`,
                        boxShadow: `0 0 ${active ? 26 : 14}px -2px color-mix(in oklab, ${color} ${active ? 70 : 40}%, transparent)`,
                      }}
                    >
                      {b.r >= 15 ? b.s.posts : ""}
                    </span>
                    {b.s.fromUpload && (
                      <span className="absolute -right-1 -top-1 rounded bg-acid px-1 font-mono text-[9px] font-semibold leading-[14px] text-void" aria-hidden>
                        YOU
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* The readout: whatever is under the pointer, else the open story. */}
      <div className="mx-3 mb-3 min-h-[118px] rounded-xl bg-ink-900 p-3.5 ring-1 ring-line" aria-live="polite">
        {shown ? (
          <>
            <div className="flex items-center justify-between gap-2">
              {shown.verdict ? <VerdictChip v={shown.verdict} compact /> : <span className="text-[12px] text-faint">Still checking</span>}
              <span className="font-mono text-[11px] text-faint">{shown.fromUpload ? "your upload" : `from ${clockIST(shown.firstT)}`}</span>
            </div>
            <p lang={shown.claimLang} className="mt-1.5 line-clamp-2 text-[14px] leading-snug text-text">
              {shown.claim}
            </p>
            <p className="mt-2 flex items-center gap-2 text-[12px] text-dim tabular">
              {shown.posts} {shown.posts === 1 ? "post" : "posts"}
              <span className="flex items-center gap-1" aria-label={`on ${shown.platforms.map((p) => PLATFORM_NAME[p]).join(", ")}`}>
                {shown.platforms.map((p) => (
                  <PlatformMark key={p} platform={p} size={13} className={PLATFORM_TEXT[p]} />
                ))}
              </span>
              {shown.langs.length > 1 && <span>EN + HI</span>}
              {hover && hover !== storyId && <span className="ml-auto text-[11px] text-acid">click to open</span>}
            </p>
          </>
        ) : (
          <p className="text-[13px] leading-relaxed text-dim">Point at a bubble to read its story. Bigger bubbles have more posts.</p>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 border-t border-line px-3 py-3" role="group" aria-label="Pick out a group">
        {GROUPS.filter((g) => counts[g.id]).map((g) => {
          const on = focusGroup === g.id;
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFocusGroup(on ? null : g.id)}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] ring-1 transition-colors", on ? "bg-ink-800 text-text" : "text-dim ring-line hover:text-text")}
              style={on ? { ["--tw-ring-color" as string]: g.color } : undefined}
            >
              <span className="size-2 rounded-full" style={{ background: g.color }} aria-hidden />
              {g.label}
              <span className="tabular text-faint">{counts[g.id]}</span>
            </button>
          );
        })}
      </div>

      <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-faint">
        Not shown: {chatter.clusters} threads of everyday chatter ({nf.format(chatter.posts)} posts) that name no place or organisation.
      </p>
    </nav>
  );
}
