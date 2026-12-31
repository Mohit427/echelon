/**
 * Changed facts: does a post retell a report with a different number, time, date, place or outcome?
 * A changed copy shares nearly every word with the report it was made from, so closeness alone
 * would hand it the report's good name ("3 people treated" passed on as "300 people dead").
 *
 * The report compared against is what verified accounts in the feed said, or, when none spoke, the
 * story's first post. Numbers are compared like with like: people with people, clock times with
 * clock times. Reads words and digits in English and Hindi; it never decides which version is true,
 * only that they differ, and by how much.
 */
import { nameSpans } from "../narratives/autonames";
import { contentStems } from "./contradiction";

export type FactKind = "people" | "outcome" | "money" | "clock" | "date" | "amount" | "place";

export interface FactChange {
  kind: FactKind;
  /** As the report has it, and as this post has it, quoted. */
  from: string;
  to: string;
  /**
   * Clear: a schedule that moved, or a toll many times larger, against a verified account.
   * Otherwise it may be an honest update, and a person should look.
   */
  clear: boolean;
}

export interface Facts {
  people: Map<number, string>;
  /** Worst thing said to have happened to people: 0 nothing said, 1 hurt, 2 dead. */
  harm: 0 | 1 | 2;
  harmWord: string;
  money: Map<number, string>;
  clock: Map<number, string>;
  date: Map<string, string>;
  /** Other counted things, by the word counted. */
  amount: Map<string, Map<number, string>>;
  places: string[];
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, hundreds: 200, dozens: 24, thousands: 2000,
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, बीस: 20, पचास: 50, सौ: 100, सैकड़ों: 200, हजारों: 2000, हज़ारों: 2000,
};
const SCALE: Record<string, number> = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, million: 1e6, crore: 1e7, crores: 1e7, सौ: 100, हजार: 1e3, हज़ार: 1e3, लाख: 1e5, करोड़: 1e7 };
const DEAD = /^(dead|die[sd]?|death|deaths|kill|killed|kills|bodies|toll|fatalities|मौत|मौतें|मरे|मृत|मारे)$/;
const HURT = /^(hurt|injur\p{L}*|treated|wounded|hospitali[sz]ed|burn(?:s|ed|t)?|ill|sick|घायल|जख्मी|ज़ख्मी|बीमार|इलाज)$/u;
const PEOPLE = /^(people|persons?|residents|passengers|workers|students|children|kids|patients|pupils|villagers|fishermen|men|women|families|staff|लोग|लोगों|बच्चे|बच्चों|यात्री|मजदूर|छात्र|मरीज)$/;
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const MONTHS_HI: Record<string, number> = { जनवरी: 0, फरवरी: 1, मार्च: 2, अप्रैल: 3, मई: 4, जून: 5, जुलाई: 6, अगस्त: 7, सितंबर: 8, अक्टूबर: 9, नवंबर: 10, दिसंबर: 11 };
const DAYS = "monday tuesday wednesday thursday friday saturday sunday".split(" ");
const DAYS_HI: Record<string, number> = { सोमवार: 0, मंगलवार: 1, बुधवार: 2, गुरुवार: 3, शुक्रवार: 4, शनिवार: 5, रविवार: 6 };

const monthOf = (w: string) => MONTHS_HI[w] ?? (/^[a-z]+$/.test(w) && w.length >= 3 && /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?$/.test(w) ? MONTHS.indexOf(w.slice(0, 3)) : -1);
const digits = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));

/** Who is speaking, not what is said: "Harbour Police: the pier is open". */
export const speakerOf = (t: string) => t.match(/^\s*(?:urgent|breaking|update|alert)?\s*:?\s*([^:.!?।]{3,48}):\s/iu)?.[1] ?? "";

