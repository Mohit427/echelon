/**
 * Measures the upload inspector on labelled data, through the same server code the site uses.
 *
 *   npx tsx --env-file=.env.local scripts/eval-upload.ts [--images 60] [--text]
 *
 * Images: real and AI-made from the cached Tiny-GenImage sample (7 generators; data/.cache/genimage)
 * plus our six CC0 camera photos; scored by Sightengine's AI-image model, read at the report's thresholds.
 * Text: data/upload-eval/claims.json (well-documented true events and widely debunked hoaxes), checked
 * by Gemini with Google Search. Every answer is cached in data/.cache/upload-eval so reruns cost no quota.
 * Writes public/data/eval/upload.json and docs/eval/upload.md.
 * Not measured here: face swaps and voice clones (a labelled set would need real people's faces and voices).
 */
import fs from "node:fs";
import path from "node:path";
import { checkImage, hasSightengine } from "../lib/server/sightengine";
import { checkClaims, hasGemini } from "../lib/server/gemini";
import { THRESHOLDS } from "../lib/inspect/types";

const ROOT = process.cwd();
const CACHE = path.join(ROOT, "data/.cache/upload-eval");
fs.mkdirSync(CACHE, { recursive: true });
const arg = (k: string) => process.argv.includes(k);
const num = (k: string, d: number) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};
const cached = async <T>(key: string, run: () => Promise<T>): Promise<T> => {
  const f = path.join(CACHE, key.replace(/[^\w.-]/g, "_") + ".json");
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  const v = await run();
  fs.writeFileSync(f, JSON.stringify(v));
  return v;
};
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

type Skipped = { skipped: string };
async function images(n: number): Promise<Skipped | Awaited<ReturnType<typeof measureImages>>> {
  if (!hasSightengine()) return { skipped: "no Sightengine key" };
  return measureImages(n);
}
async function measureImages(n: number) {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, "data/.cache/genimage/index-400.json"), "utf8")) as { file: string; fake: boolean; generator: string }[];
  const feedUsed = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "services/tools/heads/feed_images.json"), "utf8")).map(String));
  // Even per class: half real, half spread over the generators.
  const gens = [...new Set(idx.filter((x) => x.fake).map((x) => x.generator))];
  const per = Math.max(1, Math.floor(n / 2 / gens.length));
  const pick = [
    ...idx.filter((x) => !x.fake).slice(0, per * gens.length),
    ...gens.flatMap((g) => idx.filter((x) => x.generator === g && !feedUsed.has(path.basename(x.file, ".jpg"))).slice(0, per)),
    ...["boats", "bridge", "flood", "landslide", "substation", "tower"].map((k) => ({ file: path.join(ROOT, "data/cc0", `${k}.jpg`), fake: false, generator: "Real (CC0 camera photo)" })),
  ];
  const rows: { file: string; fake: boolean; generator: string; score: number | null; error?: string }[] = [];
  for (const x of pick) {
    const key = `img-${path.relative(ROOT, x.file)}`;
    try {
      const r = await cached(key, async () => {
        const buf = fs.readFileSync(x.file);
        return checkImage(new Blob([buf], { type: "image/jpeg" }), path.basename(x.file));
      });
      rows.push({ ...x, file: path.relative(ROOT, x.file), score: r.aiGenerated });
    } catch (e) {
      rows.push({ ...x, file: path.relative(ROOT, x.file), score: null, error: (e as Error).message });
      if (/limit|quota|exceed/i.test((e as Error).message)) break;
    }
    process.stdout.write(`\rimages ${rows.length}/${pick.length}`);
  }
  console.log();
  const ok = rows.filter((r) => r.score !== null);
  const at = (th: number) => {
    const tp = ok.filter((r) => r.fake && r.score! >= th).length;
    const fp = ok.filter((r) => !r.fake && r.score! >= th).length;
    const pos = ok.filter((r) => r.fake).length;
    const neg = ok.length - pos;
    return { threshold: th, recall: pos ? tp / pos : null, falseAlarmRate: neg ? fp / neg : null, precision: tp + fp ? tp / (tp + fp) : null, accuracy: (tp + (neg - fp)) / ok.length };
  };
  const perGenerator = Object.fromEntries(
    [...new Set(ok.map((r) => r.generator))].map((g) => {
      const s = ok.filter((r) => r.generator === g);
      const fake = s[0].fake;
      return [g, { n: s.length, flaggedAtLikely: s.filter((r) => r.score! >= THRESHOLDS.aiLikely).length / s.length, fake }];
    }),
  );
  return { n: ok.length, errors: rows.filter((r) => r.error).length, firstError: rows.find((r) => r.error)?.error ?? null, likely: at(THRESHOLDS.aiLikely), possible: at(THRESHOLDS.aiPossible), perGenerator, rows };
}

