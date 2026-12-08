"use client";
import { Check, ChevronRight } from "lucide-react";
import { GlyphField } from "@/components/fx/Backdrops";
import { Decrypt } from "@/components/fx/Decrypt";
import { useWarRoom } from "@/lib/warRoom";

/**
 * The War Room's boot screen: the engine reading the morning in a worker, shown
 * as it happens. Every log line is a real step the engine reported, with the
 * time it started; nothing here is staged.
 */
export function Boot() {
  const progress = useWarRoom((s) => s.progress);
  const log = useWarRoom((s) => s.bootLog);
  const error = useWarRoom((s) => s.error);
  const pct = Math.round(progress.progress * 100);
  return (
    <div className="relative isolate grid min-h-0 flex-1 place-items-center overflow-hidden px-6">
      <GlyphField className="absolute inset-0 -z-10 opacity-100" />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(38%_48%_at_50%_50%,var(--void)_30%,transparent_100%)]" aria-hidden />
      <section aria-labelledby="boot-h" className="w-full max-w-[560px] rounded-2xl bg-void/85 p-7 ring-1 ring-line-strong shadow-[0_40px_120px_-30px_color-mix(in_oklab,var(--acid)_30%,transparent)] backdrop-blur-md">
        <div className="flex items-baseline justify-between gap-4">
          <h1 id="boot-h" className="font-display text-[24px] font-medium text-text">
            <Decrypt text="Reading this morning's posts" speed={26} />
          </h1>
          <span className="font-mono text-[28px] text-acid tabular [text-shadow:0_0_24px_color-mix(in_oklab,var(--acid)_50%,transparent)]">{pct}%</span>
        </div>
        <p className="mt-2 text-[14px] text-dim">The engine runs in a background thread in this tab: it groups the posts into stories, traces each one and runs the checks.</p>
        <div
          className="mt-6 h-1 overflow-hidden rounded-full bg-ink-700"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="Loading the engine"
        >
          <div className="h-full bg-acid shadow-[0_0_16px_var(--acid)] transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
        <ol className="mt-5 space-y-1.5 font-mono text-[12.5px] leading-relaxed" aria-live="polite">
          {log.slice(-7).map((l, i, arr) => {
            const current = i === arr.length - 1 && !error;
            return (
              <li key={l.at + l.line.replace(/[\d,.]+/g, "")} className={current ? "text-text" : "text-faint"}>
                <span className="mr-3 text-faint tabular">{(l.at / 1000).toFixed(2).padStart(5, "0")}s</span>
                {current ? <ChevronRight className="mr-1.5 inline size-3.5 align-[-2px] text-acid" aria-hidden /> : <Check className="mr-1.5 inline size-3.5 align-[-2px] text-acid-dim" aria-hidden />}
                {l.line}
              </li>
            );
          })}
        </ol>
        {error && (
          <p role="alert" className="mt-4 text-[14px] text-blood-text">
            Could not start the engine: {error}. Reload the page to try again.
          </p>
        )}
      </section>
    </div>
  );
}
