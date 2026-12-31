/**
 * The planner: a fixed set of rules (not a language model) that picks the next tool from what a
 * story carries and what the last tool found, and writes every step to the agent trace.
 *
 *   text      claim → contradiction with what official accounts in the feed said → facts changed from
 *             the report it retells → the build of a known scam
 *   image     near-duplicate search → AI-image probe → OCR → (words changed from the earlier
 *             copy? the words' claim against the officials) → metadata and C2PA
 *   video     the image chain on a keyframe → transcript → claim check; face swap and lip sync
 *             are not checked yet (finale)
 *   audio     transcript → claim check; synthetic voice is not checked yet (finale)
 *
 * A tool that cannot answer leaves a not-checked step and a not-checked evidence record, never a
 * guess. At most 10 steps per media item and 30 per story.
 */
import type { AgentName, Evidence } from "../contracts";
import { evidence, notChecked, type StoryContext } from "../agents/types";
import { contentStems, contradiction, type ContradictionResult, type Statement } from "../claims/contradiction";
import { factChange, type FactChange } from "../claims/facts";
import { readScam } from "../claims/scam";
import { doubtsClaim, readStance } from "../claims/stance";
import { ToolUnavailable } from "./tools";

export interface AgentStep {
  i: number;
  agent: AgentName;
  tool: string;
  /** The post or media file the step looked at. */
  on: string;
  input: string;
  output: string;
  status: "ok" | "not_checked" | "error";
  ms: number;
}

export interface PlannerResult {
  evidence: Evidence[];
  trace: AgentStep[];
}

const MAX_PER_ITEM = 10;
const MAX_PER_STORY = 30;
const FINALE = "comes with the finale build (F1)";

/**
 * The AI-image probe counts as evidence only once it calls 5% or fewer real photos AI-made.
 * Measured 2026-12-10 (services/tools/heads/ai_image_metrics.json and docs/eval): 22% on held-out
 * generators, and 0.63 to 0.96 on four of six real CC0 camera photos. Until F2 retrains it, it runs and is shown, never counted.
 */
export const AI_PROBE = {
  counted: false,
  why: "on our tests it calls about one real photo in four AI-made, so it cannot be evidence yet.",
};

const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
function wordOverlap(a: string, b: string): number {
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.max(A.size, B.size);
}
const quote = (t: string, n = 80) => `“${t.replace(/\s+/g, " ").trim().slice(0, n)}${t.length > n ? "…" : ""}”`;

