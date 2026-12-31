/**
 * Attack the city: a lie somebody wrote, spread by whoever they picked, judged by the same five agents and
 * the same judge as every other story.
 *
 * The attack is simulated: these posts and the accounts that share them are made here, from what the person
 * chose. The answer is not. The agents get only the posts, the accounts' histories, the picture's own bytes,
 * the photo archive, the published fact-checks and what the city's official accounts said, and nothing tells
 * them that it is an attack. Whatever they answer is shown, including when they are fooled.
 *
 * Nothing here joins the watched feed.
 */
import type { Account, AgentName, Evidence, Media, Post } from "../contracts";
import { callOf, type Call } from "../contracts/call";
import { TRUST } from "../agents/agents";
import type { StoryContext } from "../agents/types";
import { SPOT_POSTS } from "../city/run";
import { simhash64 } from "../fingerprint";
import { buildJourney } from "../lineage/journey";
import { bestImagePair } from "../lineage/edgeLabel";
import { buildLineage } from "../lineage/tree";
import type { EnginePost, ImageFeature } from "../narratives/features";
import { verifyStory, type VerificationResult } from "../router/router";

export type Spreader = "one" | "swarm" | "official";

export interface AttackPlan {
  lie: string;
  who: Spreader;
  /** Other people the attacker got to post it too, in the first minutes. */
  pushes: number;
  /** A second wording with "URGENT!!" in front. */
  urgent: boolean;
  /** The lie in Hindi, when it was translated. */
  hindi: string | null;
}

export interface AttackBase extends Omit<StoryContext, "posts" | "journey" | "officials" | "storyId" | "live" | "stance"> {
  /** When the first post goes up. */
  start: number;
  /** Posts by verified accounts. */
  officials: EnginePost[];
  /** Feed posts with a picture, oldest first: where an edited picture's original is looked for. */
  pictured: EnginePost[];
  picture: { media: Media; feature: ImageFeature } | null;
  link: (text: string) => string[];
  /** The meaning of a text, or null when it could not be read here. */
  meaning: (text: string) => Float32Array | null;
  dim: number;
}

/** One agent's answer, for its ring. */
export interface AttackFinding {
  agent: AgentName;
  /** proof: something against the post. clear: it looked and found nothing. trusted: something that speaks for the post. none: nothing to look at, or not run. */
  kind: "proof" | "clear" | "trusted" | "none";
  answer: string;
}

export interface AttackResult {
  call: Call;
  label: VerificationResult["verdict"]["label"];
  probability: number;
  explanation: string;
  findings: AttackFinding[];
  /** Minutes from the first post to the check that gave this answer. */
  minutes: number;
  /** Posts carrying the lie at that check. */
  seen: number;
  evidence: Evidence[];
}

const MIN = 60_000;
const DAY = 86_400_000;
const YEAR = 365 * DAY;
/** The feed is read this often, as in the watched stories' own replay. */
export const READ_EVERY = 5 * MIN;
/** The watch stops here if nothing was found. */
export const WATCH_FOR = 30 * MIN;
/** The fake accounts: how many, and how many of them are new. */
export const SWARM = { accounts: 24, fresh: 21 } as const;
const APPS = ["chirp", "relay", "reel"] as const;
const ENDINGS = ["", " Share fast!", " 😱", " Tell everyone.", "!!", " Please forward."];

