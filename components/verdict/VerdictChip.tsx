import type { VerdictBrief } from "@/workers/protocol";
import { CALL_EN, callOf } from "@/engine/contracts/call";
import { VERDICT, pct } from "@/lib/verdict";
import { cn } from "@/lib/utils";

export function VerdictChip({ v, compact, className }: { v: VerdictBrief; compact?: boolean; className?: string }) {
  const m = VERDICT[v.label];
  return (
    <span className={cn("inline-flex items-center gap-1.5", compact ? "text-[12px]" : "rounded-full px-2.5 py-1 text-[13px] ring-1 ring-line", className)} style={{ color: m.color }}>
      <m.Icon className={compact ? "size-3.5" : "size-4"} aria-hidden />
      {/* The call a reviewer acts on, then the kind that says why. */}
      {!compact && <span className="font-semibold">{CALL_EN[callOf(v.label, v.abstained)]}:</span>}
      {m.en}
      {!compact && !v.abstained && <span className="text-dim tabular">· {pct(v.probability)}</span>}
    </span>
  );
}