export async function runPlanner(ctx: StoryContext, onStep: (s: AgentStep) => void = () => {}): Promise<PlannerResult> {
  const trace: AgentStep[] = [];
  const ev = new Map<string, Evidence>();
  const add = (e: Evidence) => {
    const old = ev.get(e.id);
    if (!old || e.strength > old.strength || (old.status !== "ok" && e.status === "ok")) ev.set(e.id, e);
  };
  const officials = ctx.officials?.() ?? [];
  const officialIds = new Set(officials.map((o) => o.postId));
  // Stems in a fifth or more of official posts (the city, the agencies' names) do not tie a claim to a denial.
  const df = new Map<string, number>();
  for (const o of officials) for (const w of contentStems(o.text)) df.set(w, (df.get(w) ?? 0) + 1);
  const common = new Set([...df].filter(([, n]) => officials.length >= 5 && n >= officials.length * 0.2).map(([w]) => w));

  const inStory = new Set(ctx.posts.map((p) => p.post.id));

  async function step<T>(agent: AgentName, tool: string, on: string, input: string, run: () => Promise<T>, describe: (r: T) => string): Promise<T | null> {
    if (trace.length >= MAX_PER_STORY) return null;
    const t0 = performance.now();
    const s: AgentStep = { i: trace.length + 1, agent, tool, on, input, output: "", status: "ok", ms: 0 };
    try {
      const r = await run();
      s.output = describe(r);
      return r;
    } catch (e) {
      s.status = e instanceof ToolUnavailable ? "not_checked" : "error";
      s.output = (e as Error).message;
      return null;
    } finally {
      s.ms = Math.round(performance.now() - t0);
      trace.push(s);
      onStep(s);
    }
  }

  const contradictionEvidence = (r: ContradictionResult, from: string): Evidence =>
    evidence({
      id: "claim_check:contradiction",
      agent: "claim_check",
      signal: "contradiction",
      value: Math.round(r.cosine * 1000) / 1000,
      direction: r.kind === "refuted" ? "supports_false" : "supports_true",
      // Never 1.0 from one check: a denial is strong, a confirmation by a near-identical official post less so.
      strength: r.kind === "refuted" ? Math.min(0.85, 0.7 + (r.cosine - 0.85) * 3) : 0.5,
      status: "ok",
      reason:
        r.kind === "refuted"
          ? `The official account @${r.official.handle} denies what ${from} claim: ${quote(r.official.text, 110)}`
          : `The official account @${r.official.handle} says what ${from} say: ${quote(r.official.text, 110)}`,
      postIds: [r.claim.postId, r.official.postId].filter((x) => !x.startsWith("ocr:") && !x.startsWith("transcript:")),
    });

  // ── Text: what the story's posts claim, against what officials said ──
  if (ctx.officials) {
    const counts = new Map<string, { n: number; s: Statement }>();
    for (const p of ctx.posts) {
      if (officialIds.has(p.post.id) || words(p.post.text).length < 4 || readStance(p.post.text).stance !== "repeats") continue;
      const k = p.post.text.trim();
      const c = counts.get(k);
      if (c) c.n++;
      else counts.set(k, { n: 1, s: { postId: p.post.id, text: k, embedding: p.f.embedding } });
    }
    const claims = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 8).map((c) => c.s);
    const r = await step(
      "claim_check",
      "contradiction",
      ctx.storyId,
      `${claims.length} distinct claims against ${officials.length} official posts`,
      async () => contradiction(claims, officials, common, inStory),
      (r) => (r ? `${r.kind === "refuted" ? "denied" : "confirmed"} by @${r.official.handle} (meaning ${r.cosine.toFixed(2)}${r.shared?.length ? `; shared words ${r.shared.join(", ")}` : "; across languages"})` : "no official post says the same thing or denies it"),
    );

    const facts = await step(
      "claim_check",
      "changed_facts",
      ctx.storyId,
      "numbers, times, dates and places against the report they come from",
      async () => changedFacts(ctx, officialIds),
      (r) => (r ? `${r.posts.length} ${r.posts.length === 1 ? "post changes" : "posts change"} it: “${r.change.from}” became “${r.change.to}”${r.source.verified ? ` (report by @${r.source.handle})` : " (first post, not a verified account)"}` : "every retelling keeps the facts"),
    );
    if (facts) {
      // An official who agrees with the original does not vouch for a version that changed it.
      if (r && !(r.kind === "confirmed" && facts.posts.includes(r.claim.postId))) add(contradictionEvidence(r, "the posts"));
      const c = facts.change;
      const schedule = c.clear && (c.kind === "date" || c.kind === "clock");
      add(
        evidence({
          id: "claim_check:facts_changed",
          agent: "claim_check",
          // A moved date or hour is real news in a false frame, which the judge already knows as a changed date.
          signal: schedule ? "date_changed" : "facts_changed",
          value: `${c.from} → ${c.to}`,
          direction: "supports_false",
          strength: schedule ? 0.6 : c.clear ? 0.8 : 0.25,
          status: "ok",
          reason: `${facts.source.verified ? `The verified account @${facts.source.handle}` : "The first post"} says “${c.from}”; ${facts.posts.length} ${facts.posts.length === 1 ? "post says" : "posts say"} “${c.to}”.${c.clear ? "" : " It may be an update or a change, so a person should look."}`,
          postIds: facts.posts,
        }),
      );
    } else if (r) add(contradictionEvidence(r, "the posts"));

    const spreading = ctx.posts.filter((p) => !officialIds.has(p.post.id) && readStance(p.post.text).stance === "repeats" && !doubtsClaim(p.post.text));
    const scam = await step(
      "claim_check",
      "known_scam",
      ctx.storyId,
      `${spreading.length} posts against the builds of common scams and false cures`,
      async () => {
        const hits = spreading.map((p) => ({ p, s: readScam(p.post.text) })).filter((x) => x.s);
        return hits.length ? hits : null;
      },
      (h) => (h ? `${h.length} of ${spreading.length}: ${h[0].s!.kind.replace(/_/g, " ")} (${h[0].s!.cues.map((c) => `“${c}”`).join(", ")})` : "none of them"),
    );
    if (scam)
      add(
        evidence({
          id: "claim_check:known_scam",
          agent: "claim_check",
          signal: "known_scam",
          value: scam[0].s!.kind,
          direction: "supports_false",
          strength: 0.7,
          status: "ok",
          reason: `${scam[0].s!.why}: ${scam[0].s!.cues.map((c) => `“${c}”`).join(", ")}.`,
          postIds: spreading.map((p) => p.post.id),
        }),
      );
  }

  // ── Media ──
  type M = { sha: string; src: string; type: "image" | "video" | "audio"; postId: string; t: number; count: number };
  const media = new Map<string, M>();
  for (const p of ctx.posts)
    for (const m of p.post.media) {
      const x = media.get(m.sha256);
      if (x) x.count++;
      else media.set(m.sha256, { sha: m.sha256, src: m.src, type: m.type, postId: p.post.id, t: p.t, count: 1 });
    }
  // The earliest first (so a later copy finds it), then the most shared; four files at most.
  const files = [...media.values()].sort((a, b) => b.count - a.count).slice(0, 4).sort((a, b) => a.t - b.t);
  if (files.length && !ctx.tools) {
    add(notChecked("media_forensics", "tool_service", "The media tools (near-duplicate search, AI-image probe, OCR, metadata, transcript) are not connected here."));
    return { evidence: [...ev.values()], trace };
  }
  const tools = ctx.tools!;
  const ns = ctx.namespace ?? "default";

  const claimCheckText = async (text: string, kind: "ocr" | "transcript", on: string, postId: string) => {
    if (!ctx.officials || !ctx.embed || words(text).length < 4) return;
    const emb = await ctx.embed(text);
    if (!emb) return;
    // The words in a picture can be the scam itself, with nothing but "see this" beside it.
    const scam = readScam(text);
    if (scam)
      add(evidence({ id: "claim_check:known_scam", agent: "claim_check", signal: "known_scam", value: scam.kind, direction: "supports_false", strength: 0.7, status: "ok", reason: `${kind === "ocr" ? "Read from the picture: " : "Heard in the recording: "}${scam.why.charAt(0).toLowerCase()}${scam.why.slice(1)}: ${scam.cues.map((c) => `“${c}”`).join(", ")}.`, postIds: [postId] }));
    const r = await step(
      "claim_check",
      "contradiction",
      on,
      `${kind === "ocr" ? "words in the image" : "words spoken"}: ${quote(text, 60)}`,
      async () => contradiction([{ postId: `${kind}:${postId}`, text, embedding: emb }], officials, common),
      (r) => (r ? `${r.kind === "refuted" ? "denied" : "confirmed"} by @${r.official.handle} (meaning ${r.cosine.toFixed(2)})` : "no official post says the same thing or denies it"),
    );
    if (r) add({ ...contradictionEvidence(r, kind === "ocr" ? "the words in the image" : "the speech"), postIds: [postId, r.official.postId] });
  };

  for (const m of files) {
    const before = trace.length;
    const left = () => trace.length - before < MAX_PER_ITEM;
    const name = m.src.split(/[\\/]/).pop()!;
    if (m.type === "image" || m.type === "video") {
      const nd = await step("provenance", "near_duplicate", name, "search everything seen so far", () => tools.nearDuplicate({ namespace: ns, id: m.sha, src: m.src }), (r) =>
        r.matches.length ? `${r.matches.length} similar: closest ${r.matches[0].cosine.toFixed(2)}` : "nothing similar seen before",
      );
      const ai = left() ? await step("media_forensics", "ai_image", name, m.type === "video" ? "keyframe" : "whole image", () => tools.aiImage(m.src), (r) => `p(AI) ${r.p_ai.toFixed(2)}`) : null;
      if (ai)
        add(
          evidence({
            id: `media_forensics:ai_image:${m.sha.slice(0, 12)}`,
            agent: "media_forensics",
            signal: "ai_image_detector",
            value: ai.p_ai,
            direction: AI_PROBE.counted && ai.p_ai >= 0.5 ? "supports_false" : "neutral",
            strength: AI_PROBE.counted && ai.p_ai >= 0.5 ? Math.min(0.7, (ai.p_ai - 0.5) * 1.5) : 0,
            status: "ok",
            reason: AI_PROBE.counted
              ? `The AI-image probe gives ${Math.round(ai.p_ai * 100)}% that ${m.type === "video" ? "a frame of the video" : "the image"} was generated.`
              : `The AI-image ${tools.aiNote ? "detector" : "probe"} gives ${Math.round(ai.p_ai * 100)}%, shown but not counted: ${tools.aiNote ?? AI_PROBE.why}`,
            postIds: [m.postId],
          }),
        );
      const ocr = left() ? await step("claim_check", "ocr", name, "read words in the image", () => tools.ocr(m.src), (r) => (r.words ? `${r.words} words (confidence ${r.confidence}): ${quote(r.text, 50)}` : "no words")) : null;
      if (ocr && ocr.words >= 4 && ocr.confidence >= 60) {
        // Words changed against an earlier near-identical image: someone edited the text.
        const prev = nd?.matches.find((x) => x.cosine >= 0.9 && media.get(x.id) && media.get(x.id)!.t < m.t);
        if (prev && left()) {
          const p = media.get(prev.id)!;
          const before = await step("claim_check", "ocr", p.src.split(/[\\/]/).pop()!, "read words in the earlier copy", () => tools.ocr(p.src), (r) => (r.words ? `${r.words} words: ${quote(r.text, 50)}` : "no words"));
          if (before && before.words >= 4) {
            // The same picture with one date or number changed keeps most of its words, so it is compared by its facts.
            const from = ctx.posts.find((x) => x.post.id === p.postId);
            const to = ctx.posts.find((x) => x.post.id === m.postId);
            const known = (x: typeof from) => Boolean(x && ctx.accounts.get(x.post.authorId)?.verified);
            const c = before.confidence >= 80 && ocr.confidence >= 80 && !known(to) ? factChange(ocr.text, [before.text], known(from)) : null;
            if (c && c.kind !== "place")
              add(
                evidence({
                  id: "media_forensics:picture_facts",
                  agent: "media_forensics",
                  signal: "facts_changed",
                  value: `${c.from} → ${c.to}`,
                  direction: "supports_false",
                  strength: known(from) ? 0.8 : 0.3,
                  status: "ok",
                  reason: `The same picture appeared earlier${known(from) ? " from a verified account" : ""} with “${c.from}”; this copy says “${c.to}”.${known(from) ? "" : " Which one is the original is for a person to say."}`,
                  postIds: ctx.posts.filter((x) => x.post.media.some((y) => y.sha256 === m.sha)).map((x) => x.post.id),
                }),
              );
            const overlap = wordOverlap(before.text, ocr.text);
            if (overlap < 0.75)
              add(
                evidence({
                  id: "media_forensics:image_text_changed",
                  agent: "media_forensics",
                  signal: "image_text_changed",
                  value: Math.round(overlap * 100) / 100,
                  direction: "supports_false",
                  strength: 0.8,
                  status: "ok",
                  reason: `The same image appeared earlier with different words: ${quote(before.text, 70)} became ${quote(ocr.text, 70)}.`,
                  postIds: [p.postId, m.postId],
                }),
              );
          }
        }
        if (left()) await claimCheckText(ocr.text, "ocr", name, m.postId);
      }
      const meta = left() ? await step("provenance", "metadata", name, "camera metadata and C2PA", () => tools.metadata(m.src), (r) => (r.c2pa.present ? `C2PA from ${r.c2pa.claimGenerator ?? "unknown"}` : Object.keys(r.exif).some((k) => /Make|Model|Software|Date/.test(k)) ? "camera metadata present" : "no camera metadata, no C2PA")) : null;
      if (meta) {
        const gen = meta.c2pa.claimGenerator ?? "";
        const aiMade = meta.c2pa.present && (/firefly|dall|openai|midjourney|stable|imagen|gemini|runway|sora/i.test(gen) || (meta.c2pa.actions ?? []).some((a) => /trainedAlgorithmic|c2pa\.created/.test(a ?? "")) && /ai|gen/i.test(gen));
        const software = String(meta.exif.Software ?? meta.exif.CreatorTool ?? "");
        add(
          evidence({
            id: `provenance:c2pa:${m.sha.slice(0, 12)}`,
            agent: "provenance",
            signal: "c2pa",
            value: meta.c2pa.present ? gen || "present" : "absent",
            direction: aiMade ? "supports_false" : meta.c2pa.present && meta.c2pa.valid ? "supports_true" : "neutral",
            strength: aiMade ? 0.75 : meta.c2pa.present && meta.c2pa.valid ? 0.3 : 0,
            status: "ok",
            reason: aiMade
              ? /^The file/.test(gen)
                ? `${gen}.`
                : `The file's content credentials say a generator made it (${gen}).`
              : meta.c2pa.present
                ? `The file carries content credentials from ${gen || "an unnamed tool"}${meta.c2pa.valid ? ", and they check out" : meta.c2pa.valid === undefined ? ", which were not verified here" : ", but they do not validate"}.`
                : `No content credentials${software ? `; the metadata names ${software}` : " and no camera metadata"}. Most shared files lose both, so this says little.`,
            postIds: [m.postId],
          }),
        );
      }
    }
    if (m.type === "video") {
      for (const sig of ["face_swap", "lip_sync"]) add(notChecked("media_forensics", sig, `${sig === "face_swap" ? "Face-swap" : "Lip-sync"} checks on video ${FINALE}.`, [m.postId]));
      trace.push({ i: trace.length + 1, agent: "media_forensics", tool: "face_swap, lip_sync", on: name, input: "faces in the keyframes", output: `not checked: ${FINALE}`, status: "not_checked", ms: 0 });
    }
    if (m.type === "video" || m.type === "audio") {
      const tr = left() ? await step("claim_check", "transcript", name, "speech to text", () => tools.transcript(m.src), (r) => (r.text ? `${r.lang}: ${quote(r.text, 60)}` : "no speech")) : null;
      if (tr && tr.text) await claimCheckText(tr.text, "transcript", name, m.postId);
    }
    if (m.type === "audio") {
      add(notChecked("media_forensics", "synthetic_voice", `The synthetic-voice check ${FINALE}.`, [m.postId]));
      trace.push({ i: trace.length + 1, agent: "media_forensics", tool: "synthetic_voice", on: name, input: "4-second windows", output: `not checked: ${FINALE}`, status: "not_checked", ms: 0 });
    }
  }
  return { evidence: [...ev.values()], trace };
}