export function readFacts(text: string): Facts {
  const f: Facts = { people: new Map(), harm: 0, harmWord: "", money: new Map(), clock: new Map(), date: new Map(), amount: new Map(), places: nameSpans(text.replace(speakerOf(text), " ")) };
  let t = digits(text.replace(/https?:\/\/\S+|\b[\w-]+(?:\.[\w-]+)+\b(?=\/|\s|$)/g, (m) => (/^\d+(\.\d+)?$/.test(m) ? m : " "))).toLowerCase();
  t = t.replace(/(\d),(?=\d{2,3}\b)/g, "$1");
  // Clock times first, so "10 pm" is not ten of something.
  t = t.replace(/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\b\.?|\b(\d{1,2}):(\d{2})\b/g, (m, h, mi, ap, h2, m2) => {
    const v = ap ? ((Number(h) % 12) + (ap === "p" ? 12 : 0)) * 60 + Number(mi ?? 0) : Number(h2) * 60 + Number(m2);
    f.clock.set(v, m.trim());
    return " ";
  });
  // Dates: "12 to 31 December", "December 12", weekdays. A range counts as both its ends.
  const month = "([a-z]{3,9}|[\\p{L}\\p{M}]{2,10})";
  const setDate = (d: string | undefined, w: string, said: string) => {
    const mo = monthOf(w);
    if (mo < 0 || !d || Number(d) < 1 || Number(d) > 31) return false;
    f.date.set(`${mo}/${Number(d)}`, said.trim());
    return true;
  };
  t = t.replace(new RegExp(`(?<![\\d.])(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:to|and|or|-|–|—|से|और)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+${month}`, "gu"), (m, a, b, w) => (setDate(a, w, m) && setDate(b, w, m) ? " " : m));
  t = t.replace(new RegExp(`(?<![\\d.])(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}(?![\\p{L}\\p{M}])`, "gu"), (m, a, w) => (setDate(a, w, m) ? " " : m));
  t = t.replace(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*:)/g, (m, w, a) => (setDate(a, w, m) ? " " : m));
  const words = t.match(/₹|[\p{L}\p{M}]+|\d+(?:\.\d+)?/gu) ?? [];
  for (const w of words) {
    const d = DAYS_HI[w] ?? DAYS.indexOf(w);
    if (d >= 0) f.date.set(`d${d}`, w);
    if (DEAD.test(w)) [f.harm, f.harmWord] = [2, w];
    else if (f.harm < 1 && HURT.test(w)) [f.harm, f.harmWord] = [1, w];
  }
  for (let i = 0; i < words.length; i++) {
    let v = /^\d/.test(words[i]) ? Number(words[i]) : WORD_NUMBERS[words[i]];
    if (v === undefined) continue;
    let k = i + 1;
    if (SCALE[words[k]] !== undefined) v *= SCALE[words[k++]];
    const near = words.slice(k, k + 3).filter((w) => !/^\d/.test(w));
    const said = words.slice(i, Math.min(words.length, k + 1)).join(" ");
    // "one" and "एक" are usually articles ("one more thing"), so they count only right before people.
    if (v === 1 && !PEOPLE.test(near[0] ?? "")) continue;
    if (/^(rs|inr|₹|rupees)$/.test(words[i - 1] ?? "") || /^(rs|rupees?|रुपये|रुपए)$/.test(near[0] ?? "")) f.money.set(v, `rs ${v}`);
    else if (near.some((w) => PEOPLE.test(w) || DEAD.test(w) || HURT.test(w))) f.people.set(v, said);
    else if (near[0] && near[0].length >= 3) {
      const unit = near[0].slice(0, 5);
      f.amount.set(unit, (f.amount.get(unit) ?? new Map()).set(v, said));
    }
    i = k - 1;
  }
  return f;
}

const has = <K, V>(m: Map<K, V>) => m.size > 0;
/** Values the post gives that no report gives, where the reports give some of the same kind. */
function novel<K>(mine: Map<K, string>, theirs: Map<K, string>[]): { to: string; key: K; from: string; keys: K[] } | null {
  const all = theirs.flatMap((m) => [...m]);
  if (!all.length) return null;
  const known = new Set(all.map(([k]) => k));
  for (const [k, said] of mine) if (!known.has(k)) return { key: k, to: said, from: all[0][1], keys: [...known] };
  return null;
}

