"use client";
import { useEffect, useMemo, useRef, useState } from "react";

/** Types a label in, one character at a time, once `on` turns true. */
function useTyped(text: string, on: boolean, instant: boolean) {
  const [n, setN] = useState(0);
  const [key, setKey] = useState("");
  const k = `${text}|${on}`;
  if (key !== k) {
    setKey(k);
    setN(on && instant ? text.length : 0);
  }
  useEffect(() => {
    if (!on || instant) return;
    const id = window.setInterval(() => setN((x) => (x >= text.length ? (window.clearInterval(id), x) : x + 1)), 45);
    return () => window.clearInterval(id);
  }, [text, on, instant]);
  return n;
}
import { stratify, tree } from "d3-hierarchy";
import { motion, useReducedMotion } from "motion/react";
import type { MutationLabel, Post } from "@/engine/contracts";
import type { Journey, JourneyStep } from "@/engine/lineage/journey";
import { PlatformMark } from "@/components/platform/PlatformMark";
import { PLATFORM_NAME } from "@/lib/format";
import { PLATFORM_VAR } from "@/lib/story";
import { cn } from "@/lib/utils";

const NODE_W = 176;
const NODE_H = 54;
const COL = NODE_W + 18;
const ROW = 108;
const PAD = 28;

const EDGE_WORD: Record<MutationLabel, string> = {
  crop: "crop",
  recaption: "recaption",
  translation: "translation",
  date_edit: "date edit",
  overlay: "overlay",
  reencode: "re-encode",
  copy: "copy",
};

export function edgeLabel(s: JourneyStep): string | null {
  if (s.via.kind === "change") return s.via.labels.map((l) => EDGE_WORD[l]).join(" + ");
  if (s.via.kind === "jump") return `to ${PLATFORM_NAME[s.platform]}`;
  return null;
}

/** What the absorb animation needs to know about the item that just arrived. */
export interface AbsorbView {
  stepId: string;
  parentStepId: string | null;
  /** 0 arriving, 1 branch grows, 2 counters, 3 verdict pulse, 4 settled. */
  phase: number;
  color: string;
}

function preview(p: Post | undefined) {
  if (!p) return { img: null as string | null, words: "" };
  const m = p.media[0];
  const img = m ? (m.type === "video" ? (m.poster ?? null) : m.type === "image" ? m.src : null) : null;
  const words = p.text.replace(/\s+/g, " ").trim().split(" ").slice(0, 9).join(" ");
  return { img, words };
}

/**
 * The story's version tree: patient zero at the left, every version branching
 * off the one it came from, each edge named by what changed. Laid out with
 * d3-hierarchy; the newest arrival flies in from its parent.
 */
