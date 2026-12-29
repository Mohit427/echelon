"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, FlaskConical, ListChecks, Pause, Play, Trash2, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { absorb as readAbsorb, type AbsorbResult } from "@/engine/hooks";
import CountUp from "@/components/reactbits/CountUp";
import { HowChecked } from "@/components/shell/HowChecked";
import { EvidenceBoard } from "@/components/verdict/EvidenceBoard";
import { VerdictChip } from "@/components/verdict/VerdictChip";
import { clearMyAdditions, useCaseDrop, type BatchOutcome } from "@/lib/caseDrop";
import { getEngine } from "@/lib/engineClient";
import { clockIST, nf } from "@/lib/format";
import { chanceMisleads, VERDICT } from "@/lib/verdict";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import type { StoryDetail, StorySummary, StoryTimeline, UploadResult } from "@/workers/protocol";
import { DropZone } from "./DropZone";
import { VersionDrawer } from "./VersionDrawer";
import { VersionTree, type AbsorbView } from "./VersionTree";

const counters = (s: Pick<StorySummary, "posts" | "accounts" | "versions" | "platforms">) => ({ posts: s.posts, accounts: s.accounts, versions: s.versions, platforms: s.platforms });

/** One story's living case file: the version tree, and the moment it absorbs something new. */
export function CaseFile() {
  const { storyId } = useParams<{ storyId: string }>();
  const router = useRouter();
  const reduce = useReducedMotion();
  const summary = useWarRoom((st) => st.analysis?.stories.find((x) => x.id === storyId));
  const accounts = useWarRoom((st) => st.accounts);
  const placeholderSrcs = useWarRoom((st) => st.placeholderSrcs);
  const anyYours = useWarRoom((st) => st.analysis?.stories.some((x) => x.hasUpload) ?? false);
  const openStory = useWarRoom((st) => st.openStory);
  const pending = useCaseDrop((st) => st.pending[storyId]);
  const markPlayed = useCaseDrop((st) => st.markPlayed);
  const handoff = useCaseDrop((st) => st.handoff);
  const batch = useCaseDrop((st) => st.batch);

  const [detail, setDetail] = useState<StoryDetail | null>(null);
  const [timeline, setTimeline] = useState<StoryTimeline | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [until, setUntil] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [evidence, setEvidence] = useState(false);
  const [elsewhere, setElsewhere] = useState<UploadResult | null>(null);
  const [absorbing, setAbsorbing] = useState<{ res: AbsorbResult; phase: number; before: ReturnType<typeof counters> | null; verdict: StorySummary["verdict"] } | null>(null);

  // The story as the engine has it now; refetched when it grows.
  useEffect(() => {
    let gone = false;
    const e = getEngine();
    // The tree shows as soon as the story arrives; the timeline (a verdict replay) follows.
    void e.story(storyId).then((d) => !gone && setDetail(d));
    void e.timeline(storyId).then((t) => !gone && setTimeline(t));
    return () => {
      gone = true;
    };
  }, [storyId, summary?.posts]);

  const posts = useMemo(() => new Map((detail?.posts ?? []).map((p) => [p.id, p])), [detail]);

  // The absorb moment: play once, when the item the judge dropped is in the story we are showing.
  useEffect(() => {
    if (!pending || pending.played || !detail || !summary) return;
    const r = pending.result;
    if (!posts.has(r.post.id)) return;
    markPlayed(storyId);
    const parentPostId = detail.lineage.edges.find((e) => e.childId === r.post.id)?.parentId ?? null;
    const res = readAbsorb({
      postId: r.post.id,
      storyId,
      kind: r.kind,
      outcome: r.outcome,
      change: r.change,
      score: r.score,
      before: pending.before ? counters(pending.before) : null,
      after: counters(summary),
      journey: detail.journey,
      parentPostId,
    });
    setUntil(null);
    setSelected(null);
    const before = pending.before ? counters(pending.before) : null;
    const rv = r.verification.result.verdict;
    setAbsorbing({ res, phase: reduce ? 4 : 0, before, verdict: rv ? { label: rv.label, probability: rv.probability, abstained: rv.abstained } : null });
  }, [pending, detail, summary, posts, storyId, markPlayed, reduce]);

  // Its beats: arrive, grow the branch, tick the counters, pass the verdict down.
  const absorbKey = absorbing?.res.postId;
  useEffect(() => {
    if (!absorbKey || reduce) return;
    const timers = [350, 1100, 1900, 2800].map((ms, i) => window.setTimeout(() => setAbsorbing((a) => (a && a.phase < i + 1 ? { ...a, phase: i + 1 } : a)), ms));
    return () => timers.forEach(clearTimeout);
  }, [absorbKey, reduce]);

  // Text handed over from Try to fool it is dropped here, so the absorb plays in this file.
  const handled = useRef(false);
  useEffect(() => {
    if (!handoff || handoff.storyId !== storyId || handled.current || !summary) return;
    handled.current = true;
    useCaseDrop.getState().setHandoff(null);
    void useCaseDrop
      .getState()
      .drop({ text: handoff.text, file: handoff.file ?? null, platform: "relay" })
      .then((r) => r && onResult(r));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff, storyId, summary]);

  // Replay: walk the story's own timeline forward.
  useEffect(() => {
    if (!playing || !detail) return;
    const { firstT, lastT } = detail.journey;
    const id = window.setInterval(() => {
      setUntil((u) => {
        const next = (u ?? firstT) + Math.max(60_000, (lastT - firstT) / 60);
        if (next >= lastT) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [playing, detail]);

  function onResult(r: UploadResult) {
    if (r.storyId === storyId) return setElsewhere(null);
    if (r.kind === "created") return router.push(`/case/${r.storyId}`);
    setElsewhere(r);
  }

  if (!summary) {
    return (
      <main className="grid flex-1 place-items-center text-[15px] text-dim">
        <p>
          No story {storyId}.{" "}
          <Link href="/case" className="text-acid underline-offset-4 hover:underline">
            See all case files
          </Link>
        </p>
      </main>
    );
  }

  const v = summary.verdict;
  const vColor = v ? VERDICT[v.abstained ? "unverified" : v.label].color : "var(--pending)";

  // Counters, as of the replay moment when replaying.
  const shown = (() => {
    if (until === null || !detail) return counters(summary);
    const ps = detail.posts.filter((p) => Date.parse(p.createdAt) <= until);
    const steps = detail.journey.steps.filter((s) => s.firstT <= until);
    return { posts: ps.length, accounts: new Set(ps.map((p) => p.authorId)).size, versions: new Set(steps.map((s) => s.versionId)).size, platforms: [...new Set(ps.map((p) => p.platform))] };
  })();
  const stat = (key: "posts" | "accounts" | "versions" | "platforms", label: string) => {
    const now = key === "platforms" ? shown.platforms.length : shown[key];
    const from = absorbing?.before ? (key === "platforms" ? absorbing.before.platforms.length : absorbing.before[key]) : 0;
    const counting = absorbing && absorbing.phase >= 2 && from !== now;
    return (
      <div key={key}>
        <dt className="text-[12px] text-faint">{label}</dt>
        <dd className={cn("font-display text-[24px] leading-tight text-text tabular", counting && "text-acid")}>
          {absorbing && absorbing.phase < 2 && absorbing.before ? (
            nf.format(from)
          ) : counting ? (
            <CountUp key={`${key}-${absorbing!.res.postId}`} from={from} to={now} duration={0.9} trigger="load" separator="," />
          ) : (
            nf.format(now)
          )}
          {counting && <span className="ml-1 align-top text-[12px] text-acid">+{now - from}</span>}
        </dd>
      </div>
    );
  };

  const absorbColor = absorbing?.verdict ? VERDICT[absorbing.verdict.abstained ? "unverified" : absorbing.verdict.label].color : vColor;
  const absorbView: AbsorbView | null = absorbing && absorbing.res.stepId ? { stepId: absorbing.res.stepId, parentStepId: absorbing.res.parentStepId, phase: absorbing.phase, color: absorbColor } : null;
  const selStep = detail?.journey.steps.find((s) => s.id === selected) ?? null;
  const selParent = selStep?.parent ? (detail?.journey.steps.find((s) => s.id === selStep.parent) ?? null) : null;
  const flagged = timeline?.flaggedT && detail ? timeline.flaggedT : null;
  const span = detail ? Math.max(1, detail.journey.lastT - detail.journey.firstT) : 1;
  // The label runs away from the nearer edge, so it is never cut off.
  const at = flagged && detail ? ((flagged - detail.journey.firstT) / span) * 100 : 0;
  const late = at > 50;
  const minutesIn = (t: number) => Math.max(0, Math.round((t - (detail?.journey.firstT ?? t)) / 60_000));

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto md:overflow-visible">
      {/* Top strip */}
      <div className="shrink-0 border-b border-line px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          {v ? <VerdictChip v={v} /> : <span className="text-[13px] text-faint">Not proven yet</span>}
          {v && !v.abstained && <span className="text-[13px] text-dim">{chanceMisleads(v)} chance it misleads</span>}
          {summary.fromUpload && <span className="rounded bg-acid px-1.5 text-[11px] font-semibold text-void">Yours</span>}
          <span className="ml-auto flex flex-wrap gap-2">
            {anyYours && (
              <button type="button" onClick={() => void clearMyAdditions()} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-dim hover:text-text">
                <Trash2 className="size-4" aria-hidden />
                Clear my additions
              </button>
            )}
            <HowChecked storyId={storyId} />
            <button
              type="button"
              aria-expanded={evidence}
              onClick={() => {
                if (!evidence) void openStory(storyId);
                setEvidence(!evidence);
                setSelected(null);
              }}
              className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] ring-1 ring-line hover:text-text", evidence ? "bg-ink-800 text-text" : "text-dim")}
            >
              <ListChecks className="size-4" aria-hidden />
              Evidence
            </button>
            <Link href={`/mutate?story=${storyId}`} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-acid ring-1 ring-acid/50 hover:bg-acid/10">
              <FlaskConical className="size-4" aria-hidden />
              Try to fool it
            </Link>
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <h1 lang={summary.claimLang} className="max-w-[52ch] font-display text-[clamp(1.1rem,1.6vw,1.5rem)] font-semibold leading-snug text-text">
            {summary.claim}
            {summary.origin && (
              <span className="mt-1 block font-sans text-[13px] font-normal leading-relaxed text-dim">
                It began as: <span lang={summary.origin.lang}>“{summary.origin.text}”</span> A later version changed what it says.
              </span>
            )}
          </h1>
          <dl className="grid grid-cols-4 gap-5 sm:gap-7">
            {stat("posts", "Posts")}
            {stat("accounts", "Accounts")}
            {stat("versions", "Versions")}
            {stat("platforms", "Platforms")}
          </dl>
        </div>
      </div>

      {/* Centre: the tree */}
      {/* On a phone the whole page scrolls, and the tree keeps a height of its own. */}
      <div className="flex h-[56dvh] min-h-[360px] shrink-0 md:h-auto md:min-h-0 md:flex-1">
        <div className="relative min-w-0 flex-1 bg-[radial-gradient(circle_at_1px_1px,var(--line)_1px,transparent_0)] [background-size:24px_24px]">
          {detail ? (
            <VersionTree journey={detail.journey} posts={posts} until={until} selected={selected} onSelect={(id) => (setSelected(id), setEvidence(false))} absorb={absorbView} placeholderSrcs={placeholderSrcs} />
          ) : (
            <p className="p-6 font-mono text-[12px] text-faint">Reading the story…</p>
          )}
          {batch && batch.stories.some((s) => s.storyId === storyId) && <BatchBanner batch={batch} storyId={storyId} onClose={() => useCaseDrop.getState().clearBatch()} />}
          {absorbing && absorbing.phase >= 4 && (
            <AbsorbToast res={absorbing.res} verdictName={absorbing.verdict ? VERDICT[absorbing.verdict.abstained ? "unverified" : absorbing.verdict.label].en : "Not proven yet"} color={absorbColor} onClose={() => setAbsorbing(null)} />
          )}
          {elsewhere && (
            <div role="status" className="absolute inset-x-0 bottom-4 mx-auto flex w-fit items-center gap-3 rounded-xl bg-ink-800 px-4 py-3 text-[14px] text-text shadow-2xl ring-1 ring-line-strong">
              This belongs to another story.
              <Link href={`/case/${elsewhere.storyId}`} className="inline-flex items-center gap-1 font-medium text-acid">
                Go to its case file
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <button type="button" onClick={() => setElsewhere(null)} aria-label="Dismiss" className="text-dim hover:text-text">
                <X className="size-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
        {selStep && detail && <VersionDrawer step={selStep} parent={selParent} posts={posts} accounts={accounts} placeholderSrcs={placeholderSrcs} onClose={() => setSelected(null)} />}
        {evidence && !selStep && (
          <aside aria-label="Evidence" className="fixed inset-0 z-50 overflow-y-auto bg-ink-900 p-5 md:static md:z-auto md:w-[min(460px,100%)] md:shrink-0 md:border-l md:border-line md:bg-ink-900/60">
            <button type="button" onClick={() => setEvidence(false)} className="mb-4 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] text-text ring-1 ring-line md:hidden">
              <X className="size-4" aria-hidden />
              Close the evidence
            </button>
            <EvidenceBoard />
          </aside>
        )}
      </div>

      {/* Bottom: replay and the drop zone */}
      <div className="shrink-0 space-y-2 border-t border-line px-4 py-2.5 sm:px-6">
        {detail && detail.journey.steps.length > 1 && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (!playing && until === null) setUntil(detail.journey.firstT);
                setPlaying(!playing);
              }}
              aria-label={playing ? "Pause the replay" : "Replay how the story grew"}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-text ring-1 ring-line hover:bg-ink-800"
            >
              {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
            </button>
            <span className="w-12 shrink-0 font-mono text-[12px] text-dim tabular">{until === null ? "all" : clockIST(until)}</span>
            <div className="relative flex-1">
              <label htmlFor="replay" className="sr-only">
                Replay how the story grew
              </label>
              <input
                id="replay"
                type="range"
                min={detail.journey.firstT}
                max={detail.journey.lastT}
                step={60_000}
                value={until ?? detail.journey.lastT}
                onChange={(e) => {
                  setPlaying(false);
                  const t = Number(e.target.value);
                  setUntil(t >= detail.journey.lastT ? null : t);
                }}
                className="w-full accent-[var(--acid)]"
              />
              {flagged && flagged <= detail.journey.lastT && (
                <span className="pointer-events-none absolute -top-3 whitespace-nowrap font-mono text-[11px]" style={{ ...(late ? { right: `${100 - at}%` } : { left: `${at}%` }), color: vColor }}>
                  {!late && "▼ "}
                  <span className="sm:hidden">Flagged {minutesIn(flagged)} min in</span>
                  <span className="hidden sm:inline">Echelon flagged it {minutesIn(flagged)} min after the first post</span>
                  {late && " ▼"}
                </span>
              )}
            </div>
          </div>
        )}
        <DropZone onResult={onResult} onBatch={(b) => b.stories[0].storyId !== storyId && router.push(`/case/${b.stories[0].storyId}`)} className="!p-2 !ring-line" />
      </div>
    </main>
  );
}

/** What a dropped file of posts did to this story: how many joined, and what the agents made of their spread. */
function BatchBanner({ batch, storyId, onClose }: { batch: BatchOutcome; storyId: string; onClose: () => void }) {
  const here = batch.stories.find((s) => s.storyId === storyId)!;
  const others = batch.stories.filter((s) => s.storyId !== storyId);
  const v = here.verification.result.verdict;
  const meta = VERDICT[v.abstained ? "unverified" : v.label];
  const ev = here.verification.result.evidence;
  const coord = ev.find((e) => e.signal === "coordination_score");
  const young = ev.find((e) => e.signal === "new_accounts");
  return (
    <div role="status" className="absolute inset-x-0 bottom-4 z-10 mx-auto flex w-fit max-w-[min(92%,720px)] items-start gap-3 rounded-xl bg-ink-800 px-4 py-3 shadow-2xl ring-1 ring-line-strong">
      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: meta.color, boxShadow: `0 0 10px ${meta.color}` }} aria-hidden />
      <div className="min-w-0 text-[14px] leading-snug text-text">
        <p>
          {batch.name}: {nf.format(batch.rows)} posts from {nf.format(batch.accounts)} accounts.{" "}
          {here.created ? `${here.count === batch.rows ? "They" : `${nf.format(here.count)} of them`} started this case file.` : `${nf.format(here.count)} of them joined this story.`}{" "}
          The agents checked it again with them: <span style={{ color: meta.color }}>{meta.en}</span>.
        </p>
        {coord && <p className="mt-1 text-dim">{coord.reason}</p>}
        {young && young.status === "ok" && <p className="text-dim">{young.reason}</p>}
        {others.length > 0 && (
          <p className="mt-1 text-dim">
            The rest went to {others.length === 1 ? "another story" : `${others.length} other stories`}:{" "}
            {others.map((o, i) => (
              <span key={o.storyId}>
                {i > 0 && ", "}
                <Link href={`/case/${o.storyId}`} className="text-acid underline-offset-2 hover:underline">
                  {nf.format(o.count)} {o.count === 1 ? "post" : "posts"}
                </Link>
              </span>
            ))}
            .
          </p>
        )}
        {batch.noMeaning > 0 && <p className="mt-1 text-faint">The meaning model was not available for {nf.format(batch.noMeaning)} posts, so they were grouped by wording and names only.</p>}
        {batch.skipped.length > 0 && (
          <p className="mt-1 text-faint">
            Skipped {batch.skipped.length} {batch.skipped.length === 1 ? "row" : "rows"} (row {batch.skipped[0].row}: {batch.skipped[0].reason}).
          </p>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="text-dim hover:text-text">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

function AbsorbToast({ res, verdictName, color, onClose }: { res: AbsorbResult; verdictName: string; color: string; onClose: () => void }) {
  const what = res.kind === "born" ? "A new case file was born from your item." : res.newVersion ? `Your item is version ${res.version} of this story.` : `Your item is another copy of version ${res.version}.`;
  const match = res.kind === "joined" ? ` ${Math.round(res.score * 100)}% match to the story.` : "";
  const verdict =
    res.verdict === "inherited"
      ? `Verdict inherited from version #${res.parentVersion ?? res.version}. No re-check needed.`
      : res.verdict === "reverified"
        ? `What it says changed, so the agents re-checked this branch: ${verdictName}.`
        : `The agents checked it: ${verdictName}.`;
  return (
    <div role="status" className="absolute inset-x-0 bottom-4 mx-auto flex w-fit max-w-[90%] items-start gap-3 rounded-xl bg-ink-800 px-4 py-3 shadow-2xl ring-1 ring-line-strong">
      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 10px ${color}` }} aria-hidden />
      <p className="text-[14px] leading-snug text-text">
        {what}
        {match}
        <span className="block text-dim">{verdict}</span>
      </p>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="text-dim hover:text-text">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