/** Share of the shorter text's content words found in the other. */
export function retells(a: string, b: string): number {
  const A = contentStems(digits(a).replace(/\d+/g, " "));
  const B = contentStems(digits(b).replace(/\d+/g, " "));
  const n = Math.min(A.size, B.size);
  if (n < 2) return 0;
  return [...A].filter((w) => B.has(w)).length / n;
}

const isHindi = (t: string) => (t.match(/[\u0900-\u097F]/g) ?? []).length > (t.match(/[a-z]/gi) ?? []).length;

/**
 * A Hindi copy of an English report (or the reverse) shares no words with it, but dates, clock times and
 * head counts read the same in both. The meaning model already put the two in one story. Never clear:
 * without shared words it is not certain that both speak of the same thing.
 */
function acrossScripts(text: string, reports: string[]): FactChange | null {
  const others = reports.filter((r) => isHindi(r) !== isHindi(text));
  if (!others.length || others.length < reports.length) return null;
  const mine = readFacts(text);
  const theirs = others.map(readFacts);
  for (const kind of ["date", "clock"] as const) {
    const c = kind === "date" ? novel(mine.date, theirs.map((f) => f.date)) : novel(mine.clock, theirs.map((f) => f.clock));
    if (c) return { kind, from: c.from, to: c.to, clear: false };
  }
  const p = novel(mine.people, theirs.map((f) => f.people));
  return p && { kind: "people", from: p.from, to: p.to, clear: false };
}

/**
 * How `text` changes what the reports say, or null when it does not (or is about something else).
 * `reports` are all posts by the source about this subject: agreeing with any one of them is enough,
 * so a toll the authority itself raised is not a change.
 */
export function factChange(text: string, reports: string[], verified: boolean): FactChange | null {
  const close = reports.map((r) => ({ r, k: retells(text, r) })).filter((x) => x.k >= 0.4);
  if (!close.length) return acrossScripts(text, reports);
  const near = Math.max(...close.map((x) => x.k)) >= 0.6;
  const mine = readFacts(text);
  const theirs = close.map((x) => readFacts(x.r));
  const names = (f: Facts) => f.places.map((p) => p.toLowerCase());
  const shareName = theirs.some((f) => names(f).some((n) => names(mine).some((m) => m.includes(n) || n.includes(m))));
  const samePlace = shareName || !has(new Map(mine.places.map((p) => [p, p])));

  // People, and what happened to them: two reports of one event at one place.
  if (samePlace || near) {
    const p = novel(mine.people, theirs.map((f) => f.people));
    const worst = Math.max(...theirs.map((f) => f.harm));
    if (p) {
      const most = Math.max(...p.keys);
      return { kind: "people", from: p.from, to: p.to, clear: verified && samePlace && (p.key >= most * 5 || p.key * 5 <= most) };
    }
    if (mine.harm === 2 && worst === 1) return { kind: "outcome", from: theirs.find((f) => f.harm === 1)!.harmWord, to: mine.harmWord, clear: false };
  }
  // The rest only against a near copy: someone adding a time of their own ("queueing since 6 am") changes nothing.
  if (!near) return null;
  const d = novel(mine.date, theirs.map((f) => f.date));
  if (d) return { kind: "date", from: d.from, to: d.to, clear: verified && samePlace };
  const c = novel(mine.clock, theirs.map((f) => f.clock));
  if (c) return { kind: "clock", from: c.from, to: c.to, clear: verified && samePlace };
  const m = novel(mine.money, theirs.map((f) => f.money));
  if (m) return { kind: "money", from: m.from, to: m.to, clear: verified && samePlace };
  for (const [unit, vals] of mine.amount) {
    const a = novel(vals, theirs.map((f) => f.amount.get(unit) ?? new Map()));
    if (a) return { kind: "amount", from: a.from, to: a.to, clear: false };
  }
  // Naming the source ("says the Harbour Police") is not naming another place.
  const speakers = reports.flatMap((r) => [...contentStems(speakerOf(r))]);
  const place = mine.places.find((p) => ![...contentStems(p)].some((w) => speakers.includes(w)));
  // The same sentence with another place in it: often two true reports, so never clear.
  if (place && theirs.every((f) => f.places.length) && !shareName) return { kind: "place", from: theirs[0].places[0], to: place, clear: false };
  return null;
}