export function VersionTree({
  journey,
  posts,
  until,
  selected,
  onSelect,
  absorb,
  placeholderSrcs,
}: {
  journey: Journey;
  posts: Map<string, Post>;
  /** Simulated time: steps that start later are hidden (replay). */
  until: number | null;
  selected: string | null;
  onSelect: (id: string) => void;
  absorb: AbsorbView | null;
  placeholderSrcs: Set<string>;
}) {
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);

  const layout = useMemo(() => {
    const ids = new Set(journey.steps.map((s) => s.id));
    const steps = journey.steps.map((s) => (s.parent && !ids.has(s.parent) ? { ...s, parent: null } : s));
    const roots = steps.filter((s) => !s.parent);
    // A virtual root keeps d3 happy if lineage ever yields more than one root.
    const data = roots.length > 1 ? [{ id: "__root", parent: null } as unknown as JourneyStep, ...steps.map((s) => (s.parent ? s : { ...s, parent: "__root" }))] : steps;
    const root = stratify<JourneyStep>()
      .id((d) => d.id)
      .parentId((d) => d.parent)(data);
    root.sort((a, b) => a.data.firstT - b.data.firstT);
    // Top-down: patient zero at the top, versions fan out across the (wide) screen.
    tree<JourneyStep>().nodeSize([COL, ROW])(root);
    const nodes = root.descendants().filter((n) => n.data.id !== "__root");
    const minX = Math.min(...nodes.map((n) => n.x!));
    const maxX = Math.max(...nodes.map((n) => n.x!));
    const shift = roots.length > 1 ? ROW : 0;
    const pos = new Map(nodes.map((n) => [n.data.id, { x: PAD + n.x! - minX, y: PAD + n.y! - shift }]));
    const width = PAD * 2 + (maxX - minX) + NODE_W;
    const height = PAD * 2 + Math.max(...nodes.map((n) => n.y! - shift)) + NODE_H;
    return { pos, width, height, steps };
  }, [journey]);

  // Fit the whole tree in view by default; the judge can switch to full size.
  const [fit, setFit] = useState(true);
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBoxSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Width decides; a deep tree may scroll down rather than shrink past readable.
  const fitScale = boxSize.w ? Math.max(0.5, Math.min(1, (boxSize.w - 8) / layout.width, Math.max(0.8, (boxSize.h - 8) / layout.height))) : 1;
  const scale = fit ? fitScale : 1;

  const visible = (s: JourneyStep) => until === null || s.firstT <= until;
  const absorbStep = absorb ? layout.steps.find((s) => s.id === absorb.stepId) : null;
  const absorbLabel = absorbStep ? (edgeLabel(absorbStep) ?? "copy") : "";
  const typed = useTyped(absorbLabel, !!absorb && absorb.phase >= 1, !!reduce);

  // Bring the arriving version into view.
  useEffect(() => {
    if (!absorb || !box.current) return;
    const p = layout.pos.get(absorb.stepId);
    if (!p) return;
    const el = box.current;
    el.scrollTo({ left: Math.max(0, (p.x + NODE_W / 2) * scale - el.clientWidth / 2), top: Math.max(0, (p.y + NODE_H / 2) * scale - el.clientHeight / 2), behavior: reduce ? "auto" : "smooth" });
  }, [absorb?.stepId, layout, reduce, absorb, scale]);

  const edgePath = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const x0 = a.x + NODE_W / 2;
    const y0 = a.y + NODE_H;
    const x1 = b.x + NODE_W / 2;
    const y1 = b.y;
    const my = (y0 + y1) / 2;
    return `M${x0},${y0} C${x0},${my} ${x1},${my} ${x1},${y1}`;
  };

  return (
    <div className="relative h-full">
    <div ref={box} className="h-full overflow-auto overscroll-contain" tabIndex={-1}>
      <div className="relative mx-auto my-0" style={{ width: layout.width * scale, height: layout.height * scale }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: layout.width, height: layout.height, transform: `scale(${scale})` }}>
        <svg className="pointer-events-none absolute inset-0" width={layout.width} height={layout.height} aria-hidden>
          {layout.steps.map((s) => {
            if (!s.parent || !visible(s)) return null;
            const a = layout.pos.get(s.parent);
            const b = layout.pos.get(s.id);
            if (!a || !b) return null;
            const d = edgePath(a, b);
            const isNew = absorb?.stepId === s.id;
            const change = s.via.kind === "change";
            const stroke = isNew && absorb!.phase >= 3 ? absorb!.color : change ? "var(--signal-amber)" : "var(--line-strong)";
            return (
              <g key={s.id}>
                <motion.path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isNew ? 2 : 1.25}
                  strokeDasharray={change || isNew ? undefined : "3 4"}
                  initial={isNew && !reduce ? { pathLength: 0 } : false}
                  animate={{ pathLength: isNew && absorb!.phase < 1 ? 0 : 1 }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  style={isNew && absorb!.phase >= 3 ? { filter: `drop-shadow(0 0 6px ${absorb!.color})` } : undefined}
                />
                {isNew && absorb!.phase === 3 && !reduce && (
                  <circle r="5" fill={absorb!.color} style={{ offsetPath: `path("${d}")`, animation: "verdict-pulse 700ms cubic-bezier(.4,0,.2,1) forwards", filter: `drop-shadow(0 0 8px ${absorb!.color})` }} />
                )}
              </g>
            );
          })}
        </svg>

        {layout.steps.map((s) => {
          if (!s.parent || !visible(s)) return null;
          const label = edgeLabel(s);
          const a = layout.pos.get(s.parent);
          const b = layout.pos.get(s.id);
          if (!a || !b || !label) return null;
          const isNew = absorb?.stepId === s.id;
          const text = isNew ? absorbLabel.slice(0, typed) : label;
          if (isNew && !text) return null;
          return (
            <span
              key={`l-${s.id}`}
              className={cn(
                "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-void px-2 py-0.5 font-mono text-[11px] ring-1",
                s.via.kind === "change" ? "text-amber ring-amber/40" : "text-faint ring-line",
              )}
              style={{ left: b.x + NODE_W / 2, top: b.y - 15 }}
            >
              {text}
              {isNew && typed < absorbLabel.length && <span className="ml-px inline-block w-[0.5ch] animate-pulse bg-current">&nbsp;</span>}
            </span>
          );
        })}

        {layout.steps.map((s) => {
          if (!visible(s)) return null;
          const p = layout.pos.get(s.id)!;
          const first = posts.get(s.firstPostId);
          const { img, words } = preview(first);
          const yours = s.postIds.some((id) => posts.get(id)?.fromJudge);
          const isNew = absorb?.stepId === s.id;
          const parent = isNew && absorb!.parentStepId ? layout.pos.get(absorb!.parentStepId) : null;
          const lit = isNew && absorb!.phase >= 3;
          const isPlaceholder = img ? placeholderSrcs.has(img) : false;
          return (
            <motion.button
              key={s.id}
              type="button"
              onClick={() => onSelect(s.id)}
              aria-pressed={selected === s.id}
              aria-label={`${s.via.kind === "origin" ? "Patient zero" : (edgeLabel(s) ?? "Version")} on ${PLATFORM_NAME[s.platform]}: ${first?.text.slice(0, 120) ?? ""}. ${s.postIds.length} posts.${yours ? " Yours." : ""}`}
              initial={isNew && parent && !reduce ? { x: parent.x - p.x, y: parent.y - p.y, scale: 0.6, opacity: 0 } : until !== null && !reduce ? { opacity: 0, scale: 0.9 } : false}
              animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 210, damping: 24 }}
              className={cn(
                "absolute flex items-center gap-2.5 rounded-xl bg-ink-900 p-1.5 pr-3 text-left ring-1 transition-[box-shadow,background-color] hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid",
                selected === s.id ? "ring-acid" : s.via.kind === "origin" ? "ring-acid/50" : "ring-line-strong",
              )}
              style={{ left: p.x, top: p.y, width: NODE_W, height: NODE_H, ...(lit ? { boxShadow: `0 0 0 2px ${absorb!.color}, 0 0 24px -4px ${absorb!.color}` } : {}) }}
            >
              <span className="relative grid size-[42px] shrink-0 place-items-center overflow-hidden rounded-lg bg-ink-800" style={{ boxShadow: `inset 0 0 0 1px ${PLATFORM_VAR[s.platform]}` }}>
                {img && !isPlaceholder ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
                ) : (
                  <PlatformMark platform={s.platform} size={18} />
                )}
                {img && !isPlaceholder && (
                  <span className="absolute bottom-0.5 right-0.5 grid size-4 place-items-center rounded bg-void/80">
                    <PlatformMark platform={s.platform} size={10} />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[11px] text-faint">
                  {s.via.kind === "origin" ? <span className="text-acid">Patient zero</span> : <span>{PLATFORM_NAME[s.platform]}</span>}
                  <span className="tabular">· {s.postIds.length}</span>
                  {yours && <span className="rounded bg-acid px-1 text-[10px] font-semibold text-void">Yours</span>}
                </span>
                <span lang={first?.lang} className="line-clamp-2 text-[12px] leading-tight text-text">
                  {words}
                </span>
              </span>
            </motion.button>
          );
        })}
      </div>
      </div>
    </div>
      {fitScale < 1 && (
        <button
          type="button"
          onClick={() => setFit(!fit)}
          className="absolute right-3 top-3 rounded-lg bg-ink-900 px-2.5 py-1 font-mono text-[12px] text-dim ring-1 ring-line hover:text-text"
        >
          {fit ? "Full size" : "Fit to view"}
        </button>
      )}
    </div>
  );
}
