"use client";
import { CALL_EN } from "@/engine/contracts/call";
import type { AgentName } from "@/engine/contracts";
import { cn } from "@/lib/utils";
import { BEAT, ROUNDS } from "./script";
import { useCity, type RoundResult } from "./useCity";
import { CALL_COLOR, strongest } from "./verdict";

const QUESTIONS: { title: string; agents: AgentName[]; blank: string }[] = [
  { title: "Is the picture what it claims to be?", agents: ["media_forensics", "provenance"], blank: "No picture check could run." },
  { title: "Does an official source agree?", agents: ["claim_check"], blank: "No official statement found either way." },
  { title: "Who started it?", agents: ["source_reputation"], blank: "Could not be checked." },
  { title: "Is the spread natural?", agents: ["coordination"], blank: "Could not be checked." },
];

function answer(result: RoundResult, { agents, blank }: (typeof QUESTIONS)[number]) {
  const mine = result.check.result.evidence.filter((e) => agents.includes(e.agent) && e.signal !== "fact_check_match");
  const top = strongest(mine);
  if (top) return { text: top.reason, tone: top.direction === "supports_true" ? "var(--real)" : "var(--blood-text)" };
  return { text: mine.some((e) => e.status === "ok") ? "Nothing wrong found." : blank, tone: "var(--text-dim)" };
}

/** The agent answers four plain questions, one at a time, and then gives its call. */
export function AgentPanel() {
  const { round, beat, results } = useCity();
  const result = results[round];
  const done = Object.entries(results)
    .map(([i, r]) => [Number(i), r] as const)
    .filter(([i]) => i < round);

  return (
    <aside aria-label="Agent" aria-live="polite" className="city-side flex min-h-0 flex-col gap-3 overflow-y-auto border-line p-4 xl:border-l">
      <div>
        <h2 className="font-display text-[16px] font-semibold text-text">Agent</h2>
        <p className="mt-0.5 text-[13px] text-dim">{beat < BEAT.checks ? "Watching. Nothing to judge until a post starts going round." : `Checking: ${ROUNDS[round].topic}`}</p>
      </div>

      {result && beat >= BEAT.checks && (
        <ol className="space-y-3">
          {QUESTIONS.slice(0, beat - BEAT.checks + 1).map((q) => {
            const a = answer(result, q);
            return (
              <li key={q.title} className="border-l-2 pl-3" style={{ borderColor: a.tone }}>
                <p className="text-[13px] font-medium text-text">{q.title}</p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-dim">{a.text}</p>
              </li>
            );
          })}
        </ol>
      )}

      {result && beat >= BEAT.verdict && (
        <p className="font-display text-[20px] font-semibold uppercase" style={{ color: CALL_COLOR[result.check.call] }}>
          Verdict: {CALL_EN[result.check.call]}
        </p>
      )}

      {done.length > 0 && (
        <div className="mt-auto border-t border-line pt-3">
          <h3 className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.1em] text-faint">Earlier</h3>
          <ul className="space-y-1">
            {done.map(([i, r]) => (
              <li key={i} className={cn("flex justify-between gap-2 text-[12px] text-dim")}>
                <span>{ROUNDS[i].topic}</span>
                <span style={{ color: CALL_COLOR[r.check.call] }}>{CALL_EN[r.check.call]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
