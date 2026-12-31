"use client";
import { CALL_EN } from "@/engine/contracts/call";
import type { FeedStory } from "@/lib/feed";
import { nf } from "@/lib/format";
import { CALL_COLOR } from "@/lib/verdict";
import { cn } from "@/lib/utils";

export function Count({ n, of, label, color, live }: { n: number; of?: number; label: string; color?: string; live?: boolean }) {
  return (
    <p className="flex items-baseline gap-2" aria-live={live ? "off" : undefined}>
      <span className="font-display text-[30px] font-semibold leading-none tabular" style={{ color: color ?? "var(--text)" }}>
        {nf.format(n)}
      </span>
      {of !== undefined && <span className="font-mono text-[13px] text-faint tabular">/ {nf.format(of)}</span>}
      <span className="text-[14px] text-dim">{label}</span>
    </p>
  );
}

export function Lane({ title, hint, items, shown, onPick }: { title: string; hint?: string; items: { s: FeedStory; seen: number; decided: boolean }[]; shown?: string; onPick: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <div>
      <h2 className="mb-2 flex items-baseline gap-2 text-[14px] font-semibold text-text">
        {title} <span className="font-normal text-faint tabular">{items.length}</span>
        {hint && <span className="hidden truncate font-normal text-faint sm:inline">· {hint}</span>}
      </h2>
      <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl ring-1 ring-line">
        {items.map(({ s, seen, decided }) => (
          <li key={s.id} className="queue-in">
            <button
              type="button"
              aria-current={shown === s.id ? "true" : undefined}
              onClick={() => onPick(s.id)}
              className={cn("grid w-full grid-cols-[5.75rem_minmax(0,1fr)] items-baseline gap-3 px-4 py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acid", shown === s.id ? "bg-ink-800" : "hover:bg-ink-900")}
            >
              <span className="text-[14px] font-semibold" style={{ color: decided ? CALL_COLOR[s.call] : "var(--text-dim)" }}>
                {decided ? CALL_EN[s.call] : "Watching"}
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 text-[14px] text-text">{s.claim}</span>
                <span className="mt-0.5 block text-[12px] text-faint tabular">
                  {seen > 0 ? `${seen} ${seen === 1 ? "post" : "posts"}` : s.why}
                  {decided && ` · ${s.kind}`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
