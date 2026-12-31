/**
 * Does a post make a claim that matters if it is wrong? Read from its words alone, in English and
 * Hindi: harm to people, money or private details, a link to follow, something official, something
 * stopping, health. It says nothing about whether the claim is true. The watcher uses it twice:
 * a group of posts that names nobody is still a story when most of them make such a claim, and a
 * post on its own is worth a check when the claim is about harm or has two such parts.
 */
import { doubtsClaim, readStance } from "./stance";
import { warnsOfScam } from "./scam";

export type RiskPart = "harm" | "money" | "link" | "official" | "stopping" | "health";

const PARTS: [RiskPart, RegExp][] = [
  [
    "harm",
    /\b(?:dead|died|dies|deaths?|kill(?:ed|s|ing)?|injur\w+|wounded|casualt\w+|collaps\w+|crack(?:s|ed)? (?:in|on|appear\w*)|explo\w+|blasts?|bomb\w*|poison\w*|toxic|contaminat\w+|kidnap\w*|abduct\w*|child lifters?|missing (?:child\w*|girls?|boys?|people)|attack(?:ed|s)?|riots?|mobs?|stampede|outbreak|epidemic|gas leak|radiation|drown\w*|electrocut\w*|unsafe|life.threatening)\b|मौत|मरे|मारे गए|मर ग|घायल|ज़ख्मी|जख्मी|दरार|ढह|गिर (?:सकत|जा|ग|पड़)|जहर|ज़हर|विस्फोट|धमाका|बम|अपहरण|बच्चा चोर|दंगा|दंगे|हमला|भगदड़|महामारी|लापता|जानलेवा/iu,
  ],
  [
    "money",
    /(?:₹|\brs\.?|\binr)\s*\d|\b(?:pay|deposit|withdraw\w*|bank accounts?|savings|otp|kyc|upi|pin|cvv|lottery|prize|refund|cashback|loan|registration fee|processing fee|ration card|pension|subsidy)\b|रुपये|रुपए|पैसे|खाता|खाते|ओटीपी|केवाईसी|लॉटरी|इनाम|लोन|शुल्क|पेंशन|राशन/iu,
  ],
  ["link", /https?:\/\/\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|in|org|net|info|xyz|top|site|online|link|shop|club|live|app|co|example)\b(?:\/\S*)?|\b(?:click|tap|open|visit|on|use|the|this)\s+(?:the |this |on )*link\b|लिंक/iu],
  [
    "official",
    /\b(?:government|govt|police|court|minist(?:ry|er)|mayor|collector|commissioner|department|municipal\w*|council|corporation|authorit(?:y|ies)|election|polling|ballot|army|customs|tax office|railways?|electricity (?:board|office)|power (?:board|company)|water (?:board|company)|hospital|bank)\b|सरकार|पुलिस|अदालत|मंत्री|मंत्रालय|विभाग|निगम|प्रशासन|चुनाव|मतदान|बैंक|अस्पताल|बिजली बोर्ड|रेलवे/iu,
  ],
  [
    "stopping",
    /\b(?:shut(?:s|ting)?(?: down)?|clos(?:ed|ing|ure)|banned|ban on|curfew|lockdown|cancel\w*|disconnect\w*|cut off|suspend\w*|blocked|evacuat\w*|strike|no (?:power|water|fuel|petrol|supply))\b|बंद|कर्फ्यू|लॉकडाउन|रद्द|काट दी|कट जाए|हड़ताल|खाली कर/iu,
  ],
  ["health", /\b(?:cures?|vaccin\w+|medicines?|tablets?|cancer|diabetes|dengue|malaria|covid|cholera|snake ?bite|heart attack|antidote|side effects?|infect\w+|virus)\b|दवा|टीका|वैक्सीन|इलाज|कैंसर|डेंगू|मलेरिया|कोरोना|सांप के काट|संक्रम|वायरस/iu],
];

export function riskParts(text: string): RiskPart[] {
  return PARTS.filter(([, re]) => re.test(text)).map(([p]) => p);
}

/** A post on its own that is worth checking now: about harm, or two parts at once. Warnings, denials and questions are not claims. */
export function riskyClaim(text: string): boolean {
  if (readStance(text).stance !== "repeats" || doubtsClaim(text) || warnsOfScam(text)) return false;
  const p = riskParts(text);
  return p.includes("harm") || p.length >= 2;
}

/** A group of posts that names nobody still tells a story when at least half of them make a claim that matters. */
export function groupMakesClaim(texts: string[]): boolean {
  const said = texts.filter((t) => t.trim());
  return said.length > 0 && said.filter((t) => riskParts(t).some((p) => p !== "link")).length * 2 >= said.length;
}
