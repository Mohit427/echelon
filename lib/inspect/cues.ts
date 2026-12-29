/**
 * Wording that disinformation leans on, found by rules (no model): what a reader should notice.
 * These are cues, not a verdict: genuine alerts can be urgent too.
 */
const CUES: [RegExp, string][] = [
  [/\b(forward|share|send)\b.{0,30}\b(everyone|all|every group|maximum|as many)\b|फॉरवर्ड|शेयर करें|सबको भेजें/i, "Asks you to forward it to everyone"],
  [/\b(urgent|breaking|alert|warning|immediately|right now)\b|ज़रूरी|तुरंत|सावधान/i, "Urgent, alarm wording"],
  [/\b(?:they|media|officials?|(?:the )?government|authorities|police|doctors) (?:(?:is|are) hiding|don'?t want you to know)\b|\b(?:what|the truth) (?:they|the media) (?:won'?t|will not) (?:tell|show)|\bbefore (?:it'?s|they|it gets|this gets) (?:delete|taken down|removed|banned)/i, "Claims it is being hidden from you"],
  [/\b(100%|guaranteed|confirmed by (?:a )?(?:doctor|scientist|official)s?)\b/i, "Absolute certainty with no source"],
  [/!{2,}|\?{3,}/, "Heavy punctuation"],
  [/\b(my (?:uncle|cousin|friend|neighbour)|a friend (?:in|at|who))\b/i, "Second-hand source (a friend of a friend)"],
];

export function wordingCues(text: string): string[] {
  const out = CUES.filter(([re]) => re.test(text)).map(([, label]) => label);
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length > 30 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.4) out.push("Mostly capital letters");
  if (!/https?:\/\/|\bsource\b|\baccording to\b|के अनुसार/i.test(text) && text.length > 60) out.push("Names no source");
  return out;
}