async function text(): Promise<Skipped | Awaited<ReturnType<typeof measureText>>> {
  if (!hasGemini()) return { skipped: "no Gemini key" };
  return measureText();
}
async function measureText() {
  const set = JSON.parse(fs.readFileSync(path.join(ROOT, "data/upload-eval/claims.json"), "utf8")) as { claims: { text: string; label: "fake" | "real"; why: string }[] };
  const rows: { text: string; label: string; call: "fake" | "real" | "unverified" | "error"; verdicts: string[] }[] = [];
  for (const c of set.claims) {
    try {
      const r = await cached(`txt-${c.text.slice(0, 60)}`, () => checkClaims(c.text));
      const v = r.claims.map((x) => x.verdict);
      const call = v.some((x) => x === "false" || x === "misleading") ? "fake" : v.length && v.every((x) => x === "true") ? "real" : "unverified";
      rows.push({ text: c.text, label: c.label, call, verdicts: v });
    } catch (e) {
      rows.push({ text: c.text, label: c.label, call: "error", verdicts: [(e as Error).message] });
    }
    process.stdout.write(`\rtext ${rows.length}/${set.claims.length}`);
  }
  console.log();
  const answered = rows.filter((r) => r.call === "fake" || r.call === "real");
  const right = answered.filter((r) => r.call === r.label).length;
  const fakes = rows.filter((r) => r.label === "fake");
  const reals = rows.filter((r) => r.label === "real");
  return {
    n: rows.length,
    answered: answered.length,
    accuracyWhenAnswered: answered.length ? right / answered.length : null,
    fakeCaught: fakes.filter((r) => r.call === "fake").length / fakes.length,
    realCalledFake: reals.filter((r) => r.call === "fake").length / reals.length,
    unverified: rows.filter((r) => r.call === "unverified").length,
    errors: rows.filter((r) => r.call === "error").length,
    rows,
  };
}

async function main() {
  const img = arg("--text") ? null : await images(num("--images", 70));
  const txt = arg("--images-only") ? null : await text();
  const out = { measuredAt: new Date().toISOString(), thresholds: THRESHOLDS, images: img, text: txt };
  fs.mkdirSync(path.join(ROOT, "public/data/eval"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "public/data/eval/upload.json"), JSON.stringify(out, null, 1) + "\n");
  const md: string[] = ["# The upload inspector, measured", "", "Generated by `scripts/eval-upload.ts`. Do not edit by hand.", ""];
  if (img && !("skipped" in img)) {
    md.push(
      "## AI-generated images (Sightengine)",
      "",
      `${img.n} images: real photos and images from 7 generators (Tiny-GenImage sample, small and older generators) plus 6 CC0 camera photos.`,
      "",
      "| Read as | Caught (AI images flagged) | False alarms (real photos flagged) | Precision | Accuracy |",
      "| --- | ---: | ---: | ---: | ---: |",
      `| Likely AI (score ≥ ${THRESHOLDS.aiLikely}) | ${pct(img.likely.recall ?? 0)} | ${pct(img.likely.falseAlarmRate ?? 0)} | ${pct(img.likely.precision ?? 0)} | ${pct(img.likely.accuracy)} |`,
      `| Possibly AI (score ≥ ${THRESHOLDS.aiPossible}) | ${pct(img.possible.recall ?? 0)} | ${pct(img.possible.falseAlarmRate ?? 0)} | ${pct(img.possible.precision ?? 0)} | ${pct(img.possible.accuracy)} |`,
      "",
      "| Source | Images | Flagged as likely AI |",
      "| --- | ---: | ---: |",
      ...Object.entries(img.perGenerator).map(([g, v]) => `| ${g} | ${v.n} | ${pct(v.flaggedAtLikely)} |`),
      "",
    );
  } else if (img) md.push(`AI-image check not measured: ${img.skipped}.`, "");
  if (txt && !("skipped" in txt)) {
    md.push(
      "## Claims (Gemini with Google Search)",
      "",
      `${txt.n} claims written by the team (data/upload-eval/claims.json): ${txt.rows.filter((r) => r.label === "fake").length} widely debunked hoaxes and ${txt.rows.filter((r) => r.label === "real").length} well-documented events, English and Hindi.`,
      "",
      `- Right when it gave a call: ${txt.accuracyWhenAnswered === null ? "n/a" : pct(txt.accuracyWhenAnswered)} (${txt.answered} of ${txt.n} answered; ${txt.unverified} left unverified)`,
      `- Hoaxes caught: ${pct(txt.fakeCaught)}`,
      `- True claims wrongly called false or misleading: ${pct(txt.realCalledFake)}`,
      "",
      "Limits: well-known claims are the easy case; a new rumour with no reporting yet comes back unverified.",
      "",
    );
  } else if (txt) md.push(`Claim check not measured: ${txt.skipped}.`, "");
  md.push("## Not measured", "", "Face swaps and cloned voices: a labelled set would need real people's faces and voices, which this project does not use. Their scores come from Sightengine's models as is.", "");
  fs.writeFileSync(path.join(ROOT, "docs/eval/upload.md"), md.join("\n"));
  console.log(md.join("\n"));
}
main();
