"use client";
import { useEffect, useRef } from "react";
import type { Account, Post } from "@/engine/contracts";
import type { RouterEvent } from "@/engine/router/router";
import { clockIST } from "@/lib/format";
import { AGENT } from "@/lib/verdict";
import { CallTag, Evidence } from "./verdict";
import { useCity } from "./useCity";

/** One line per thing the agents actually did. */
function lineOf(e: RouterEvent): string | null {
  switch (e.type) {
    case "start":
      return AGENT[e.agent].title;
    case "log":
      return /fact-check/i.test(e.line) ? null : `  ${e.line}`;
    case "step":
      return `  ${e.step.tool}: ${e.step.output}`;
    default:
      return null;
  }
}

export function AgentPanel({ posts, accounts, onOpen }: { posts: Map<string, Post>; accounts: Map<string, Account>; onOpen(postId: string): void }) {
  const { active, waiting, checks, finished, stories } = useCity();
  const log = useRef<HTMLOListElement>(null);
  const lines = active ? active.check.events.slice(0, active.shown).map(lineOf).filter((l): l is string => l !== null) : [];
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [lines.length]);

  const done = active !== null && active.shown >= active.check.events.length;
  const version = active?.job.version;
  const post = version ? posts.get(version.id) : undefined;
  const original = version ? posts.get(stories.get(version.storyId)!.postIds[0]) : undefined;
  const flags = finished.filter((id) => checks[id].call === "fake" || checks[id].call === "misleading");
  const held = finished.filter((id) => checks[id].call === "needs_human");

  const list = (ids: string[]) => (
    <ul className="space-y-1">
      {ids.map((id) => (
        <li key={id}>
          <button type="button" onClick={() => onOpen(id)} className="flex w-full items-start gap-2 rounded-sm p-1 text-left hover:bg-ink-900">
            <CallTag call={checks[id].call} />
            <span className="line-clamp-2 text-[12px] leading-snug text-dim">{posts.get(id)?.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <aside aria-label="Agent" className="flex min-h-0 flex-col gap-3 overflow-y-auto border-line p-3 xl:border-l">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-[15px] font-semibold text-text">Agent</h2>
        <span className="font-mono text-[11px] text-dim">
          {finished.length} versions checked · {waiting} waiting
        </span>
      </div>

      {!active || !post ? (
        <p className="text-[12.5px] text-dim">Watching the three feeds. A story is opened once three posts carry it.</p>
      ) : (
        <div className="space-y-2 rounded-md border border-line bg-ink-900 p-3">
          <button type="button" onClick={() => onOpen(post.id)} className="block w-full text-left">
            <p className="font-mono text-[10.5px] text-faint">
              {done ? "Checked" : "Checking"} · @{accounts.get(post.authorId)?.handle} · first seen {clockIST(version!.t)}
              {version!.changes.length ? ` · changed: ${version!.changes.join(", ").replaceAll("_", " ")}` : ""}
            </p>
            <p lang={post.lang} className="mt-0.5 line-clamp-2 text-[13px] text-text">
              {post.text}
            </p>
          </button>
          {done ? (
            <Evidence check={active.check} at={active.job.at} post={post} original={original} />
          ) : (
            <ol ref={log} aria-live="polite" className="max-h-56 overflow-y-auto font-mono text-[11px] leading-relaxed text-dim">
              {lines.map((l, i) => (
                <li key={i} className={l.startsWith("  ") ? "whitespace-pre-wrap" : "mt-1 text-acid"}>
                  {l}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {flags.length > 0 && (
        <div>
          <h3 className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.1em] text-faint">Flagged · {flags.length}</h3>
          {list(flags)}
        </div>
      )}
      {held.length > 0 && (
        <details>
          <summary className="mb-1 cursor-pointer font-mono text-[10.5px] uppercase tracking-[0.1em] text-faint">Held for a person · {held.length}</summary>
          {list(held)}
        </details>
      )}
    </aside>
  );
}