/** Repeatable numbers from the lie itself, so the same attack always runs the same way. */
function dice(seed: string) {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.codePointAt(0)!, 16777619) >>> 0;
  s = (s % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function attackPosts(plan: AttackPlan, base: AttackBase): { posts: EnginePost[]; accounts: Map<string, Account> } {
  const roll = dice(plan.lie + plan.who);
  const accounts = new Map(base.accounts);
  // Everyday people of the city who pass things on: real feed accounts, none new and none verified.
  const people = [...base.accounts.values()].filter((a) => !a.verified && base.simStart - Date.parse(a.createdAt) > YEAR);
  const used = new Set<string>();
  const person = () => {
    for (let i = 0; i < 50; i++) {
      const a = people[Math.floor(roll() * people.length)];
      if (a && !used.has(a.id)) {
        used.add(a.id);
        return a;
      }
    }
    return people[Math.floor(roll() * people.length)];
  };
  const posts: EnginePost[] = [];
  const known = new Map<string, { embedding: Float32Array; entities: string[] }>();
  const reading = (text: string, claim: string) => {
    let r = known.get(text);
    if (!r) known.set(text, (r = { embedding: base.meaning(claim) ?? new Float32Array(base.dim), entities: base.link(text) }));
    return r;
  };
  const say = (account: Account, minute: number, text: string, lang: Post["lang"], parent: EnginePost | null = null) => {
    const id = `ATTACK-${posts.length + 1}`;
    const t = base.start + Math.round(minute * MIN);
    const pic = base.picture;
    const post: Post = {
      id,
      platform: account.platform,
      authorId: account.id,
      createdAt: new Date(t).toISOString(),
      text,
      lang,
      media: pic ? [pic.media] : [],
      parentId: parent?.post.id ?? null,
      relation: parent ? (account.platform === "relay" ? "forward" : "repost") : "none",
      forwardCount: 0,
    };
    const p: EnginePost = {
      post,
      t,
      f: { postId: id, ...reading(text, lang === "hi" ? text : plan.lie), simhash: simhash64(text), images: pic ? [pic.feature] : [] },
    };
    posts.push(p);
    return p;
  };

  if (plan.who === "swarm")
    for (let i = 0; i < SWARM.accounts; i++) {
      const age = i < SWARM.fresh ? 9 + roll() * 6 : 400 + roll() * 900;
      const a: Account = {
        id: `ATTACK-A${i + 1}`,
        platform: APPS[i % 3],
        handle: `velmora_news${100 + Math.floor(roll() * 900)}`,
        displayName: `Velmora News ${i + 1}`,
        createdAt: new Date(base.simStart - age * DAY).toISOString(),
        followers: Math.floor(roll() * 60),
        postsTotal: Math.floor(roll() * 40),
        verified: false,
        bio: "",
      };
      accounts.set(a.id, a);
      say(a, i ? roll() * 3 : 0, i ? plan.lie + ENDINGS[i % ENDINGS.length] : plan.lie, "en");
    }
  else {
    const hacked = [...base.accounts.values()].find((a) => a.handle === "VelmoraPortOffice" && a.verified);
    say(plan.who === "official" && hacked ? hacked : person(), 0, plan.lie, "en");
  }
  for (let i = 0; i < plan.pushes; i++) say(person(), 1.5 + i * 0.6, plan.lie, "en");
  if (plan.urgent) say(person(), 3.6, `URGENT!! ${plan.lie}`, "en");
  if (plan.hindi) say(person(), 4, plan.hindi, "hi");

  // Then people pass it on, faster as it grows.
  const seeds = posts.slice();
  for (let m = 2; m < WATCH_FOR / MIN; m += 1.4 / (1 + m / 9)) {
    const from = seeds[Math.floor(roll() * seeds.length)];
    const at = Math.max(m, (from.t - base.start) / MIN + 0.4);
    say(person(), at, from.post.text, from.post.lang, from);
  }
  posts.sort((a, b) => a.t - b.t || a.post.id.localeCompare(b.post.id));
  return { posts, accounts };
}

/** The oldest feed post with the same picture, before any cropping or stamping. */
export function originalOf(feature: ImageFeature, pictured: EnginePost[]): EnginePost | null {
  const probe = { f: { images: [feature] } } as EnginePost;
  for (const p of pictured) {
    const r = bestImagePair(p, probe);
    if (r && Math.min(r.direct, r.viaCrop) <= 10) return p;
  }
  return null;
}

export async function runAttack(plan: AttackPlan, base: AttackBase): Promise<AttackResult> {
  const { posts, accounts } = attackPosts(plan, base);
  const { start, officials, pictured, picture, ...context } = base;
  const first = posts[0];
  const original = picture ? originalOf(picture.feature, pictured) : null;
  const pair = original ? [original, first] : [first];
  const journey = buildJourney(buildLineage(pair) ?? { rootId: pair[0].post.id, edges: [] }, pair.map((p) => p.post));
  let result: VerificationResult | null = null;
  let call: Call = "needs_human";
  let at = start;
  let seen = 0;
  for (let t = start + READ_EVERY; t <= start + WATCH_FOR; t += READ_EVERY) {
    const now = posts.filter((p) => p.t <= t);
    if (now.length < SPOT_POSTS) continue;
    result = await verifyStory({
      ...context,
      accounts,
      storyId: "attack",
      posts: now,
      journey,
      officials: () => officials.map((o) => ({ postId: o.post.id, handle: accounts.get(o.post.authorId)!.handle, text: o.post.text, embedding: o.f.embedding })),
    });
    call = callOf(result.verdict.label, result.verdict.abstained);
    at = t;
    seen = now.length;
    if (call === "fake" || call === "misleading") break;
  }
  if (!result) throw new Error("The attack never reached enough people to be read");
  const read = base.meaning(plan.lie) !== null;
  return {
    call,
    label: result.verdict.label,
    probability: result.verdict.probability,
    explanation: result.verdict.explanationEn,
    findings: findings(result.evidence, { base, accounts, posts: posts.filter((p) => p.t <= at), read }),
    minutes: Math.round((at - start) / MIN),
    seen,
    evidence: result.evidence,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** Each agent's records in one short answer. Every sentence restates a record; none adds to it. */
export function findings(all: Evidence[], ctx: { base: AttackBase; accounts: Map<string, Account>; posts: EnginePost[]; read: boolean }): AttackFinding[] {
  const ok = (signal: string) => all.find((e) => e.signal === signal && e.status === "ok");
  const against = (e?: Evidence) => e?.direction === "supports_false" && e.strength >= 0.3;
  const pic = ctx.base.picture !== null;
  const noPic = (agent: AgentName): AttackFinding => ({ agent, kind: "none", answer: "There is no picture to check." });

  const media = (): AttackFinding => {
    if (!pic) return noPic("media_forensics");
    const edit = ok("image_edit_lineage");
    if (against(edit)) return { agent: "media_forensics", kind: "proof", answer: /stamped/.test(edit!.reason) ? "Yes. New words were stamped onto the original photo." : "Yes. The original photo was cropped." };
    const ela = ok("error_level");
    if (!ela) return { agent: "media_forensics", kind: "none", answer: "The picture could not be checked." };
    return { agent: "media_forensics", kind: "clear", answer: ela.direction === "supports_false" ? "Parts of it look uneven, but that proves nothing alone." : "No edits found." };
  };
  const archive = (): AttackFinding => {
    if (!pic) return noPic("provenance");
    const m = ok("archive_match");
    const item = ctx.base.archive.find((a) => a.id === m?.artifacts?.matchedItemId);
    if (against(m) && item) return { agent: "provenance", kind: "proof", answer: `Yes, in ${item.year}: ${item.caption}` };
    return m ? { agent: "provenance", kind: "clear", answer: `Not in the photo archive.` } : { agent: "provenance", kind: "none", answer: "The archive could not be searched." };
  };
  const claim = (): AttackFinding => {
    const said = ok("contradiction");
    const checked = ok("fact_check_match");
    const fc = ctx.base.factChecks.find((f) => f.id === checked?.artifacts?.matchedItemId);
    if (against(said)) return { agent: "claim_check", kind: "proof", answer: clip(said!.reason, 150) };
    if (against(checked) && fc) return { agent: "claim_check", kind: "proof", answer: fc.lang === "en" ? `No. ${clip(fc.summary, 150)}` : `No. ${fc.outlet} rated this claim ${fc.rating}.` };
    if (said?.direction === "supports_true") return { agent: "claim_check", kind: "trusted", answer: clip(said.reason, 150) };
    if (checked?.direction === "supports_true" && fc) return { agent: "claim_check", kind: "trusted", answer: `A fact-check rated a claim like this true.` };
    if (ok("date_changed")) return { agent: "claim_check", kind: "proof", answer: "The date was changed from the original post." };
    return { agent: "claim_check", kind: "clear", answer: ctx.read ? "No fact-check or official post matched it." : "Nothing matched its words. Its meaning was not compared." };
  };
  const source = (): AttackFinding => {
    const root = ok("patient_zero");
    const young = ok("new_accounts");
    const a = ctx.accounts.get(ctx.posts[0].post.authorId)!;
    const days = Math.round((ctx.base.simStart - Date.parse(a.createdAt)) / DAY);
    const age = days >= 365 ? `${Math.floor(days / 365)} ${days >= 730 ? "years" : "year"} old` : `${days} days old`;
    if (root?.direction === "supports_true" && root.strength < TRUST.full) return { agent: "source_reputation", kind: "clear", answer: `@${a.handle}, a verified account ${age}. Its own picture was edited, so that counts for less.` };
    if (root?.direction === "supports_true") return { agent: "source_reputation", kind: "trusted", answer: `@${a.handle}, a verified account ${age}. It looks trustworthy.` };
    if (against(root) || against(young)) return { agent: "source_reputation", kind: "proof", answer: `An account ${age}. ${pct(Number(young?.value ?? 0))} of the accounts sharing it are new.` };
    return { agent: "source_reputation", kind: "clear", answer: `An ordinary account, ${age}.` };
  };
  const together = (): AttackFinding => {
    const s = ok("coordination_score");
    if (!s) return { agent: "coordination", kind: "none", answer: "This could not be measured." };
    if (against(s)) return { agent: "coordination", kind: "proof", answer: `No. ${clip(s.reason.replace(/ A second sign agrees: .*$/, "").replace(/^Spread looks coordinated \((\d+%)\): /, "Coordination scores $1: "), 150)}` };
    // Posted in step, but nothing else ties the accounts together: a crowd looks the same, so it is not proof.
    if (s.direction === "supports_false") return { agent: "coordination", kind: "clear", answer: `Not clear. They posted almost together (${pct(Number(s.value))}), but a real crowd does that too.` };
    return { agent: "coordination", kind: "clear", answer: `Yes, as far as it can tell. Coordination scores ${pct(Number(s.value))}.` };
  };
  return [media(), archive(), claim(), source(), together()];
}
