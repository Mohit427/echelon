"use client";
import { AnimatePresence, motion } from "motion/react";
import { GitMerge, Radar, Shuffle, TrendingUp } from "lucide-react";
import type { AlertKind } from "@/workers/protocol";
import { useWarRoom } from "@/lib/store";
import { tPlus } from "@/lib/format";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { cn } from "@/lib/utils";

const KIND: Record<AlertKind, { icon: typeof Radar; tone: string; label: string }> = {
  new_narrative: { icon: Radar, tone: "text-cyan", label: "New" },
  hop: { icon: Shuffle, tone: "text-magenta", label: "Hop" },
  surge: { icon: TrendingUp, tone: "text-amber", label: "Surge" },
  merge: { icon: GitMerge, tone: "text-violet-text", label: "Merge" },
};

export function AlertTicker() {
  const alerts = useWarRoom((s) => s.alerts);
  const start = useWarRoom((s) => s.simStart);
  const select = useWarRoom((s) => s.select);
  const reduced = useReducedMotion();

  return (
    <section aria-labelledby="alerts-h" className="flex h-full min-h-0 flex-col">
      <header className="flex items-baseline justify-between px-4 pb-2 pt-3">
        <h2 id="alerts-h" className="font-display text-[15px] font-medium tracking-tight text-text">
          Alerts
        </h2>
        <span className="font-mono text-[11px] text-faint tabular">{alerts.length ? `latest ${tPlus(alerts[0].t, start)}` : "quiet"}</span>
      </header>
      {/* Polite live region: screen readers hear new alerts without being interrupted. */}
      <ol className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-3 pb-3" aria-live="polite" aria-relevant="additions">
        <AnimatePresence initial={false}>
          {alerts.map((a) => {
            const k = KIND[a.kind];
            const Icon = k.icon;
            return (
              <motion.li
                key={a.id}
                initial={reduced ? false : { opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              >
                <button
                  type="button"
                  onClick={() => select(a.narrativeId)}
                  className="group flex w-full gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-ink-800"
                >
                  <Icon className={cn("mt-0.5 size-4 shrink-0", k.tone)} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-text">
                        <span className="sr-only">{k.label}: </span>
                        {a.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] text-faint tabular">{tPlus(a.t, start)}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-dim">{a.detail}</span>
                  </span>
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
        {alerts.length === 0 && <li className="px-2 py-6 text-sm text-dim">No alerts yet. New narratives, platform hops and surges land here.</li>}
      </ol>
    </section>
  );
}
