"use client";
import { useEffect, useMemo, useState } from "react";
import { JourneyTree } from "@/components/story/JourneyTree";
import { CoordinationPanel } from "@/components/story/CoordinationPanel";
import { SpreadChart } from "@/components/story/SpreadChart";
import { SpreadMap } from "@/components/story/SpreadMap";
import type { Evidence } from "@/engine/contracts";
import { getEngine } from "@/lib/engineClient";
import type { StoryTimeline } from "@/workers/protocol";
import { EvidenceBoard } from "@/components/verdict/EvidenceBoard";
import { VerdictChip } from "@/components/verdict/VerdictChip";
import { VerdictSummary } from "@/components/verdict/VerdictSummary";
import { nf } from "@/lib/format";
import { changeLabel, duration, storySentence } from "@/lib/story";
/** Shares of a match are measurements, not probabilities: plain rounding. */
const share = (x: number) => `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`;
import { useWarRoom, type StoryTab } from "@/lib/warRoom";
import { cn } from "@/lib/utils";

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-faint">{label}</dt>
      <dd className="mt-0.5 font-display text-[22px] font-medium text-text tabular">{value}</dd>
    </div>
  );
}

/** Where your last upload landed, and why: the matching is shown, not asserted. */
function UploadNotice() {
  const storyId = useWarRoom((s) => s.storyId);
  const r = useWarRoom((s) => (s.storyId ? s.uploadsByStory[s.storyId] : undefined));
  const showing = useWarRoom((s) => s.record?.branchPostId);
  const showUploadVerdict = useWarRoom((s) => s.showUploadVerdict);
  const openStory = useWarRoom((s) => s.openStory);
  const reading = useWarRoom((s) => (r ? s.readings[r.post.id] : undefined));
  if (!r || r.storyId !== storyId) return null;
  const branch = r.verification.branchPostId;
  const parts = `meaning ${share(r.parts.embedding)}, fingerprint ${share(r.parts.fingerprint)}, place names ${share(r.parts.entity)}`;
  return (
    <div role="status" className="mb-6 rounded-lg bg-ink-800 px-4 py-3 text-[14px] leading-relaxed text-text ring-1 ring-acid/40">
      {r.kind === "joined" ? (
        <p>
          Your upload joined this story with a {share(Math.min(1, r.score))} match ({parts}); joining takes {share(r.joinThreshold)}.{" "}
          {r.outcome === "inherited"
            ? "It repeats a version already checked, so it inherits the verdict."
            : !r.post.text.trim()
              ? "It carries no caption of its own, so the agents checked your version on its own rather than lend it the story’s words."
              : `It changes the story (${(r.change ?? []).map((l) => changeLabel(l).toLowerCase()).join(", ")}), so the agents checked your version on its own.`}
          {branch && showing !== branch && (
            <>
              {" "}
              <button type="button" className="text-acid underline underline-offset-2" onClick={() => showUploadVerdict(r)}>
                Show your version&apos;s verdict
              </button>
            </>
          )}
        </p>
      ) : (
        <p>
          Your upload started a new story.{" "}
          {r.closest && (
            <>
              The closest was{" "}
              <button type="button" className="text-acid underline underline-offset-2" onClick={() => void openStory(r.closest!.storyId)}>
                {r.closest.claim.slice(0, 70)}
                {r.closest.claim.length > 70 ? "…" : ""}
              </button>{" "}
              at {share(Math.max(0, r.closest.score))}; joining takes {share(r.joinThreshold)}.
            </>
          )}
        </p>
      )}
      {r.embedNote && <p className="mt-1 text-[13px] text-dim">{r.embedNote}</p>}
      {reading && reading.claims.length > 0 && (
        <div className="mt-2 border-t border-line pt-2 text-[13px] text-dim">
          <p>
            Claims read from your text{reading.source === "template" ? ", split by rule" : ` by ${reading.source === "gemini" ? "Gemini" : "Groq"}`} (context only, not used for the verdict):
          </p>
          <ul className="mt-1 list-disc pl-5 text-text">
            {reading.claims.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          {reading.translation && (
            <p className="mt-1" lang={reading.lang === "hi" ? "en" : "hi"}>
              {reading.lang === "hi" ? "In English: " : "हिंदी में: "}
              <span className="text-text">{reading.translation}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const TABS: { id: StoryTab; label: string }[] = [
  { id: "verdict", label: "Verdict and evidence" },
  { id: "journey", label: "Spread and journey" },
];

/** The selected story: what it claims, the verdict and its evidence, and how it spread. */
export function StoryView() {
  const story = useWarRoom((s) => s.story);
  const stepId = useWarRoom((s) => s.stepId);
  const playhead = useWarRoom((s) => s.playhead);
  const tab = useWarRoom((s) => s.tab);
  const setTab = useWarRoom((s) => s.setTab);
  const selectStep = useWarRoom((s) => s.selectStep);
  const setPlayhead = useWarRoom((s) => s.setPlayhead);
  const replaying = useWarRoom((s) => s.replaying);
  const summary = useWarRoom((s) => s.analysis?.stories.find((x) => x.id === s.storyId));
  const verdict = summary?.verdict;
  const posts = useMemo(() => new Map(story?.posts.map((p) => [p.id, p])), [story]);
  const accounts = useWarRoom((s) => s.accounts);
  // The story's own checks and its replay through time, loaded when the journey tab opens.
  const [depth, setDepth] = useState<{ id: string; evidence: Evidence[]; timeline: StoryTimeline | null } | null>(null);
  const storyId = story?.id;
  const version = story?.posts.length;
  useEffect(() => {
    if (tab !== "journey" || !storyId) return;
    let live = true;
    const engine = getEngine();
    void Promise.all([engine.verification(storyId), engine.timeline(storyId)]).then(([rec, timeline]) => {
      if (live) setDepth({ id: storyId, evidence: rec?.result.evidence ?? [], timeline });
    });
    return () => {
      live = false;
    };
  }, [tab, storyId, version]);
  const here = depth?.id === storyId ? depth : null;
  const coordination = here?.evidence.filter((e) => e.agent === "coordination") ?? [];
  const suspects = coordination.find((e) => e.signal === "coordination_score")?.artifacts?.graphNodeIds ?? [];

  if (!story) return <div className="h-full" aria-busy="true" />;
  const j = story.journey;
  const root = posts.get(j.rootPostId)!;
  const claim = summary?.claim ?? root.text;

  return (
    <article aria-labelledby="claim-h" className="h-full overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-[860px] px-6 pb-16 pt-6 lg:px-10">
        <UploadNotice />
        <header>
          <div className="h-7">{verdict && !replaying && <VerdictChip v={verdict} />}</div>
          <h1 id="claim-h" lang={summary?.claimLang ?? root.lang} className="mt-3 text-balance font-display text-[clamp(1.4rem,2.2vw,2rem)] font-medium leading-[1.2] text-text">
            {claim || "An image shared without a caption"}
          </h1>
          {summary?.origin && (
            <p className="mt-2 max-w-[68ch] text-[14px] leading-relaxed text-dim">
              It began as: <span lang={summary.origin.lang}>“{summary.origin.text}”</span> A later version changed what it says.
            </p>
          )}
          <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-dim">{storySentence(j)}</p>
          <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
            <Fact label="Posts" value={nf.format(j.posts)} />
            <Fact label="Accounts" value={nf.format(j.accounts)} />
            <Fact label="Versions" value={String(j.versions)} />
            <Fact label="Spread over" value={duration(j.lastT - j.firstT)} />
          </dl>
        </header>

        <div role="tablist" aria-label="Story views" className="mt-8 flex gap-1 border-b border-line">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  const next = TABS[(TABS.findIndex((x) => x.id === tab) + 1) % TABS.length].id;
                  setTab(next);
                  document.getElementById(`tab-${next}`)?.focus();
                }
              }}
              tabIndex={tab === t.id ? 0 : -1}
              className={cn(
                "-mb-px border-b-2 px-3 pb-2.5 pt-1 text-[14px] transition-colors",
                tab === t.id ? "border-acid text-text" : "border-transparent text-dim hover:text-text",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "verdict" ? (
          <div role="tabpanel" id="panel-verdict" aria-labelledby="tab-verdict">
            <VerdictSummary />
            {!replaying && <EvidenceBoard />}
          </div>
        ) : (
          <div role="tabpanel" id="panel-journey" aria-labelledby="tab-journey">
            <section aria-labelledby="spread-h" className="mt-8">
              <h2 id="spread-h" className="font-display text-[17px] font-medium text-text">
                How it spread
              </h2>
              <p className="mb-4 mt-1 text-[13px] text-dim">Posts so far on each app. Replay it, or drag across the chart to step through the morning.</p>
              <SpreadChart journey={j} playhead={playhead} onPlayhead={setPlayhead} timeline={here?.timeline} />
              {!here && <p className="mt-3 text-[13px] text-dim">Replaying the judge through the morning…</p>}
            </section>

            <section aria-labelledby="map-h" className="mt-10">
              <h2 id="map-h" className="font-display text-[17px] font-medium text-text">
                Who spread it
              </h2>
              <p className="mb-4 mt-1 text-[13px] text-dim">Every account that posted it, by app and by when it first posted. The timeline above sets the moment shown.</p>
              <SpreadMap posts={story.posts} lineage={story.lineage} accounts={accounts} suspects={suspects} playhead={playhead} />
            </section>

            <section aria-labelledby="coord-h" className="mt-10">
              <h2 id="coord-h" className="font-display text-[17px] font-medium text-text">
                Coordination
              </h2>
              <p className="mb-4 mt-1 text-[13px] text-dim">Six signs that accounts are acting together rather than sharing on their own.</p>
              {here ? <CoordinationPanel evidence={coordination} /> : <p className="text-[13px] text-dim">Loading…</p>}
            </section>

            <section aria-labelledby="journey-h" className="mt-10">
              <h2 id="journey-h" className="font-display text-[17px] font-medium text-text">
                Journey from the first post
              </h2>
              <p className="mb-4 mt-1 text-[13px] text-dim">
                Each row is a version of the story on one app, placed under the post it came from.{" "}
                <span className="text-amber">Amber rows</span> changed the content; dashed lines jumped to another app. Select a row to see what changed.
              </p>
              <JourneyTree journey={j} posts={posts} selected={stepId} onSelect={selectStep} playhead={playhead} />
            </section>
          </div>
        )}
      </div>
    </article>
  );
}