/**
 * Posts of a story that retell a report with its facts changed. The report is what verified accounts
 * said in the story; with none, the story's first post, whose word is worth less.
 */
function changedFacts(ctx: StoryContext, officialIds: Set<string>): { change: FactChange; posts: string[]; source: { handle: string; verified: boolean } } | null {
  const sorted = ctx.posts.slice().sort((a, b) => a.t - b.t);
  const inside = sorted.filter((p) => officialIds.has(p.post.id) && readStance(p.post.text).stance === "repeats");
  const verified = inside.length > 0;
  const reports = verified ? inside : sorted.slice(0, 1);
  if (!reports.length) return null;
  const texts = reports.map((p) => p.post.text);
  const since = reports[0].t;
  const hits: { id: string; c: FactChange }[] = [];
  for (const p of sorted) {
    if (p.t < since || reports.includes(p) || readStance(p.post.text).stance !== "repeats" || doubtsClaim(p.post.text)) continue;
    const c = factChange(p.post.text, texts, verified);
    if (c) hits.push({ id: p.post.id, c });
  }
  if (!hits.length) return null;
  const lead = hits.find((h) => h.c.clear) ?? hits[0];
  const first = reports[0].post;
  return { change: lead.c, posts: hits.map((h) => h.id), source: { handle: ctx.accounts.get(first.authorId)?.handle ?? "unknown", verified } };
}
