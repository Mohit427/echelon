"use client";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { MutationLabel, Post } from "@/engine/contracts";
import { PostCard } from "@/components/platform/PostCard";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { getEngine } from "@/lib/engineClient";
import { nf, PLATFORM_NAME, tPlus } from "@/lib/format";
import { useWarRoom } from "@/lib/store";
import { cn } from "@/lib/utils";

const MUTATION_NAME: Record<MutationLabel, string> = {
  crop: "Cropped",
  recaption: "Re-captioned",
  translation: "Translated",
  date_edit: "Date edited",
  overlay: "Overlay added",
  reencode: "Re-encoded",
  copy: "Copied",
};

/** Narrative list when nothing is selected; narrative detail (with lineage) when something is. */
export function NarrativePanel() {
  const selectedId = useWarRoom((s) => s.selectedId);
  return selectedId ? <NarrativeDetail id={selectedId} /> : <NarrativeList />;
}

function NarrativeList() {
  const narratives = useWarRoom((s) => s.narratives);
  const start = useWarRoom((s) => s.simStart);
  const select = useWarRoom((s) => s.select);
  const top = narratives.slice().sort((a, b) => b.spread - a.spread).slice(0, 8);
  return (
    <section aria-labelledby="nl-h" className="flex h-full min-h-0 flex-col">
      <header className="flex items-baseline justify-between px-4 pb-2 pt-3">
        <h2 id="nl-h" className="font-display text-[15px] font-medium tracking-tight text-text">
          Spreading fastest
        </h2>
        <span className="font-mono text-[11px] text-faint">by spread</span>
      </header>
      <ol className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {top.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => select(n.id)}
              className="flex w-full flex-col gap-1 rounded-md px-2 py-2 text-left hover:bg-ink-800"
            >
              <span className="flex items-center gap-2 font-mono text-[11px] tabular">
                <span className="text-cyan">{n.id}</span>
                <span className="text-dim">{nf.format(n.size)} posts</span>
                <span className="text-faint">{n.velocity}/h</span>
                <span className="ml-auto flex gap-1">
                  {n.platforms.map((p) => (
                    <PlatformMark key={p} platform={p} size={12} className={PLATFORM_TEXT[p]} />
                  ))}
                </span>
              </span>
              <span lang={n.claimLang} className="line-clamp-2 text-[13px] leading-snug text-text">
                {n.claim}
              </span>
              <span className="h-0.5 w-full overflow-hidden rounded bg-ink-700" aria-label={`Spread ${Math.round(n.spread * 100)}%`}>
                <span className="block h-full bg-cyan/70" style={{ width: `${n.spread * 100}%` }} />
              </span>
              <span className="sr-only">first seen {tPlus(n.firstSeen, start)}</span>
            </button>
          </li>
        ))}
        {top.length === 0 && <li className="px-2 py-6 text-sm text-dim">No narratives yet.</li>}
      </ol>
    </section>
  );
}

