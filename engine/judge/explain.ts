/**
 * Deterministic bilingual explanations, written only from evidence records.
 * No language model is involved, so nothing can be added that the evidence does not say.
 */
import type { Evidence, VerdictLabel } from "../contracts";

export const LABEL_EN: Record<VerdictLabel, string> = {
  likely_authentic: "Likely authentic",
  unverified: "Unverified",
  missing_context: "Missing context",
  manipulated_media: "Manipulated media",
  synthetic_media: "AI-generated media",
  coordinated_campaign: "Coordinated campaign",
  false_claim: "Fact-checked false",
};

export const LABEL_HI: Record<VerdictLabel, string> = {
  likely_authentic: "संभवतः सही",
  unverified: "पुष्टि नहीं हुई",
  missing_context: "संदर्भ गायब",
  manipulated_media: "छेड़छाड़ की गई तस्वीर",
  synthetic_media: "AI से बनी तस्वीर",
  coordinated_campaign: "संगठित अभियान",
  false_claim: "फ़ैक्ट-चेक में गलत",
};

const LEAD_EN: Record<VerdictLabel, string> = {
  likely_authentic: "This story looks genuine.",
  unverified: "Echelon could not reach a confident verdict on this story.",
  missing_context: "This story uses real material in a false setting.",
  manipulated_media: "This story rests on an edited image.",
  synthetic_media: "This story rests on an AI-generated image.",
  coordinated_campaign: "This story is being pushed by a coordinated group of accounts.",
  false_claim: "Fact-checkers have already examined this claim and found it false or misleading.",
};

const LEAD_HI: Record<VerdictLabel, string> = {
  likely_authentic: "यह खबर सही लगती है।",
  unverified: "एचेलॉन इस खबर पर पक्का फ़ैसला नहीं कर पाया।",
  missing_context: "यह खबर असली सामग्री को गलत संदर्भ में दिखाती है।",
  manipulated_media: "यह खबर एक बदली गई तस्वीर पर टिकी है।",
  synthetic_media: "यह खबर AI से बनी तस्वीर पर टिकी है।",
  coordinated_campaign: "यह खबर कई खातों द्वारा मिलकर फैलाई जा रही है।",
  false_claim: "फ़ैक्ट-चेक करने वाले इस दावे की जांच कर चुके हैं और इसे गलत या भ्रामक पाया है।",
};

/** One short Hindi sentence per signal, filled from the record's value. */
function reasonHi(e: Evidence): string {
  switch (e.signal) {
    case "coordination_score":
      return `फैलाव संगठित लगता है (स्कोर ${Math.round(Number(e.value) * 100)}%)।`;
    case "archive_match":
      return e.direction === "supports_false" ? `यही तस्वीर ${e.value} में पहले छप चुकी है, और आज की बताकर फैलाई जा रही है।` : "पुरानी तस्वीरों के संग्रह में कोई मेल नहीं मिला।";
    case "fact_check_match":
      if (e.artifacts?.stance === "refutes")
        return e.direction === "supports_true" ? "यह पोस्ट एक झूठे दावे का खंडन करती है, जिसे फ़ैक्ट-चेक भी गलत बताता है।" : "यह पोस्ट एक ऐसे दावे का खंडन करती है जिसे फ़ैक्ट-चेक सही बताता है।";
      return e.direction === "supports_true" ? "एक फ़ैक्ट-चेक इस दावे को सही बताता है।" : "एक फ़ैक्ट-चेक इस दावे को गलत या भ्रामक बताता है।";
    case "live_fact_check":
      if (e.direction === "neutral") return "";
      if (e.artifacts?.stance === "refutes")
        return e.direction === "supports_true" ? `यह पोस्ट एक ऐसे दावे का खंडन करती है जिसे ${e.artifacts.source?.publisher ?? "एक फ़ैक्ट-चेकर"} ने गलत बताया है।` : `यह पोस्ट एक ऐसे दावे का खंडन करती है जिसे ${e.artifacts.source?.publisher ?? "एक फ़ैक्ट-चेकर"} ने सही बताया है।`;
      return e.direction === "supports_true" ? `${e.artifacts.source?.publisher ?? "एक फ़ैक्ट-चेकर"} ने इस दावे को सही बताया है।` : `${e.artifacts.source?.publisher ?? "एक फ़ैक्ट-चेकर"} ने इस दावे को गलत या भ्रामक बताया है (“${e.artifacts.source?.rating ?? ""}”)।`;
    case "date_changed":
      return "बाद के संस्करणों में तारीख या समय बदला गया।";
    case "image_edit_lineage":
      return "बाद के संस्करण में तस्वीर काटी गई या उस पर नया लिखा गया।";
    case "error_level":
      return "तस्वीर के कुछ हिस्से बाकी से अलग तरह से संपीड़ित हैं, जो संपादन का संकेत हो सकता है।";
    case "patient_zero":
      return e.direction === "supports_true" ? `खबर एक पुराने, सत्यापित खाते @${e.value} से शुरू हुई।` : `खबर @${e.value} से शुरू हुई, जो नया खाता है।`;
    case "new_accounts":
      return `फैलाने वाले ${Math.round(Number(e.value) * 100)}% खाते 90 दिन से कम पुराने हैं।`;
    default:
      return "";
  }
}

/** The English reason up to the first sentence, without the method caveat. */
const firstSentence = (s: string) => s.split(/(?<=\.)\s/)[0];

export function explain(label: VerdictLabel, probability: number, abstained: boolean, top: Evidence[], all: Evidence[]) {
  const unchecked = all.filter((e) => e.status !== "ok").length;
  const conf = probability >= 0.995 ? "over 99" : String(Math.round(probability * 100));
  const leaning = label === "unverified" && !abstained;
  const en = [
    leaning ? "The evidence points against this story, but no single way it was made misleading stands out." : LEAD_EN[label],
    ...top.map((e) => firstSentence(e.reason)),
  ];
  const hi = [leaning ? "सबूत इस खबर के खिलाफ हैं, पर यह किस तरह भ्रामक बनाई गई, यह साफ़ नहीं है।" : LEAD_HI[label], ...top.map(reasonHi).filter(Boolean)];
  if (abstained) {
    en.push("The evidence is too thin or too mixed to call, so Echelon abstains rather than guess.");
    hi.push("सबूत कम या उलझे हुए हैं, इसलिए एचेलॉन अंदाज़ा लगाने के बजाय फ़ैसला नहीं देता।");
  } else {
    en.push(`Confidence ${conf}%.`);
    hi.push(`भरोसा ${conf === "over 99" ? "99% से अधिक" : conf + "%"}।`);
  }
  if (unchecked) {
    en.push(`${unchecked} ${unchecked === 1 ? "check was" : "checks were"} not run and count for nothing.`);
    hi.push(`${unchecked} जाँचें नहीं हो सकीं, और उनका फ़ैसले पर कोई असर नहीं है।`);
  }
  return { en: en.join(" "), hi: hi.join(" ") };
}
