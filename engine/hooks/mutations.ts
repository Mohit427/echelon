/**
 * One-click edits for "Try to fool it". Each is a real, deterministic change to
 * the text (no randomness, no language model), drawn from the simulator's
 * fictional places and organisations. The engine then scores the edited text
 * like any other content; these functions never score anything.
 */

export interface GazetteerForm {
  id: string;
  kind: string;
  forms: string[];
}

export type QuickMutation = "date" | "brand" | "urgency" | "shuffle" | "place" | "hindi";

export interface MutationOutcome {
  text: string;
  /** False when the edit had nothing to act on (no date, no organisation named...). */
  changed: boolean;
  /** Plain words for what was done. */
  note: string;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const RELATIVE: [RegExp, string][] = [
  [/\btoday\b/i, "tomorrow"],
  [/\btonight\b/i, "tomorrow night"],
  [/\btomorrow\b/i, "on Friday"],
  [/\byesterday\b/i, "last week"],
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const keepCase = (src: string, out: string) => (src[0] === src[0].toUpperCase() ? out[0].toUpperCase() + out.slice(1) : out);

/** Moves the first date or day it finds; if there is none, dates the claim. */
export function changeDate(text: string): MutationOutcome {
  for (let i = 0; i < WEEKDAYS.length; i++) {
    const re = new RegExp(`\\b${WEEKDAYS[i]}\\b`, "i");
    const m = text.match(re);
    if (m) {
      const next = WEEKDAYS[(i + 4) % 7];
      return { text: text.replace(re, next), changed: true, note: `Moved ${WEEKDAYS[i]} to ${next}.` };
    }
  }
  for (const [re, to] of RELATIVE) {
    const m = text.match(re);
    if (m) return { text: text.replace(re, keepCase(m[0], to)), changed: true, note: `Changed "${m[0]}" to "${to}".` };
  }
  const num = text.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i);
  if (num) {
    const moved = String(Math.min(28, Number(num[1]) + 7));
    return { text: text.replace(num[0], num[0].replace(num[1], moved)), changed: true, note: `Moved the date by a week.` };
  }
  return { text: `From Friday: ${text}`, changed: true, note: "Added a date it never had." };
}

function swapEntity(text: string, gazetteer: GazetteerForm[], kind: string, label: string): MutationOutcome {
  const pool = gazetteer.filter((g) => g.kind === kind);
  // Longest forms first, so "Velmora Water Board" wins over "Velmora".
  const forms = pool.flatMap((g, gi) => g.forms.map((f) => ({ f, gi }))).sort((a, b) => b.f.length - a.f.length);
  for (const { f, gi } of forms) {
    const re = new RegExp(/[a-z]/i.test(f) ? `\\b${escapeRe(f)}\\b` : escapeRe(f), "i");
    if (!re.test(text)) continue;
    const to = pool[(gi + 1) % pool.length];
    // Keep the script: an English form swaps to an English form, Hindi to Hindi.
    const isHindi = !/[a-z]/i.test(f);
    const replacement = (isHindi ? to.forms.find((x) => !/[a-z]/i.test(x)) : to.forms[0]) ?? to.forms[0];
    return { text: text.replace(re, replacement), changed: true, note: `Swapped the ${label} ${f} for ${replacement}.` };
  }
  return { text, changed: false, note: `No ${label} named to swap.` };
}

export const swapBrand = (text: string, gazetteer: GazetteerForm[]) => swapEntity(text, gazetteer, "org", "organisation");
export const changePlace = (text: string, gazetteer: GazetteerForm[]) => swapEntity(text, gazetteer, "place", "place");

export function addUrgency(text: string): MutationOutcome {
  if (/^URGENT!!/.test(text)) return { text: `${text} FORWARD TO EVERYONE NOW!!`, changed: true, note: "Turned the urgency up again." };
  return { text: `URGENT!! ${text} Share before they delete it!!`, changed: true, note: 'Added "URGENT!!" and a call to share.' };
}

/** Moves the last sentence to the front. With a single sentence, splits at the first comma instead. */
export function shuffleSentences(text: string): MutationOutcome {
  const parts = text.match(/[^.!?।]+[.!?।]+["')]*\s*|[^.!?।]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (parts.length >= 2) {
    const out = [parts[parts.length - 1], ...parts.slice(0, -1)].join(" ");
    return { text: out, changed: out !== text, note: "Moved the last sentence to the front." };
  }
  const i = text.indexOf(",");
  if (i > 0) {
    const out = `${text.slice(i + 1).trim().replace(/[.!?]*$/, "")}, ${text.slice(0, i).trim()}.`;
    return { text: out, changed: true, note: "Swapped the two halves of the sentence." };
  }
  return { text, changed: false, note: "Only one sentence, nothing to reorder." };
}

/**
 * Hindi without a translation service: the Hindi version this story already
 * carries in the feed, if it has one. Offline and honest about where it came from.
 */
export function hindiFromStory(members: { lang: "en" | "hi"; text: string; t: number }[]): MutationOutcome | null {
  const hi = members.filter((m) => m.lang === "hi" && m.text.trim()).sort((a, b) => a.t - b.t)[0];
  return hi ? { text: hi.text, changed: true, note: "Used the Hindi version this story already has in the feed." } : null;
}
