"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { forceCollide, forceX, forceY } from "d3-force";
import type { ForceGraphMethods, NodeObject, LinkObject } from "react-force-graph-2d";
import type { Platform } from "@/engine/contracts";
import type { NarrativeSummary } from "@/engine/runtime/engine";
import { useWarRoom } from "@/lib/store";
import { useReducedMotion } from "@/lib/useReducedMotion";

type FG = typeof import("react-force-graph-2d").default;

interface Node extends NodeObject {
  id: string;
  size: number;
  r: number;
  platformCounts: Record<Platform, number>;
  entities: string[];
  claim: string;
  lastJoin: number;
}
type Link = LinkObject<Node> & { source: string | Node; target: string | Node };

const PLATFORMS: Platform[] = ["chirp", "relay", "reel"];
const FLIGHT_MS = 650;
const radius = (size: number) => 3.5 + Math.sqrt(size) * 1.9;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

function cssVar(name: string, fallback: string) {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Stable 0..1 from a string, so a post's spark always leaves from the same height. */
function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

export function Constellation() {
  const narratives = useWarRoom((s) => s.narratives);
  const selectedId = useWarRoom((s) => s.selectedId);
  const select = useWarRoom((s) => s.select);
  const reduced = useReducedMotion();
  const wrapRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<ForceGraphMethods<Node, Link> | undefined>(undefined);
  const [Graph, setGraph] = useState<FG | null>(null);
  const [dims, setDims] = useState({ w: 600, h: 400 });
  const [hover, setHover] = useState<{ id: string; size: number; claim: string } | null>(null);
  // force-graph needs the same node objects across renders (it writes x/y/vx/vy onto them),
  // so they live in one stable container that is reconciled, not recreated, per tick.
  const [store] = useState(() => ({ nodes: new Map<string, Node>() }));
  const lastFit = useRef(0);

  const colors = useMemo(
    () => ({
      pending: cssVar("--pending", "#6f7699"),
      cyan: cssVar("--neon-cyan", "#00e5ff"),
      text: cssVar("--text", "#edeffb"),
      dim: cssVar("--text-dim", "#9aa0bf"),
      line: cssVar("--line", "#262a40"),
      void: cssVar("--void", "#07070c"),
      chirp: cssVar("--p-chirp", "#7cc8ff"),
      relay: cssVar("--p-relay", "#9ee6c4"),
      reel: cssVar("--p-reel", "#ffa3c9"),
      mono: cssVar("--font-data", "monospace"),
    }),
    // Read once after mount; tokens are static.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [Graph],
  );

  useEffect(() => {
    import("react-force-graph-2d").then((m) => setGraph(() => m.default));
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setDims({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reconcile summaries into persistent node objects (in an effect, where mutation belongs);
  // publish a new graphData only when membership changes, so the layout never restarts.
  const [graphData, setGraphData] = useState<{ nodes: Node[]; links: Link[] }>({ nodes: [], links: [] });
  useEffect(() => {
    const map = store.nodes;
    const live = new Set(narratives.map((n) => n.id));
    let changed = false;
    for (const id of [...map.keys()])
      if (!live.has(id)) {
        map.delete(id);
        changed = true;
      }
    for (const n of narratives) {
      const existing = map.get(n.id);
      if (existing) {
        update(existing, n);
      } else {
        // New narratives are born near the centre, with a little scatter.
        const a = hash01(n.id) * Math.PI * 2;
        map.set(n.id, { ...base(n), x: Math.cos(a) * 30, y: Math.sin(a) * 30 });
        changed = true;
      }
    }
    if (!changed) return;
    const list = [...map.values()];
    const links: Link[] = [];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++)
        if (list[i].entities.some((e) => list[j].entities.includes(e) && e !== "place:velmora"))
          links.push({ source: list[i].id, target: list[j].id });
    // Syncing with force-graph's mutable node store; fires only when membership changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGraphData({ nodes: list, links });
  }, [narratives, store]);

  // Configure forces once the graph exists.
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    fg.d3Force("charge")?.strength(-38);
    fg.d3Force("link")?.distance(60).strength(0.04);
    fg.d3Force("collide", forceCollide<Node>((n) => n.r + 6).strength(0.9));
    fg.d3Force("x", forceX(0).strength(0.045));
    fg.d3Force("y", forceY(0).strength(0.06));
  }, [Graph]);

  // Re-frame smoothly as the constellation grows, not on every tick.
  useEffect(() => {
    const count = graphData.nodes.length;
    if (!fgRef.current || count === 0 || Math.abs(count - lastFit.current) < 4) return;
    lastFit.current = count;
    // Fit, but never magnify a sparse sky: a few nodes should look like a few nodes.
    const t = setTimeout(() => {
      const fg = fgRef.current;
      if (!fg) return;
      fg.zoomToFit(reduced ? 0 : 700, 64);
      setTimeout(() => {
        if (fg.zoom() > 1.6) fg.zoom(1.6, reduced ? 0 : 400);
      }, reduced ? 0 : 720);
    }, 400);
    return () => clearTimeout(t);
  }, [graphData, reduced]);

  // Feed pulses into nodes (for glow) every render.
  const pulses = useWarRoom((s) => s.pulses);
  useEffect(() => {
    for (const p of pulses) {
      const n = store.nodes.get(p.narrativeId);
      if (n) n.lastJoin = Math.max(n.lastJoin, p.at + (reduced ? 0 : FLIGHT_MS));
    }
  }, [pulses, reduced, store]);

  const paintNode = (node: Node, ctx: CanvasRenderingContext2D, scale: number) => {
    const { x = 0, y = 0, r } = node;
    const now = performance.now();
    const heat = Math.max(0, 1 - (now - node.lastJoin) / 900);
    const isSel = node.id === selectedId;
    const isHover = node.id === hover?.id;

    // Glow only while the node is receiving posts.
    if (heat > 0) {
      ctx.save();
      ctx.shadowColor = colors.cyan;
      ctx.shadowBlur = 12 * heat;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = colors.void;
      ctx.fill();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = mix(colors.pending, colors.void, 0.22 + heat * 0.3);
    ctx.fill();
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = heat > 0.05 ? colors.cyan : colors.pending;
    ctx.stroke();

    // Platform mix as an outer ring of arcs.
    const total = PLATFORMS.reduce((a, p) => a + node.platformCounts[p], 0) || 1;
    let a0 = -Math.PI / 2;
    const ringR = r + 2.6;
    ctx.lineWidth = Math.max(1.6, 2.2 / Math.sqrt(scale));
    ctx.lineCap = "butt";
    for (const p of PLATFORMS) {
      const frac = node.platformCounts[p] / total;
      if (!frac) continue;
      const a1 = a0 + frac * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x, y, ringR, a0 + 0.04, a1 - 0.04);
      ctx.strokeStyle = colors[p];
      ctx.stroke();
      a0 = a1;
    }

    if (isSel) {
      ctx.beginPath();
      ctx.setLineDash([3 / scale, 3 / scale]);
      ctx.arc(x, y, ringR + 4, 0, Math.PI * 2);
      ctx.strokeStyle = colors.cyan;
      ctx.lineWidth = 1.2 / scale;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Labels for the big, the selected and the hovered; small nodes stay quiet.
    if (node.size >= 24 || isSel || isHover) {
      const fs = 10.5 / scale;
      ctx.font = `500 ${fs}px ${colors.mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = isSel || isHover ? colors.text : colors.dim;
      ctx.fillText(`${node.id} · ${node.size}`, x, y + ringR + 4 / scale);
    }
  };

  const paintFlights = (ctx: CanvasRenderingContext2D, scale: number) => {
    if (reduced || !fgRef.current) return;
    const now = performance.now();
    const fg = fgRef.current;
    for (const p of useWarRoom.getState().pulses) {
      const t = (now - p.at) / FLIGHT_MS;
      if (t < 0 || t > 1) continue;
      const n = store.nodes.get(p.narrativeId);
      if (!n || n.x === undefined || n.y === undefined) continue;
      // Sparks leave from the feed side (left edge) at a stable height per post.
      const start = fg.screen2GraphCoords(0, dims.h * (0.15 + 0.7 * hash01(p.id)));
      const e = easeOut(t);
      const cx = start.x + (n.x - start.x) * e;
      const cy = start.y + (n.y - start.y) * e - Math.sin(Math.PI * e) * 24 / scale;
      const tail = easeOut(Math.max(0, t - 0.12));
      const tx = start.x + (n.x - start.x) * tail;
      const ty = start.y + (n.y - start.y) * tail - Math.sin(Math.PI * tail) * 24 / scale;
      const color = colors[p.platform];
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(cx, cy);
      ctx.strokeStyle = withAlpha(color, 0.55);
      ctx.lineWidth = 1.4 / scale;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2 / scale, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  };

  const hovered = hover;

  return (
    <div ref={wrapRef} className="grid-floor relative h-full min-h-0 w-full overflow-hidden">
      {Graph && (
        <Graph
          ref={fgRef}
          width={dims.w}
          height={dims.h}
          graphData={graphData}
          backgroundColor="rgba(0,0,0,0)"
          nodeId="id"
          nodeVal={(n: Node) => n.r}
          nodeRelSize={1}
          nodeLabel={() => ""}
          nodeCanvasObject={(n: Node, ctx: CanvasRenderingContext2D, s: number) => paintNode(n, ctx, s)}
          nodePointerAreaPaint={(n: Node, color: string, ctx: CanvasRenderingContext2D) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(n.x ?? 0, n.y ?? 0, n.r + 6, 0, Math.PI * 2);
            ctx.fill();
          }}
          linkColor={() => colors.line}
          linkWidth={0.6}
          onRenderFramePost={(ctx: CanvasRenderingContext2D, s: number) => paintFlights(ctx, s)}
          autoPauseRedraw={false}
          cooldownTicks={reduced ? 60 : Infinity}
          d3AlphaDecay={reduced ? 0.08 : 0.02}
          d3VelocityDecay={0.35}
          enableNodeDrag={false}
          minZoom={0.4}
          maxZoom={2.2}
          onNodeHover={(n: Node | null) => setHover(n ? { id: n.id, size: n.size, claim: n.claim } : null)}
          onNodeClick={(n: Node) => select(n.id)}
          onBackgroundClick={() => select(null)}
          showPointerCursor={(o: unknown) => Boolean(o)}
        />
      )}
      {hovered && (
        <div
          role="tooltip"
          className="pointer-events-none absolute left-4 top-4 max-w-sm rounded-md bg-ink-800/95 px-3 py-2 ring-1 ring-line"
        >
          <p className="font-mono text-[11px] text-cyan tabular">
            {hovered.id} · {hovered.size} posts
          </p>
          <p className="mt-0.5 line-clamp-2 text-[13px] text-text">{hovered.claim}</p>
        </div>
      )}
      {graphData.nodes.length === 0 && (
        <p className="absolute inset-0 grid place-items-center text-sm text-dim">
          Narratives appear here once three posts tell the same story.
        </p>
      )}
    </div>
  );
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
/** Linear mix of two hex colours: t = weight of `a`. */
function mix(a: string, b: string, t: number) {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return `rgb(${Math.round(r1 * t + r2 * (1 - t))}, ${Math.round(g1 * t + g2 * (1 - t))}, ${Math.round(b1 * t + b2 * (1 - t))})`;
}
function withAlpha(hex: string, alpha: number) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function base(n: NarrativeSummary): Node {
  return {
    id: n.id,
    size: n.size,
    r: radius(n.size),
    platformCounts: n.platformCounts,
    entities: n.entities,
    claim: n.claim,
    lastJoin: 0,
  };
}

function update(node: Node, n: NarrativeSummary) {
  node.size = n.size;
  node.r = radius(n.size);
  node.platformCounts = n.platformCounts;
  node.entities = n.entities;
  node.claim = n.claim;
}
