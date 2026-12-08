"use client";
import { useMemo } from "react";
import { CircleDashed } from "lucide-react";
import { JourneyTree } from "@/components/story/JourneyTree";
import { SpreadChart } from "@/components/story/SpreadChart";
import { nf } from "@/lib/format";
import { duration, storySentence } from "@/lib/story";
import { useWarRoom } from "@/lib/warRoom";

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-faint">{label}</dt>
      <dd className="mt-0.5 font-display text-[22px] font-medium text-text tabular">{value}</dd>
    </div>
  );
}

/** The selected story: what it claims, how it spread, and its journey. */
export function StoryView() {
  const story = useWarRoom((s) => s.story);
  const stepId = useWarRoom((s) => s.stepId);
  const playhead = useWarRoom((s) => s.playhead);
  const selectStep = useWarRoom((s) => s.selectStep);
  const setPlayhead = useWarRoom((s) => s.setPlayhead);
  const posts = useMemo(() => new Map(story?.posts.map((p) => [p.id, p])), [story]);

  if (!story) return <div className="h-full" aria-busy="true" />;
  const j = story.journey;
  const root = posts.get(j.rootPostId)!;

  return (
    <article aria-labelledby="claim-h" className="h-full overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-[860px] px-6 pb-16 pt-6 lg:px-10">
        <header>
          <div className="flex items-center gap-2 text-[12px] text-dim">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ring-1 ring-line"
              title="Verification agents are still being built. Echelon never shows a verdict it has not checked."
            >
              <CircleDashed className="size-3.5 text-pending" aria-hidden />
              Verdict not checked yet
            </span>
          </div>
          <h1 id="claim-h" lang={root.lang} className="mt-4 text-balance font-display text-[clamp(1.4rem,2.2vw,2rem)] font-medium leading-[1.2] text-text">
            {root.text}
          </h1>
          <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-dim">{storySentence(j)}</p>
          <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
            <Fact label="Posts" value={nf.format(j.posts)} />
            <Fact label="Accounts" value={nf.format(j.accounts)} />
            <Fact label="Versions" value={String(j.versions)} />
            <Fact label="Spread over" value={duration(j.lastT - j.firstT)} />
          </dl>
        </header>

        <section aria-labelledby="spread-h" className="mt-10">
          <h2 id="spread-h" className="font-display text-[17px] font-medium text-text">
            How it spread
          </h2>
          <p className="mb-4 mt-1 text-[13px] text-dim">Posts so far on each app. Replay it, or drag across the chart to step through the morning.</p>
          <SpreadChart journey={j} playhead={playhead} onPlayhead={setPlayhead} />
        </section>

        <section aria-labelledby="journey-h" className="mt-10">
          <h2 id="journey-h" className="font-display text-[17px] font-medium text-text">
            Journey from patient zero
          </h2>
          <p className="mb-4 mt-1 text-[13px] text-dim">
            Each row is a version of the story on one app, placed under the post it came from.{" "}
            <span className="text-amber">Amber rows</span> changed the content; dashed lines jumped to another app. Select a row to see what changed.
          </p>
          <JourneyTree journey={j} posts={posts} selected={stepId} onSelect={selectStep} playhead={playhead} />
        </section>
      </div>
    </article>
  );
}
