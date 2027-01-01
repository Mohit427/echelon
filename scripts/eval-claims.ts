/**
 * Scores the text check on labelled claims through the same code the app runs.
 *   npx tsx --env-file=.env.local scripts/eval-claims.ts data/claims-eval/dev.json out.json [only these numbers: 0,4,9]
 * Labels: true, fake, altered (a true event with one detail changed), bait (a true fact used in a scam or told as new).
 * Only "true" may be called true.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import { inspectText } from "../lib/server/inspectText";
import { readReport } from "../lib/inspect/verdict";

const [file, outFile, only] = process.argv.slice(2);
const items = (JSON.parse(fs.readFileSync(file, "utf8")) as { text: string; label: string }[]).map((c, i) => ({ ...c, i })).filter((c) => !only || only.split(",").map(Number).includes(c.i));
const rows: Record<string, unknown>[] = [];

// Wikipedia's answers are kept on disk, and its request limit is waited out, so a slow minute is not scored as a miss.
const DIR = ".cache/claims-eval";
fs.mkdirSync(DIR, { recursive: true });
const real = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("wikipedia.org")) return real(url, init);
  const f = `${DIR}/${createHash("sha256").update(String(url).replace(/T\d\d%3A\d\d%3A[\d.]+Z/g, "")).digest("hex")}.json`;
  if (fs.existsSync(f)) return new Response(fs.readFileSync(f));
  for (;;) {
    const r = await real(url, { headers: init?.headers });
    if (r.status !== 429) {
      const body = await r.text();
      if (r.ok) fs.writeFileSync(f, body);
      return new Response(body, { status: r.status });
    }
    await new Promise((z) => setTimeout(z, (Number(r.headers.get("retry-after")) || 5) * 1000 + 1000));
  }
};

async function one(c: (typeof items)[number]) {
  const t0 = Date.now();
  let t = await inspectText(c.text);
  // A free quota can run out for a minute: that is a check that did not run, so it is tried again.
  for (let i = 0; i < 4 && t.status !== "ok"; i++) {
    await new Promise((r) => setTimeout(r, 45_000));
    t = await inspectText(c.text);
  }
  const r = readReport({ id: "e", startedAt: 0, input: { text: c.text, fileName: null, fileType: null, preview: null, duration: null }, pending: [], errors: [], text: t });
  rows.push({ ...c, call: r.call, ran: t.status === "ok", ms: Date.now() - t0, line: r.line, claims: t.claims, sources: t.sources, factChecks: t.factChecks });
  console.log(c.i, c.label, r.call, t.status === "ok" ? "" : "NOT-RUN", `${Date.now() - t0}ms`, "|", c.text.slice(0, 70), "<=", r.line.slice(0, 230));
}
async function main() {
  const queue = [...items];
  for (const c of queue) {
    await one(c);
    await new Promise((r) => setTimeout(r, 6000));
  }
  rows.sort((a, b) => (a.i as number) - (b.i as number));
  fs.writeFileSync(outFile, JSON.stringify(rows, null, 1));
  for (const label of ["true", "fake", "altered", "bait"]) {
    const s = rows.filter((r) => r.label === label);
    const n = (f: (c: string) => boolean) => s.filter((r) => f(r.call as string)).length;
    if (s.length) console.log(`${label}: ${s.length} | called true ${n((c) => c === "claims_hold")} | called false or misleading ${n((c) => c === "false_claim" || c === "misleading")} | unproven ${n((c) => c === "unverified")} | not run ${s.filter((r) => !r.ran).length}`);
  }
}
void main();
