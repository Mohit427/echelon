/**
 * Kinds of fraud and quackery that consumer and health authorities warn about everywhere, told by
 * their build rather than their words: what is offered, and what is asked for. One part alone is
 * ordinary (jobs do charge exam fees, people do share remedies), so every part must be there.
 * Reads what the post says; it does not know whether the named organisation exists.
 */
export interface ScamReading {
  kind: "advance_fee" | "credentials" | "miracle_cure";
  why: string;
  cues: string[];
}

const OFFER = /\b(hiring|vacanc\w+|recruit\w*|jobs?|lottery|prize|winners?|won|lucky draw|loans?|grants?|subsid\w+|scholarships?|cashback|refunds?|gift|voucher|reward|free (?:laptops?|phones?|recharge|ration|scooters?|data))\b|नौकरी|भर्ती|लॉटरी|इनाम|लोन|मुफ्त|मुफ़्त/i;
const PAY = /\b(?:pay|send|deposit|transfer)\b[^.!?]{0,40}(?:₹|\brs\.?|\binr|\brupees|\bfee|\bcharges?)|(?:₹|\brs\.?|\binr)\s*[\d,]+[^.!?]{0,30}\b(?:registration|processing|booking|joining|activation|advance|token|deposit|only)\b|\b(?:registration|processing|activation|joining|advance) (?:fee|charge|payment)|(?:शुल्क|फीस|रुपये)[^।!?]{0,25}(?:भेजें|जमा|दें)/i;
const LURE = /\b(no (?:interview|exam|test|documents?|experience|questions|verification)|without (?:an? )?(?:interview|exam|test|documents?|verification)|guaranteed|instant(?:ly)?|assured|limited (?:seats?|slots?|period)|(?:book|confirm|reserve|secure|block) your (?:seat|slot|place|prize)|last (?:day|date|chance)|only today|today only|hurry|first \d+ (?:people|users|callers|applicants)|within (?:the )?\d+ (?:minutes|hours))\b|बिना (?:इंटरव्यू|परीक्षा)|आखिरी (?:दिन|मौका)|जल्दी करें/i;
const SECRET = /\b(otp|pin|cvv|password|card (?:number|details)|account (?:number|details)|kyc|aadhaa?r|upi)\b|ओटीपी|पासवर्ड|केवाईसी/i;
const ASK_SECRET = /\b(?:share|send|enter|give|update|verify|confirm|submit|click|reply|tell)\b[^.!?]{0,50}\b(?:otp|pin|cvv|password|card|account|kyc|aadhaa?r|upi|link)\b|(?:ओटीपी|केवाईसी|पासवर्ड)[^।!?]{0,30}(?:भेजें|बताएं|दें|अपडेट)/i;
const THREAT = /\b(?:block\w*|suspend\w*|deactivat\w*|disconnect\w*|freez\w*|frozen|clos\w+|cut off|expire\w*|cancel\w*)\b|बंद (?:हो|कर)|ब्लॉक/i;
const DISEASE = /\b(cancer|diabetes|dengue|malaria|covid|corona\w*|tuberculosis|tb|hiv|aids|asthma|kidney\w*|heart (?:attack|disease|blockage)|blood pressure|cholera|typhoid|arthritis|paralysis|hepatitis|jaundice|chikungunya|flu)\b|कैंसर|डायबिटीज|मधुमेह|डेंगू|मलेरिया|कोरोना|टीबी|पीलिया/i;
const CURE = /\b(cures?|cured|heals?|healed|removes?|reverses?|ends?|destroys?|kills?|melts?|dissolves?)\b|ठीक (?:हो|कर)|इलाज|खत्म/i;
const REMEDY = /\b(water|juice|leaf|leaves|seeds?|tea|oil|garlic|onion|lemon|turmeric|ginger|honey|salt|soda|herb\w*|root|powder|milk|vinegar|spice\w*|peel|paste|drink|kadha|urine|steam)\b|पानी|रस|पत्त\S*|बीज|तेल|लहसुन|प्याज|नींबू|हल्दी|अदरक|शहद|काढ़ा/i;
const OVERCLAIM = /\bin (?:just |only )?(?:\d+|one|two|three|four|five|seven|ten) (?:minutes?|hours?|days?|weeks?|nights?)\b|\b(?:overnight|100 ?%|permanent\w*|completely|forever|guaranteed|proved|proven|miracle|no (?:need|medicine|side effects)|without (?:medicine|surgery|hospital)|(?:doctors?|hospitals?|pharma\w*|companies)[^.!?]{0,30}(?:hid\w+|don'?t want|won'?t tell|secret))\b|(?:\d+|एक|दो|तीन|सात) (?:दिन|घंटे|हफ्ते) में|जड़ से/i;
/** Posts that warn about a scam use all its words. */
const WARNS = /\b(scams?|scammers?|fraud\w*|beware|be careful|do ?n[o']t (?:pay|click|share|send|fall|believe|trust|try)|never (?:pay|share|click|ask|asks)|phishing|quack\w*|no evidence|not a cure|does not cure|doesn'?t cure|see a doctor|consult)\b|धोखा|ठगी|सावधान/i;

const cue = (t: string, re: RegExp) => t.match(re)?.[0].trim() ?? null;
const all = (t: string, res: RegExp[]) => {
  const c = res.map((r) => cue(t, r));
  return c.every(Boolean) ? (c as string[]) : null;
};

/** A post that warns about, asks about or reports a scam is not running one. */
export const warnsOfScam = (text: string) => WARNS.test(text);

export function readScam(text: string): ScamReading | null {
  if (WARNS.test(text)) return null;
  const fee = all(text, [OFFER, PAY, LURE]);
  if (fee) return { kind: "advance_fee", cues: fee, why: "It offers something and asks for money up front to get it, the build of an advance-fee scam" };
  const cred = all(text, [SECRET, ASK_SECRET, THREAT]);
  if (cred) return { kind: "credentials", cues: cred, why: "It threatens to cut something off unless people hand over private details, the build of a phishing message" };
  const cure = all(text, [DISEASE, CURE, REMEDY, OVERCLAIM]);
  if (cure) return { kind: "miracle_cure", cues: cure, why: "It promises that a home remedy cures a serious disease quickly or completely, the build of a false cure" };
  return null;
}
