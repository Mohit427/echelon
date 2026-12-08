/** Okapi BM25 over short documents, with our Unicode tokenizer (English and Hindi). */
import { tokenize } from "../util/text";

const STOP = new Set(
  "a an the and or but of to in on at for from by with is are was were be been it its this that these those as all every has have had will not no do does did so than then there their they them our we you your my i me he she his her who what when where which why how just more most very can could would should may might into over under up out about after before".split(
    " ",
  ),
);

export function terms(text: string): string[] {
  return tokenize(text).filter((t) => t.length > 1 && !STOP.has(t));
}

export class BM25 {
  private docs: string[][];
  private df = new Map<string, number>();
  private avgLen: number;
  constructor(
    texts: string[],
    private k1 = 1.4,
    private b = 0.75,
  ) {
    this.docs = texts.map(terms);
    for (const d of this.docs) for (const t of new Set(d)) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    this.avgLen = this.docs.reduce((s, d) => s + d.length, 0) / Math.max(1, this.docs.length);
  }

  /** Score of every document for the query, plus which query terms matched each. */
  search(query: string): { index: number; score: number; matched: string[] }[] {
    const q = [...new Set(terms(query))];
    const N = this.docs.length;
    return this.docs.map((d, index) => {
      let score = 0;
      const matched: string[] = [];
      for (const t of q) {
        const tf = d.filter((x) => x === t).length;
        if (!tf) continue;
        matched.push(t);
        const n = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        score += (idf * tf * (this.k1 + 1)) / (tf + this.k1 * (1 - this.b + (this.b * d.length) / this.avgLen));
      }
      return { index, score, matched };
    });
  }
}
