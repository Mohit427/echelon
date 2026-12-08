"use client";
import { useMemo, useState } from "react";
import type { Account, Lineage, Platform, Post } from "@/engine/contracts";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { PLATFORM_VAR } from "@/lib/story";

const W = 640;
const LANE = 92;
const PAD_X = 16;
const PAD_L = 64;
const ORDER: Platform[] = ["chirp", "relay", "reel"];
const ROWS = 5;

interface Node {
  id: string;
  platform: Platform;
  t: number;
  posts: number;
  x: number;
  y: number;
  suspect: boolean;
}

/**
 * Who spread the story: one dot per account, in a lane per app, placed at the
 * time of its first post. Lines follow the family tree from one account to the
 * next; dashed lines cross to another app. Suspected coordinated accounts carry
 * a ring. Nothing moves on its own: the timeline above sets the moment shown.
 */
export function SpreadMap({
  posts,
  lineage,
  accounts,
  suspects,
  playhead,
}: {
  posts: Post[];
  lineage: Lineage;
  accounts: Map<string, Account>;
  suspects: string[];
  playhead: number | null;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const H = LANE * ORDER.length;

  const { nodes, edges, firstT, span } = useMemo(() => {
    const ts = posts.map((p) => Date.parse(p.createdAt));
    const firstT = Math.min(...ts);
    const span = Math.max(1, Math.max(...ts) - firstT);
    const sus = new Set(suspects);
    const byAuthor = new Map<string, Node>();
    for (const p of posts.slice().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
      const t = Date.parse(p.createdAt);
      const n = byAuthor.get(p.authorId);
      if (n) n.posts++;
      else byAuthor.set(p.authorId, { id: p.authorId, platform: p.platform, t, posts: 1, x: 0, y: 0, suspect: sus.has(p.authorId) });
    }
    // Place each account in its lane; rows cycle so close-in-time dots do not sit on each other.
    const perLane = new Map<Platform, number>();
    for (const n of byAuthor.values()) {
      const k = perLane.get(n.platform) ?? 0;
      perLane.set(n.platform, k + 1);
      const lane = ORDER.indexOf(n.platform);
      n.x = PAD_L + ((n.t - firstT) / span) * (W - PAD_L - PAD_X);
      n.y = lane * LANE + 18 + ((k % ROWS) + 0.5) * ((LANE - 26) / ROWS);
    }
    const authorOf = new Map(posts.map((p) => [p.id, p.authorId]));
    const seen = new Set<string>();
    const edges: { a: Node; b: Node; t: number; cross: boolean }[] = [];
    for (const e of lineage.edges) {
      const a = byAuthor.get(authorOf.get(e.parentId) ?? "");
      const b = byAuthor.get(authorOf.get(e.childId) ?? "");
      if (!a || !b || a === b) continue;
      const key = `${a.id}>${b.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const child = posts.find((p) => p.id === e.childId);
      edges.push({ a, b, t: child ? Date.parse(child.createdAt) : b.t, cross: a.platform !== b.platform });
    }
    return { nodes: [...byAuthor.values()], edges, firstT, span };
  }, [posts, lineage, suspects]);

  const at = playhead ?? Infinity;
  const visible = nodes.filter((n) => n.t <= at);
  const shownSuspects = visible.filter((n) => n.suspect).length;
  const focused = focus ? nodes.find((n) => n.id === focus) : null;
  const acct = focused ? accounts.get(focused.id) : undefined;
  const ageDays = acct ? Math.round((firstT - Date.parse(acct.createdAt)) / 86_400_000) : null;

  return (
    <figure className="m-0">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`${visible.length} accounts across ${ORDER.length} apps; ${shownSuspects} suspected of coordination.`}>
          {ORDER.map((p, i) => (
            <g key={p}>
              <rect x={0} y={i * LANE + 4} width={W} height={LANE - 8} rx={8} fill="var(--ink-800)" />
              <text x={10} y={i * LANE + LANE / 2 + 4} fill="var(--text-faint)" fontSize={11}>
                {PLATFORM_NAME[p]}
              </text>
            </g>
          ))}
          {edges
            .filter((e) => e.t <= at)
            .map((e, i) => {
              const mx = (e.a.x + e.b.x) / 2;
              return (
                <path
                  key={i}
                  d={`M${e.a.x},${e.a.y} C${mx},${e.a.y} ${mx},${e.b.y} ${e.b.x},${e.b.y}`}
                  fill="none"
                  stroke={e.cross ? "var(--line-strong)" : "var(--line)"}
                  strokeWidth={1}
                  strokeDasharray={e.cross ? "3 3" : undefined}
                />
              );
            })}
          {visible.map((n) => {
            const r = Math.min(7, 2.5 + Math.sqrt(n.posts) * 1.4);
            return (
              <g key={n.id} onClick={() => setFocus(n.id === focus ? null : n.id)} className="cursor-pointer">
                {n.suspect && <circle cx={n.x} cy={n.y} r={r + 3.5} fill="none" stroke="var(--v-coordinated-campaign)" strokeWidth={1.5} />}
                <circle cx={n.x} cy={n.y} r={r} fill={PLATFORM_VAR[n.platform]} fillOpacity={n.id === focus ? 1 : 0.75} />
                <title>
                  {accounts.get(n.id)?.handle ?? "Your upload"}, first post {clockIST(n.t)}
                  {n.suspect ? ", suspected coordinated" : ""}
                </title>
              </g>
            );
          })}
          {playhead != null && <line x1={PAD_L + ((playhead - firstT) / span) * (W - PAD_L - PAD_X)} x2={PAD_L + ((playhead - firstT) / span) * (W - PAD_L - PAD_X)} y1={0} y2={H} stroke="var(--acid)" strokeWidth={1} />}
        </svg>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-dim">
        <span className="tabular">
          {visible.length} accounts{playhead != null ? " so far" : ""}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="14" height="14" aria-hidden>
            <circle cx="7" cy="7" r="3" fill="var(--text-dim)" />
            <circle cx="7" cy="7" r="6" fill="none" stroke="var(--v-coordinated-campaign)" strokeWidth="1.5" />
          </svg>
          {suspects.length ? `${shownSuspects} suspected coordinated` : "No account looks coordinated"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t border-dashed border-line-strong" aria-hidden />
          crossed to another app
        </span>
        <span className="text-faint">Select a dot for the account.</span>
      </figcaption>
      {focused && (
        <p className="mt-2 rounded-md bg-ink-800 px-3 py-2 text-[13px] text-text" role="status">
          {acct ? (
            <>
              <span className="font-mono">{acct.handle}</span> on {PLATFORM_NAME[focused.platform]}: {focused.posts} {focused.posts === 1 ? "post" : "posts"} in this story, first at {clockIST(focused.t)}. Account {ageDays === null ? "" : ageDays < 1 ? "created today" : `${ageDays} days old`}, {acct.followers.toLocaleString("en-IN")} followers
              {acct.verified ? ", verified" : ""}.{focused.suspect ? " Flagged by the coordination check." : ""}
            </>
          ) : (
            "This is your upload; it has no account history."
          )}
        </p>
      )}
    </figure>
  );
}
