"use client";
import { useState } from "react";
import type { ExplainResult } from "@/app/api/explain/route";
import { Decrypt } from "@/components/fx/Decrypt";
import { JUDGE } from "@/engine/judge/judge";
import { useWarRoom } from "@/lib/warRoom";
import { VERDICT, pct } from "@/lib/verdict";

export function VerdictSummary() {
  const record = useWarRoom((s) => s.record);
  const replaying = useWarRoom((s) => s.replaying);
  const storyVerdict = useWarRoom((s) => s.analysis?.stories.find((x) => x.id === s.storyId)?.verdict);
  const showStoryVerdict = useWarRoom((s) => s.showStoryVerdict);
  const [plain, setPlain] = useState<{ key: number; state: "busy" | "error" | ExplainResult } | null>(null);
  if (!record) return null;
  if (replaying)
    return (
      <p className="mt-8 text-[15px] text-dim" aria-live="polite">
        The agents are working through this story. The verdict appears when the judge has weighed what they found.
      </p>
    );
  const v = record.result.verdict;
  const m = VERDICT[v.label];
  const mine = plain?.key === record.ranAt ? plain.state : null;
  const reword = async () => {
    const key = record.ranAt;
    setPlain({ key, state: "busy" });
    try {
      const res = await fetch("/api/explain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ evidence: record.result.evidence }), signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(String(res.status));
      setPlain({ key, state: (await res.json()) as ExplainResult });
    } catch {
      setPlain({ key, state: "error" });
    }
  };
  return (
    <section aria-labelledby="verdict-h" className="mt-8">
      {record.branchPostId && (
        <p className="mb-4 max-w-[72ch] text-[14px] leading-relaxed text-dim">
          This verdict is for your version alone. The story it joined keeps its own verdict
          {storyVerdict ? ` (${VERDICT[storyVerdict.label].en.toLowerCase()})` : ""}, which your version does not borrow.{" "}
          <button type="button" onClick={() => void showStoryVerdict()} className="text-acid underline underline-offset-2">
            Show the story&apos;s verdict
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="verdict-h" className="inline-flex items-center gap-2.5 font-display text-[28px] font-medium leading-tight" style={{ color: m.color }}>
          <m.Icon className="size-6 self-center" aria-hidden />
          <Decrypt key={record.ranAt + v.label} text={m.en} speed={30} />
        </h2>
        <span lang="hi" className="text-[17px] text-dim">
          {m.hi}
        </span>
        <span className="text-[14px] text-dim tabular">{v.abstained ? "Echelon abstains" : `Confidence ${pct(v.probability)}`}</span>
      </div>
      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="text-[12px] text-faint">In English</h3>
          <p className="mt-1.5 text-[15px] leading-relaxed text-text">{v.explanationEn}</p>
        </div>
        <div lang="hi">
          <h3 className="text-[12px] text-faint">हिंदी में</h3>
          <p className="mt-1.5 font-hindi text-[15px] leading-relaxed text-text">{v.explanationHi}</p>
        </div>
      </div>
      <div className="mt-4">
        {mine === null && (
          <button type="button" onClick={() => void reword()} className="text-[13px] text-acid underline underline-offset-2">
            Say it more simply
          </button>
        )}
        {mine === "busy" && <p className="text-[13px] text-dim" aria-live="polite">Rewording from the evidence…</p>}
        {mine === "error" && <p className="text-[13px] text-dim">Rewording is not available right now. The explanation above stands.</p>}
        {mine && typeof mine === "object" && (
          mine.source === "template" ? (
            <p className="text-[13px] text-dim">
              {mine.note?.includes("no key set") && !/answer|timed out|(Gemini|Groq) \d/.test(mine.note) ? "No language model key is set on this server, so there is no rewording." : "Rewording did not pass its checks this time."} The explanation above stands.
            </p>
          ) : (
            <div className="rounded-lg bg-ink-800 p-4 ring-1 ring-line" aria-live="polite">
              <p className="text-[12px] text-faint">
                Reworded by {mine.source === "gemini" ? "Gemini" : "Groq"} from the evidence only. The verdict is Echelon&apos;s and does not change.
              </p>
              <div className="mt-2 grid gap-4 md:grid-cols-2">
                <p className="text-[14px] leading-relaxed text-text">{mine.en}</p>
                <p lang="hi" className="font-hindi text-[14px] leading-relaxed text-text">{mine.hi}</p>
              </div>
            </div>
          )
        )}
      </div>
      <p className="mt-4 max-w-[72ch] text-[12px] leading-relaxed text-faint">
        {JUDGE.placeholder
          ? `Judge ${v.modelVersion}: hand-set placeholder weights, not yet trained.`
          : `Judge ${v.modelVersion}: weights trained on ${JUDGE.trainedOn?.checks.toLocaleString("en-IN")} checks of ${JUDGE.trainedOn?.storyInstances} stories across ${JUDGE.trainedOn?.mornings} simulated mornings, and tested on mornings it never saw, where its probabilities matched how often stories really misled.`}{" "}
        Explanations come from fixed templates filled with the evidence. &ldquo;Say it more simply&rdquo; asks a language model for plainer words; any number it adds that is not in the evidence gets it rejected.
      </p>
    </section>
  );
}
