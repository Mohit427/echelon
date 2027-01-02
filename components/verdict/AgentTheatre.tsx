"use client";
import { useMemo } from "react";
import { Check, CircleDashed, Loader, RotateCcw, SkipForward } from "lucide-react";
import type { AgentName, Verdict } from "@/engine/contracts";
import { JUDGE } from "@/engine/judge/judge";
import type { AgentStatus, RouterEvent } from "@/engine/router/router";
import type { VerificationRecord } from "@/workers/protocol";
import { useWarRoom } from "@/lib/warRoom";
import { AGENT, VERDICT } from "@/lib/verdict";
import { cn } from "@/lib/utils";
import { Meter } from "./Meter";

interface Station {
  name: AgentName;
  status: AgentStatus;
  log: string[];
  ms: number | null;
}

/** Fold the events on screen into what each station shows. */
function fold(events: RouterEvent[]) {
  const stations = new Map<AgentName, Station>();
  let meter: number | null = null;
  let verdict: Verdict | null = null;
  for (const e of events) {
    if (e.type === "plan") for (const a of e.agents) stations.set(a.name, { name: a.name, status: "waiting", log: [], ms: null });
    else if (e.type === "start") stations.get(e.agent)!.status = "running";
    else if (e.type === "log") stations.get(e.agent)!.log.push(e.line);
    else if (e.type === "done") Object.assign(stations.get(e.agent)!, { status: e.status, ms: e.ms });
    else if (e.type === "meter") meter = e.misleading;
    else if (e.type === "verdict") verdict = e.verdict;
  }
  return { stations: [...stations.values()], meter, verdict: verdict as Verdict | null };
}

const STATUS_TEXT: Record<AgentStatus, string> = {
  waiting: "Waiting",
  running: "Working",
  ok: "Checked",
  not_checked: "Not checked",
  error: "Failed",
  skipped: "Nothing to check",
};

function StatusIcon({ s }: { s: AgentStatus }) {
  if (s === "ok") return <Check className="size-3.5 text-real" aria-hidden />;
  if (s === "running") return <Loader className="size-3.5 animate-spin text-acid motion-reduce:animate-none" aria-hidden />;
  return <CircleDashed className="size-3.5 text-pending" aria-hidden />;
}

const CAUSE: Record<VerificationRecord["cause"], string> = {
  boot: "when Echelon opened",
  upload_branch: "on your version alone, because it changes the story",
  upload_new: "on your upload",
  upload_batch: "on the posts in your file",
};

/** `embedded`: the parent does the scrolling. A scroller with nothing to scroll would swallow the wheel. */
export function AgentTheatre({ embedded = false }: { embedded?: boolean }) {
  const record = useWarRoom((s) => s.record);
  const shown = useWarRoom((s) => s.shown);
  const replaying = useWarRoom((s) => s.replaying);
  const replay = useWarRoom((s) => s.replay);
  const skip = useWarRoom((s) => s.skipReplay);
  const view = useMemo(() => (record ? fold(record.events.slice(0, shown)) : null), [record, shown]);
  if (!record || !view) return <div className="h-full" aria-busy="true" />;

  const total = record.result.agents.reduce((s, a) => s + a.ms, 0);
  const v = view.verdict;
  const meta = v ? VERDICT[v.label] : null;

  return (
    <section aria-labelledby="agents-h" className="flex h-full min-h-0 flex-col">
      <header className="px-5 pb-3 pt-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="agents-h" className="font-display text-[18px] font-medium text-text">
            Agents
          </h2>
          {replaying ? (
            <button type="button" onClick={skip} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-dim ring-1 ring-line hover:text-text">
              <SkipForward className="size-3.5" aria-hidden />
              Show result
            </button>
          ) : (
            <button type="button" onClick={replay} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-dim ring-1 ring-line hover:text-text">
              <RotateCcw className="size-3.5" aria-hidden />
              Replay
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-dim">
          The checks ran {CAUSE[record.cause]}, in {total < 1 ? "under 1" : total} ms. The judge weighs what they found; no language model decides.
        </p>
        {record.inheritedBy?.length ? (
          <p className="mt-2 text-[13px] leading-relaxed text-text">
            Your upload is a copy of a version already checked, so it inherits this verdict without a new run.
          </p>
        ) : null}
      </header>

      <div className={cn("px-5 pb-6", !embedded && "min-h-0 flex-1 overflow-y-auto overscroll-contain")}>
        <div className="flex flex-col items-center border-b border-line pb-4">
          <Meter value={view.meter} band={JUDGE.abstainBand as [number, number]} color={meta?.color ?? "var(--text-dim)"} />
          <p className="mt-2 h-6 text-center" aria-live="polite">
            {meta && v && (
              <span className="inline-flex items-center gap-1.5 text-[15px] font-medium animate-in fade-in zoom-in-95 duration-300" style={{ color: meta.color }}>
                <meta.Icon className="size-4" aria-hidden />
                {meta.en}
              </span>
            )}
          </p>
          <p className="mt-1 text-center text-[12px] text-faint">The middle band is where the judge abstains instead of guessing.</p>
        </div>

        <ol className="mt-2">
          {view.stations.map((s) => {
            const a = AGENT[s.name];
            return (
              <li key={s.name} className="border-b border-line py-3 last:border-b-0">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-md ring-1",
                      s.status === "running" ? "bg-acid/10 text-acid ring-acid/50" : "text-dim ring-line",
                    )}
                  >
                    <a.Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-text">{a.title}</p>
                    <p className="truncate text-[12px] text-faint">{a.does}</p>
                  </div>
                  <span className={cn("inline-flex items-center gap-1 text-[12px]", s.status === "ok" ? "text-text" : "text-dim")}>
                    <StatusIcon s={s.status} />
                    {STATUS_TEXT[s.status]}
                  </span>
                </div>
                {s.log.length > 0 && (
                  <ul className="mt-2 space-y-0.5 pl-[38px] font-mono text-[12px] leading-relaxed text-dim">
                    {s.log.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
