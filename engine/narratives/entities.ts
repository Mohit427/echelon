/**
 * Gazetteer entity linker. Each entry maps surface forms in any script to one
 * canonical id, so "Velmora Water Board" and "वेलमोरा जल बोर्ड" link to the same
 * entity. Works the same for seed posts and judge uploads.
 */
export interface GazetteerEntry {
  id: string;
  kind: "place" | "org" | "event" | "topic";
  forms: string[];
}

export class EntityLinker {
  private patterns: { id: string; re: RegExp }[];

  constructor(entries: GazetteerEntry[]) {
    // Longest forms first so "Velmora Water Board" wins over "Velmora".
    const flat = entries.flatMap((e) => e.forms.map((form) => ({ id: e.id, form })));
    flat.sort((a, b) => b.form.length - a.form.length);
    this.patterns = flat.map(({ id, form }) => ({
      id,
      re: new RegExp(`(^|[^\\p{L}\\p{M}])${escape(form.toLowerCase())}(?=$|[^\\p{L}\\p{M}])`, "u"),
    }));
  }

  link(text: string): string[] {
    let rest = " " + text.toLowerCase().normalize("NFC") + " ";
    const found = new Set<string>();
    for (const { id, re } of this.patterns) {
      const m = re.exec(rest);
      if (m) {
        found.add(id);
        // Blank out the match so a shorter form inside it does not also fire.
        rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
      }
    }
    return [...found].sort();
  }
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
