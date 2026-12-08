"use client";
import { JUDGE } from "@/engine/judge/judge";
import { useWarRoom } from "@/lib/warRoom";
import { VERDICT, pct } from "@/lib/verdict";

export function VerdictSummary() {
  const record = useWarRoom((s) => s.record);
  const replaying = useWarRoom((s) => s.replaying);
  const storyVerdict = useWarRoom((s) => s.analysis?.stories.find((x) => x.id === s.storyId)?.verdict);
  const showStoryVerdict = useWarRoom((s) => s.showStoryVerdict);
  if (!record) return null;
  if (replaying)
    return (
      <p className="mt-8 text-[15px] text-dim" aria-live="polite">
        The agents are working through this story. The verdict appears when the judge has weighed what they found.
      </p>
    );
  const v = record.result.verdict;
  const m = VERDICT[v.label];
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
          {m.en}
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
      {JUDGE.placeholder && (
        <p className="mt-4 max-w-[72ch] text-[12px] leading-relaxed text-faint">
          Judge {v.modelVersion}: hand-set placeholder weights, not yet trained. The training notebook replaces them with calibrated weights. Explanations come from fixed
          templates filled with the evidence, never from a language model.
        </p>
      )}
    </section>
  );
}