function NarrativeDetail({ id }: { id: string }) {
  const n = useWarRoom((s) => s.selected);
  const start = useWarRoom((s) => s.simStart);
  const now = useWarRoom((s) => s.now);
  const accounts = useWarRoom((s) => s.accounts);
  const placeholders = useWarRoom((s) => s.placeholderSrcs);
  const select = useWarRoom((s) => s.select);
  const [posts, setPosts] = useState<Map<string, Post>>(new Map());

  const mutations = n?.lineage?.edges.filter((e) => !e.labels.every((l) => l === "copy")) ?? [];
  const rootId = n?.lineage?.rootId;
  const wanted = [rootId, ...mutations.slice(0, 6).map((e) => e.childId)].filter(Boolean).join(",");

  useEffect(() => {
    if (!wanted) return;
    let cancel = false;
    getEngine()
      .posts(wanted.split(","))
      .then((ps) => !cancel && setPosts(new Map(ps.map((p) => [p.id, p]))));
    return () => {
      cancel = true;
    };
  }, [wanted]);

  const counts = new Map<MutationLabel, number>();
  for (const e of mutations) for (const l of e.labels) if (l !== "copy") counts.set(l, (counts.get(l) ?? 0) + 1);
  const root = rootId ? posts.get(rootId) : undefined;

  return (
    <section aria-labelledby="nd-h" className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-2 px-3 pb-2 pt-3">
        <button
          type="button"
          onClick={() => select(null)}
          aria-label="Back to narratives"
          className="grid size-7 place-items-center rounded-md text-dim hover:bg-ink-800 hover:text-text"
        >
          <ArrowLeft className="size-4" aria-hidden />
        </button>
        <h2 id="nd-h" className="font-mono text-[13px] text-cyan tabular">
          {id}
        </h2>
        <span className="ml-auto rounded-full px-2 py-0.5 font-mono text-[10.5px] text-dim ring-1 ring-line">
          Verdict not checked yet
        </span>
      </header>

      {!n ? (
        <p className="px-4 py-6 text-sm text-dim">Loading narrative…</p>
      ) : (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
          <p lang={n.canonicalClaim.match(/[ऀ-ॿ]/) ? "hi" : "en"} className="text-[15px] leading-snug text-text">
            {n.canonicalClaim}
          </p>

          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-md bg-line ring-1 ring-line">
            {[
              ["Posts", nf.format(n.memberIds.length)],
              ["Last hour", nf.format(n.velocity)],
              ["First seen", tPlus(Date.parse(n.firstSeen), start)],
            ].map(([k, v]) => (
              <div key={k} className="bg-ink-900 px-2.5 py-2">
                <dt className="text-[11px] text-faint">{k}</dt>
                <dd className="font-mono text-[15px] text-text tabular">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-dim">
            <span className="flex items-center gap-1.5">
              {n.platforms.map((p) => (
                <span key={p} className="flex items-center gap-1">
                  <PlatformMark platform={p} size={13} className={PLATFORM_TEXT[p]} />
                  {PLATFORM_NAME[p]}
                </span>
              ))}
            </span>
            <span>{n.languages.map((l) => (l === "hi" ? "Hindi" : "English")).join(" + ")}</span>
          </div>

          <div>
            <h3 className="mb-2 text-[13px] font-semibold text-text">Patient zero</h3>
            {root ? (
              <div className="rounded-[10px] border border-cyan/30 bg-ink-900 p-3">
                <PostCard post={root} author={accounts.get(root.authorId)} now={now} placeholderSrcs={placeholders} />
              </div>
            ) : (
              <p className="text-sm text-dim">Loading…</p>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-[13px] font-semibold text-text">How it mutated</h3>
            {counts.size === 0 ? (
              <p className="text-[13px] text-dim">Every copy so far matches patient zero.</p>
            ) : (
              <>
                <ul className="mb-3 flex flex-wrap gap-1.5">
                  {[...counts].map(([l, c]) => (
                    <li key={l} className="rounded-full bg-ink-800 px-2.5 py-1 text-[12px] text-text ring-1 ring-line">
                      {MUTATION_NAME[l]} <span className="font-mono text-dim tabular">×{c}</span>
                    </li>
                  ))}
                </ul>
                <ol className="space-y-2">
                  {mutations.slice(0, 6).map((e) => {
                    const p = posts.get(e.childId);
                    return (
                      <li key={e.childId} className="rounded-md bg-ink-900 px-3 py-2 ring-1 ring-line">
                        <p className="flex items-center gap-2 font-mono text-[11px] tabular">
                          <span className="text-faint">{e.parentId}</span>
                          <span className="text-faint" aria-hidden>
                            ›
                          </span>
                          <span className="text-text">{e.childId}</span>
                          <span className={cn("ml-auto", e.explicit ? "text-dim" : "text-violet-text")}>
                            {e.explicit ? "platform link" : "inferred"}
                          </span>
                        </p>
                        <p className="mt-1 text-[12px] text-cyan">{e.labels.map((l) => MUTATION_NAME[l]).join(" · ")}</p>
                        {p && (
                          <p lang={p.lang} className="mt-1 line-clamp-2 text-[12.5px] text-dim">
                            {p.text}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
