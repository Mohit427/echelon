import type { Lang, MutationLabel, Platform } from "@/engine/contracts";
import type { Journey, JourneyStep } from "@/engine/lineage/journey";
import { clockIST, PLATFORM_NAME } from "@/lib/format";

export const LANG_NAME: Record<Lang, string> = { en: "English", hi: "Hindi" };

/** Short labels for a content change, as shown on a journey row. */
export function changeLabel(label: MutationLabel, toLang?: Lang): string {
  switch (label) {
    case "crop":
      return "Image cropped";
    case "recaption":
      return "Caption rewritten";
    case "translation":
      return toLang ? `Translated to ${LANG_NAME[toLang]}` : "Translated";
    case "date_edit":
      return "Date or time changed";
    case "overlay":
      return "Text stamped on image";
    case "reencode":
      return "Re-saved";
    case "copy":
      return "Copied";
  }
}

/** One sentence on why each change matters, for the step detail. */
export function changeWhy(label: MutationLabel, toLang?: Lang): string {
  switch (label) {
    case "crop":
      return "The image was cropped, which can remove the context that showed where or when it was taken.";
    case "recaption":
      return "The words around it were rewritten, so the same story now makes a different or stronger claim.";
    case "translation":
      return `It was translated${toLang ? ` into ${LANG_NAME[toLang]}` : ""}, which carries it to a new audience that never saw the original.`;
    case "date_edit":
      return "A date or time in the text changed, which can make an old event look new.";
    case "overlay":
      return "Text was stamped onto the image, a common way to turn a photo into a headline.";
    default:
      return "";
  }
}

export function stepTitle(step: JourneyStep): string {
  if (step.via.kind === "origin") return "Patient zero";
  if (step.via.kind === "jump") return `Jumped to ${PLATFORM_NAME[step.platform]}`;
  const lang = step.langs[0];
  return step.via.labels.map((l) => changeLabel(l, lang)).join(" · ") || "Changed";
}

export function duration(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

export function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The story in one plain sentence: where it started, where it went, how it changed. */
export function storySentence(j: Journey): string {
  const [first, ...rest] = j.platformFirst;
  const hops = rest.map((p) => `${PLATFORM_NAME[p.platform]} ${duration(p.t - first.t)} later`);
  const changes = j.versions - 1;
  return [
    `${j.posts} posts from ${j.accounts} accounts over ${duration(j.lastT - j.firstT)}.`,
    `It started on ${PLATFORM_NAME[first.platform]} at ${clockIST(first.t)}${hops.length ? `, reached ${joinWords(hops)}` : ""}.`,
    changes === 0
      ? "Nobody changed it along the way."
      : `It was changed ${changes} ${changes === 1 ? "time" : "times"} along the way, in ${joinWords(j.langs.map((l) => LANG_NAME[l]))}.`,
  ].join(" ");
}

export const PLATFORM_VAR: Record<Platform, string> = {
  chirp: "var(--p-chirp)",
  relay: "var(--p-relay)",
  reel: "var(--p-reel)",
};

/** Depth-first order with children by time: the order a journey reads top to bottom. */
export function readingOrder(j: Journey): JourneyStep[] {
  const kids = new Map<string | null, JourneyStep[]>();
  for (const s of j.steps) kids.set(s.parent, [...(kids.get(s.parent) ?? []), s]);
  for (const list of kids.values()) list.sort((a, b) => a.firstT - b.firstT);
  const out: JourneyStep[] = [];
  const walk = (id: string | null) => {
    for (const s of kids.get(id) ?? []) {
      out.push(s);
      walk(s.id);
    }
  };
  walk(null);
  return out;
}
