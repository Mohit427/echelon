/**
 * Runs the agents that apply to a story, each under a time budget, and streams
 * what they do. An agent that runs out of time or throws leaves "not checked"
 * records behind; it never leaves a guess.
 */
import type { AgentName, Evidence, Verdict } from "../contracts";
import { AGENTS } from "../agents/agents";
import { notChecked, type AgentRun, type StoryContext } from "../agents/types";
import { features, judge, misleadingProbability } from "../judge/judge";
import { runPlanner, type AgentStep } from "../agent/planner";

export type AgentStatus = "waiting" | "running" | "ok" | "not_checked" | "error" | "skipped";

export type RouterEvent =
  | { type: "plan"; agents: { name: AgentName; title: string; applies: boolean }[] }
  | { type: "start"; agent: AgentName }
  | { type: "log"; agent: AgentName; line: string }
  | { type: "done"; agent: AgentName; status: AgentStatus; evidence: Evidence[]; ms: number }
  | { type: "meter"; misleading: number; agentsDone: number }
  | { type: "step"; step: AgentStep }
  | { type: "verdict"; verdict: Verdict };

/** Planner tools and the agent signals whose "not checked" notes they replace. */
const PLANNER_COVERS: Record<string, string> = { ai_image: "ai_image_detector", transcript: "audio_transcript" };

export interface VerificationResult {
  evidence: Evidence[];
  verdict: Verdict;
  agents: { name: AgentName; title: string; status: AgentStatus; ms: number; log: string[] }[];
  /** The planner's tool chain, step by step (empty when no tools or officials were given). */
  trace: AgentStep[];
}

function statusOf(ev: Evidence[]): AgentStatus {
  if (ev.some((e) => e.status === "error")) return "error";
  return ev.some((e) => e.status === "ok") ? "ok" : "not_checked";
}

async function runOne(agent: AgentRun, ctx: StoryContext, log: (l: string) => void): Promise<Evidence[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Evidence[]>((resolve) => {
    timer = setTimeout(() => {
      log(`out of time after ${agent.budgetMs / 1000} s`);
      resolve([notChecked(agent.name, "timeout", `${agent.title} ran out of its ${agent.budgetMs / 1000}-second budget; its remaining checks were not run.`)]);
    }, agent.budgetMs);
  });
  try {
    return await Promise.race([agent.run(ctx, log), timeout]);
  } catch (e) {
    log(`failed: ${(e as Error).message}`);
    return [{ ...notChecked(agent.name, "failure", `${agent.title} failed: ${(e as Error).message}`), status: "error" }];
  } finally {
    clearTimeout(timer);
  }
}

/** Agents run in sequence so the theatre can be read one station at a time. */
export async function verifyStory(ctx: StoryContext, onEvent: (e: RouterEvent) => void = () => {}, agents: AgentRun[] = AGENTS): Promise<VerificationResult> {
  const plan = agents.map((a) => ({ agent: a, applies: a.applies(ctx) }));
  onEvent({ type: "plan", agents: plan.map((p) => ({ name: p.agent.name, title: p.agent.title, applies: p.applies })) });
  const evidence: Evidence[] = [];
  const runs: VerificationResult["agents"] = [];
  let done = 0;
  // The planner's chains first: what the tools found is evidence like any agent's.
  let trace: AgentStep[] = [];
  if (ctx.tools || ctx.officials) {
    const r = await runPlanner(ctx, (step) => onEvent({ type: "step", step }));
    evidence.push(...r.evidence);
    trace = r.trace;
  }
  for (const { agent, applies } of plan) {
    if (!applies) {
      runs.push({ name: agent.name, title: agent.title, status: "skipped", ms: 0, log: ["nothing to check in this story"] });
      onEvent({ type: "done", agent: agent.name, status: "skipped", evidence: [], ms: 0 });
      continue;
    }
    const log: string[] = [];
    onEvent({ type: "start", agent: agent.name });
    const t0 = performance.now();
    const ev = await runOne(agent, ctx, (line) => {
      log.push(line);
      onEvent({ type: "log", agent: agent.name, line });
    });
    const ms = Math.round(performance.now() - t0);
    const status = statusOf(ev);
    evidence.push(...ev);
    runs.push({ name: agent.name, title: agent.title, status, ms, log });
    onEvent({ type: "done", agent: agent.name, status, evidence: ev, ms });
    onEvent({ type: "meter", misleading: misleadingProbability(features(evidence), ctx.weights), agentsDone: ++done });
  }
  // When the planner ran a check, the agents' older "not checked" notes about it no longer hold.
  if (trace.length) {
    const ran = new Set(trace.filter((s) => s.status === "ok").map((s) => PLANNER_COVERS[s.tool]).filter(Boolean));
    for (let i = evidence.length - 1; i >= 0; i--) if (evidence[i].status === "not_checked" && ran.has(evidence[i].signal)) evidence.splice(i, 1);
  }
  const verdict = judge(evidence, ctx.weights);
  onEvent({ type: "verdict", verdict });
  return { evidence, verdict, agents: runs, trace };
}
