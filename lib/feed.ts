/**
 * The Feed tab's data: one queue item per story, from either source.
 *   Recorded run  the watcher's own output on the dev feed (public/data/replay/dev.*.json), replayed
 *                 on a fast clock. The calls, traces and flag times are the eval's, not recomputed.
 *   Your file     a CSV or JSON export run through the in-browser engine (the same batch path as
 *                 Case File), explained by the same templates.
 */
import type { Call } from "@/engine/contracts/call";
import type { VerdictLabel } from "@/engine/contracts";
import { explain, type Explanation } from "@/engine/explain/templates";
import type { BatchOutcome } from "@/lib/caseDrop";
import { VERDICT } from "@/lib/verdict";

export interface TraceRow {
  agent: string;
  tool: string;
  on: string | null;
  input: string | null;
  output: string;
  status: "ok" | "not_checked" | "error";
}

export interface FeedStory {
  id: string;
  claim: string;
  call: Call;
  /** The verdict kind behind the call ("Coordinated campaign"). */
  kind: string;
  probability: number;
  explanation: Explanation;
  trace: TraceRow[];
  /** Triage: higher looks first. Null for stories that look real. */
  priority: number | null;
  why: string | null;
  postIds: string[];
  /** When the watcher first called it Fake or Misleading (recorded run only). */
  flaggedAt: number | null;
  /** When the call is shown in the replay: the flag time, else the story's last post. */
  decideAt: number;
}

export interface FeedPost {
  id: string;
  t: number;
  platform: "chirp" | "relay" | "reel";
  type: string;
  lang: string;
  handle: string;
  verified: boolean;
  text: string;
  media: boolean;
  story: string | null;
}

export interface Recorded {
  posts: FeedPost[];
  stories: FeedStory[];
  recordedAt: string;
  tools: string;
}

interface RecordedStory {
  id: string;
  call: Call;
  label: VerdictLabel;
  probability: number;
  explanation: Explanation;
  trace: { agent: string; tool: string; on: string; input: string; output: string; status: TraceRow["status"] }[];
  triage: { priority: number; why: string } | null;
  flaggedAt: number | null;
  posts: string[];
}

const kindOf = (call: Call, label: VerdictLabel) => (call === "needs_human" && label !== "unverified" ? "Undecided" : VERDICT[label].en);

export async function loadRecorded(): Promise<Recorded> {
  const [f, s] = await Promise.all([fetch("/data/replay/dev.feed.json").then((r) => r.json()), fetch("/data/replay/dev.stories.json").then((r) => r.json())]);
  const posts = f.posts as FeedPost[];
  const byId = new Map(posts.map((p) => [p.id, p]));
  const stories = (s.stories as RecordedStory[]).map((x): FeedStory => {
    const mine = x.posts.map((id) => byId.get(id)).filter((p): p is FeedPost => Boolean(p)).sort((a, b) => a.t - b.t);
    return {
      id: x.id,
      claim: mine[0]?.text ?? x.id,
      call: x.call,
      kind: kindOf(x.call, x.label),
      probability: x.probability,
      explanation: x.explanation,
      trace: x.trace.map((t) => ({ agent: t.agent, tool: t.tool, on: t.on, input: t.input, output: t.output, status: t.status })),
      priority: x.triage?.priority ?? null,
      why: x.triage?.why ?? null,
      postIds: mine.map((p) => p.id),
      flaggedAt: x.flaggedAt,
      decideAt: x.flaggedAt ?? mine[mine.length - 1]?.t ?? 0,
    };
  });
  return { posts, stories, recordedAt: s.recordedAt, tools: s.tools };
}

/** Your file's stories, explained by the same templates the recorded run used. */
export function fromBatch(b: BatchOutcome): FeedStory[] {
  return b.stories.map(({ story, verification: v }): FeedStory => {
    const { verdict, evidence, trace, agents } = v.result;
    const explanation = explain(verdict, evidence, trace);
    const steps: TraceRow[] = trace.length
      ? trace.map((t) => ({ agent: t.agent, tool: t.tool, on: t.on, input: t.input, output: t.output, status: t.status }))
      : agents.flatMap((a) => a.log.map((line) => ({ agent: a.name, tool: a.title, on: null, input: null, output: line, status: a.status === "error" ? "error" : a.status === "ok" ? "ok" : "not_checked" })));
    const flagged = explanation.call === "fake" || explanation.call === "misleading";
    return {
      id: story.id,
      claim: story.claim,
      call: explanation.call,
      kind: kindOf(explanation.call, verdict.label),
      probability: verdict.probability,
      explanation,
      trace: steps,
      // Without the eval's triage, a file's queue is ordered by the call, then by how far it spread.
      priority: explanation.call === "looks_real" ? null : (flagged ? 1 : 0.5) * verdict.probability * Math.log10(10 + story.posts),
      why: `${story.posts} ${story.posts === 1 ? "post" : "posts"} from ${story.accounts} ${story.accounts === 1 ? "account" : "accounts"}.`,
      postIds: [],
      flaggedAt: null,
      decideAt: 0,
    };
  });
}

const LANE: Record<Call, number> = { fake: 0, misleading: 0, needs_human: 1, looks_real: 2 };
/** Flagged first, then Needs a human, then Looks real; by triage priority within a lane. */
export function byQueue(a: FeedStory, b: FeedStory) {
  return LANE[a.call] - LANE[b.call] || (b.priority ?? 0) - (a.priority ?? 0) || b.postIds.length - a.postIds.length;
}
