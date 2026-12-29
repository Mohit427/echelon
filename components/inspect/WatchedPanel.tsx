"use client";
import Link from "next/link";
import { ArrowRight, Brain } from "lucide-react";
import { VerdictChip } from "@/components/verdict/VerdictChip";
import type { InspectReport } from "@/lib/inspect/client";
import type { ReportCall } from "@/lib/inspect/verdict";
import type { WordsFrom } from "@/lib/inspect/watched";

const WHERE: Record<WordsFrom, string> = { text: "your text", image: "the words in the image", video: "what is said in the video" };

/** The watched story the words belong to, with its verdict and a way into its case file; or the nearest one, when only the names match. */
export function WatchedPanel({ report, story, onCompare }: { report: InspectReport; story: ReportCall["story"]; onCompare?: (from: WordsFrom) => void }) {
  if (story) {
    const { match, from } = story;
    return (
      <section aria-label="The story it belongs to" className="mt-6 rounded-2xl bg-ink-900 p-5 ring-1 ring-line-strong">
        <p className="text-[13px] text-dim">The story Echelon matched to {WHERE[from]}</p>
        <p lang={match.claimLang} className="mt-1.5 text-[16px] leading-relaxed text-text">
          {match.claim}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {match.verdict ? <VerdictChip v={match.verdict} /> : <span className="text-[13px] text-faint">Not proven yet</span>}
          <Link href={`/case/${match.storyId}`} className="inline-flex items-center gap-1.5 rounded-lg bg-acid px-3.5 py-2 text-[14px] font-semibold text-void hover:brightness-110">
            Open its case file
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {match.cue && (match.relation === "denies" || match.relation === "asks") && (
          <p className="mt-3 text-[13px] text-dim">
            Read as {match.relation === "denies" ? "a denial" : "a question"} because it says “{match.cue}”.
          </p>
        )}
      </section>
    );
  }
  const near = (["text", "image", "video"] as const).flatMap((from) => {
    const list = report.watched?.[from]?.near ?? [];
    return list.length ? [{ from, list }] : [];
  })[0];
  if (!near) return null;
  return (
    <section aria-label="Stories about the same place" className="mt-6 rounded-2xl bg-ink-900 p-5 ring-1 ring-line">
      <p className="text-[14px] leading-relaxed text-dim">
        Echelon is watching {near.list.length === 1 ? "a story that names" : `${near.list.length} stories that name`} the same place or organisation. The wording is different and the meaning was not compared, so yours may or may not be the same claim:
      </p>
      <ul className="mt-2 space-y-1.5">
        {near.list.map((n) => (
          <li key={n.storyId}>
            <Link href={`/case/${n.storyId}`} lang={n.claimLang} className="text-[15px] leading-relaxed text-text underline decoration-line-strong underline-offset-4 hover:text-acid">
              {n.claim}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        {onCompare && (
          <button type="button" onClick={() => onCompare(near.from)} className="inline-flex items-center gap-1.5 rounded-lg bg-acid px-3.5 py-2 text-[14px] font-semibold text-void hover:brightness-110">
            <Brain className="size-4" aria-hidden />
            Compare the meaning (one download, about 110 MB)
          </button>
        )}
      </div>
    </section>
  );
}
