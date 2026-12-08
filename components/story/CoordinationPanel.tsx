"use client";
import type { Evidence } from "@/engine/contracts";
import W from "@/engine/coordination/weights.placeholder.json";
import { pct } from "@/lib/verdict";

const weights = W.weights as Record<string, number>;
const ORDER = ["burst_synchrony", "account_age_cluster", "templated_text", "hop_speed", "posting_time_entropy", "co_sharing_communities"];

/** The coordination score as a bar gauge, with every signal beside it and whether it fired. */
export function CoordinationPanel({ evidence }: { evidence: Evidence[] }) {
  const score = evidence.find((e) => e.signal === "coordination_score");
  if (!score) return <p className="text-[13px] text-dim">The coordination check has not run on this story.</p>;
  const v = typeof score.value === "number" ? score.value : 0;
  const hot = v >= 0.5;
  const rows = ORDER.map((name) => evidence.find((e) => e.signal === name)).filter((e): e is Evidence => !!e);
  return (
    <div className="grid gap-6 sm:grid-cols-[200px_1fr]">
      <div>
        <p className="font-display text-[34px] font-medium leading-none tabular" style={{ color: hot ? "var(--v-coordinated-campaign)" : "var(--text)" }}>
          {pct(v)}
        </p>
        <p className="mt-1 text-[13px] text-dim">{hot ? "looks coordinated" : "no sign of coordination"}</p>
        <div className="relative mt-3 h-2 rounded-full bg-ink-700" role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={v} aria-label="Coordination score">
          <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${v * 100}%`, background: hot ? "var(--v-coordinated-campaign)" : "var(--text-dim)" }} />
          <div className="absolute inset-y-[-3px] left-1/2 w-px bg-line-strong" aria-hidden />
        </div>
        <p className="mt-1.5 text-[11px] text-faint">The mark is the 50% line. Placeholder weights{W.placeholder ? "" : " (trained)"}.</p>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((e) => {
          const val = typeof e.value === "number" ? e.value : null;
          const fired = e.status === "ok" && val !== null && (weights[e.signal] ?? 0) * val >= 1;
          return (
            <li key={e.signal} className="flex items-start gap-3 py-2 text-[13px]">
              <span className={fired ? "mt-0.5 w-14 shrink-0 font-medium" : "mt-0.5 w-14 shrink-0 text-faint"} style={fired ? { color: "var(--v-coordinated-campaign)" } : undefined}>
                {e.status !== "ok" ? "not run" : fired ? "fired" : "quiet"}
              </span>
              <span className="text-text">{e.reason}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
