/**
 * The triage queue: which story a human should look at first (prompt section 3.7).
 *   priority = harm × reach × confidence, plus a boost for a new story over a variant of a known one.
 * A story is one queue item however many posts it has ("1 story, 37 posts"). Each item says why it
 * is where it is, from its top two factors. High reach with low confidence goes to the
 * Needs a human lane, never to Fake: the lane is the judge's call, and triage never upgrades it.
 */
import type { Call } from "../contracts/call";

export type HarmClass = "health" | "elections" | "communal" | "disaster" | "finance_scam" | "public_services" | "other";

const HARM: [HarmClass, number, RegExp][] = [
  ["health", 1, /\b(poison|toxic|vaccine|hospital|doctor|oxygen|medicine|cure|flu|virus|outbreak|contaminat|boil water|drink)\w*|ज़हर|जहर|अस्पताल|डॉक्टर|दवा|ऑक्सीजन/i],
  ["elections", 1, /\b(election|vote|voting|ballot|evm|polling|candidate)\w*|चुनाव|वोट|मतदान/i],
  ["communal", 1, /\b(riot|mob|communal|temple|mosque|church|caste|religio)\w*|दंगा|मंदिर|मस्जिद/i],
  ["disaster", 0.9, /\b(flood|fire|earthquake|cyclone|landslide|collapse|missing|dead|death|evacuat|stampede)\w*|बाढ़|आग|भूकंप|लापता/i],
  ["finance_scam", 0.8, /\b(otp|bank|loan|lottery|refund|kyc|upi|account (?:blocked|closed)|scheme)\w*|बैंक|लॉटरी/i],
  ["public_services", 0.6, /\b(school|exam|power|electricity|water|tram|train|rail|bus|road|closed|shut|demolish)\w*|स्कूल|बिजली|पानी|बंद/i],
];
const URGENT = /\b(urgent|breaking|share (?:now|before)|forward to|immediately|right now|deleted|before it)\b|🚨|⚠️|तुरंत|जल्दी/i;

export interface TriageStory {
  storyId: string;
  call: Call;
  /** The judge's probability that the story misleads. */
  probability: number;
  texts: string[];
  posts: { t: number; followers: number; forwards: number }[];
  /** Whether this story is a variant of one already in the queue (lineage or merge). */
  variantOf?: string | null;
}

export interface TriageItem {
  storyId: string;
  lane: "flagged" | "needs_human";
  priority: number;
  harm: HarmClass;
  posts: number;
  why: string;
  factors: { harm: number; reach: number; growth: number; confidence: number; newStory: boolean };
}

export function harmOf(texts: string[]): { cls: HarmClass; score: number; urgent: boolean } {
  const all = texts.join(" \n ");
  let best: [HarmClass, number] = ["other", 0.3];
  for (const [cls, w, re] of HARM) if (w > best[1] && re.test(all)) best = [cls, w];
  const urgentShare = texts.filter((t) => URGENT.test(t)).length / Math.max(1, texts.length);
  return { cls: best[0], score: Math.min(1, best[1] + 0.2 * urgentShare), urgent: urgentShare >= 0.2 };
}

const HARM_EN: Record<HarmClass, string> = {
  health: "health harm",
  elections: "about an election",
  communal: "communal tension",
  disaster: "about a disaster",
  finance_scam: "a money scam",
  public_services: "public services",
  other: "general",
};

export function triage(stories: TriageStory[], now: number): TriageItem[] {
  const out: TriageItem[] = [];
  for (const s of stories) {
    if (s.call !== "fake" && s.call !== "misleading" && s.call !== "needs_human") continue;
    const h = harmOf(s.texts);
    const followers = s.posts.reduce((a, p) => a + p.followers, 0);
    const forwards = s.posts.reduce((a, p) => a + p.forwards, 0);
    // Reach: audience and forwards on a log scale, 0..1 (a million combined is 1).
    const reach = Math.min(1, Math.log10(1 + followers + 5 * forwards) / 6);
    const recent = s.posts.filter((p) => p.t > now - 30 * 60_000).length;
    const growth = s.posts.length ? recent / s.posts.length : 0;
    const confidence = s.call === "needs_human" ? 0.5 : s.probability;
    const newStory = !s.variantOf;
    const priority = h.score * (0.6 * reach + 0.4 * growth) * confidence + (newStory ? 0.05 : 0);
    const factors = [
      { k: "harm", v: h.score, line: `${HARM_EN[h.cls]}${h.urgent ? ", urgent wording" : ""}` },
      { k: "reach", v: reach, line: `${s.posts.length} posts reaching about ${followers >= 1000 ? `${Math.round(followers / 1000)}k` : followers} followers` },
      { k: "growth", v: growth, line: `${recent} posts in the last 30 minutes` },
      { k: "confidence", v: confidence, line: s.call === "needs_human" ? "the checks disagree" : `${Math.round(s.probability * 100)}% likely misleading` },
    ].sort((a, b) => b.v - a.v);
    out.push({
      storyId: s.storyId,
      lane: s.call === "needs_human" ? "needs_human" : "flagged",
      priority: Math.round(priority * 1000) / 1000,
      harm: h.cls,
      posts: s.posts.length,
      why: `${factors[0].line}; ${factors[1].line}.`,
      factors: { harm: h.score, reach, growth, confidence, newStory },
    });
  }
  return out.sort((a, b) => b.priority - a.priority);
}
