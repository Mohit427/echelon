/**
 * Builds simulator v2 feeds: `npx tsx scripts/build-feed.ts [dev] [validation]`.
 *
 * For each feed it writes
 *   data/feeds/<feed>/feed.jsonl        canonical FeedItems, one per line (what the engine reads)
 *   data/feeds/<feed>/media/...         every image, video and voice note the items carry
 *   data/feeds/<feed>/archive.json      the sandbox reverse-image archive (old photos with year and caption)
 *   simulator/answer-keys/<feed>.json   the answer key (read only by `npm run eval`)
 *
 * The feeds never mix: dev is built and trained on, tuning sets thresholds (the abstain band)
 * and is never reported, validation is reported, and heldout is written by someone outside the
 * build (see simulator/heldout/README.md).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { cropVariantHashes, dhash64, phash64, toHex64, trimUniformBorders } from "../engine/fingerprint";
import { mulberry32, randInt } from "../engine/util/rng";
import { generateFeed, type MediaRecipe, type PhotoOp } from "../simulator/v2/generate";
import { WORLDS } from "../simulator/v2/worlds";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Each feed: its own world and seed. */
/**
 * Generated images for the AI-image story come from the Tiny-GenImage sample (data/.cache/genimage,
 * CC BY-NC-SA 4.0), chosen by eye to show no people, and listed in services/tools/heads/feed_images.json
 * so the AI-image probe never trains on them.
 */
const GEN = path.join(ROOT, "data/.cache/genimage");
export const FEEDS: Record<string, { world: string; seed: number; simStart: string; generated: { index: number; generator: string; subject: string; subject_hi: string } }> = {
  dev: { world: "marrowick", seed: 101, simStart: "2026-12-14T00:30:00Z", generated: { index: 349, generator: "ADM", subject: "a spider the size of a dog", subject_hi: "कुत्ते जितनी बड़ी मकड़ी" } },
  validation: { world: "quillon", seed: 202, simStart: "2026-12-15T00:30:00Z", generated: { index: 371, generator: "VQDM", subject: "a giant wreck washed up overnight", subject_hi: "रात में किनारे आया विशाल मलबा" } },
  // Thresholds only (the abstain band): its numbers are never reported.
  tuning: { world: "orrindale", seed: 303, simStart: "2026-12-16T00:30:00Z", generated: { index: 357, generator: "SD15", subject: "a strange blue sea creature on the reef", subject_hi: "चट्टान पर मिला अजीब नीला समुद्री जीव" } },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A made-up scene: sky, a skyline of blocks, a ground plane and grain. Different per seed, so fingerprints differ. */
async function proceduralScene(seed: string): Promise<Buffer> {
  const rng = mulberry32([...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0);
  const W = 960;
  const H = 640;
  const hue = randInt(rng, 0, 359);
  const blocks = Array.from({ length: randInt(rng, 14, 26) }, () => {
    const w = randInt(rng, 30, 140);
    const h = randInt(rng, 60, 360);
    const x = randInt(rng, -40, W);
    return `<rect x="${x}" y="${H * 0.72 - h}" width="${w}" height="${h}" fill="hsl(${(hue + randInt(rng, -40, 40) + 360) % 360},${randInt(rng, 8, 35)}%,${randInt(rng, 18, 55)}%)"/>`;
  }).join("");
  const blobs = Array.from({ length: randInt(rng, 6, 12) }, () => `<ellipse cx="${randInt(rng, 0, W)}" cy="${randInt(rng, H * 0.72, H)}" rx="${randInt(rng, 20, 120)}" ry="${randInt(rng, 8, 40)}" fill="hsl(${randInt(rng, 0, 359)},30%,${randInt(rng, 20, 60)}%)"/>`).join("");
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},45%,${randInt(rng, 55, 80)}%)"/><stop offset="1" stop-color="hsl(${(hue + 30) % 360},30%,${randInt(rng, 70, 92)}%)"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#s)"/>${blocks}
    <rect y="${H * 0.72}" width="${W}" height="${H * 0.28}" fill="hsl(${(hue + 180) % 360},15%,${randInt(rng, 20, 40)}%)"/>${blobs}
  </svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, data[i] + Math.round((rng() - 0.5) * 18)));
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).jpeg({ quality: 88 }).toBuffer();
}

function cardSvg(style: "notice" | "post", title: string, body: string): Buffer {
  const W = 900;
  const H = style === "notice" ? 1100 : 520;
  const words = body.split(" ");
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last && (last + " " + w).length <= (style === "notice" ? 24 : 34)) lines[lines.length - 1] = last + " " + w;
    else lines.push(w);
  }
  const fs = style === "notice" ? 54 : 40;
  if (style === "notice")
    return Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#f6f1e4"/><rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="#7a1f1f" stroke-width="6"/>
      <text x="50%" y="170" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="44" fill="#7a1f1f">${esc(title.toUpperCase())}</text>
      <text x="50%" y="240" text-anchor="middle" font-family="Georgia, serif" font-size="30" fill="#333">OFFICIAL NOTICE · No. ${title.length * 37}</text>
      ${lines.map((l, i) => `<text x="50%" y="${400 + i * 80}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="${fs}" fill="#111">${esc(l)}</text>`).join("")}
      <circle cx="${W - 200}" cy="${H - 200}" r="90" fill="none" stroke="#7a1f1f" stroke-width="8" opacity="0.7"/>
    </svg>`);
  return Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="#ffffff"/><circle cx="90" cy="90" r="44" fill="#1d6fd8"/>
    <text x="155" y="80" font-family="Arial, sans-serif" font-weight="700" font-size="34" fill="#111">${esc(title)} ✓</text>
    <text x="155" y="120" font-family="Arial, sans-serif" font-size="26" fill="#667">@official · 2h</text>
    ${lines.map((l, i) => `<text x="60" y="${220 + i * 58}" font-family="Arial, sans-serif" font-size="${fs}" fill="#111">${esc(l)}</text>`).join("")}
    <text x="60" y="${H - 50}" font-family="Arial, sans-serif" font-size="24" fill="#889">♡ 1.2K   ⇄ 431   💬 88</text>
  </svg>`);
}

/** Each placeholder gets its own pattern, so two different fakes never share a fingerprint by accident. */
function placeholderSvg(label: string, seed: string): Buffer {
  const rng = mulberry32([...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0);
  const hue = randInt(rng, 0, 359);
  const shapes = Array.from({ length: randInt(rng, 7, 13) }, () =>
    rng() < 0.5
      ? `<circle cx="${randInt(rng, 0, 768)}" cy="${randInt(rng, 0, 768)}" r="${randInt(rng, 40, 260)}" fill="hsl(${(hue + randInt(rng, -60, 60) + 360) % 360},${randInt(rng, 20, 60)}%,${randInt(rng, 10, 55)}%)"/>`
      : `<rect x="${randInt(rng, -100, 700)}" y="${randInt(rng, -100, 700)}" width="${randInt(rng, 60, 420)}" height="${randInt(rng, 60, 420)}" fill="hsl(${(hue + randInt(rng, -60, 60) + 360) % 360},${randInt(rng, 20, 60)}%,${randInt(rng, 10, 55)}%)"/>`,
  ).join("");
  return Buffer.from(`<svg width="768" height="768" xmlns="http://www.w3.org/2000/svg">
    <rect width="768" height="768" fill="hsl(${hue},30%,${randInt(rng, 8, 30)}%)"/>${shapes}
    <rect x="60" y="300" width="648" height="168" fill="rgba(0,0,0,0.75)" stroke="#e0b341" stroke-width="3"/>
    <text x="50%" y="370" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="30" fill="#e0b341">${esc(label)}</text>
    <text x="50%" y="420" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" fill="#fff">Not real media: the team makes this file</text>
  </svg>`);
}

async function applyOps(img: Buffer, ops: PhotoOp[]): Promise<Buffer> {
  let buf = img;
  for (const op of ops) {
    const m = await sharp(buf).metadata();
    const W = m.width!;
    const H = m.height!;
    if (op.op === "crop") buf = await sharp(buf).extract({ left: Math.round(op.x * W), top: Math.round(op.y * H), width: Math.round(op.w * W), height: Math.round(op.h * H) }).jpeg({ quality: 85 }).toBuffer();
    else if (op.op === "overlay") {
      const band = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><rect y="${H * 0.78}" width="${W}" height="${H * 0.16}" fill="#c4161c"/><text x="4%" y="${H * 0.885}" font-family="Arial, sans-serif" font-weight="900" font-size="${Math.round(H * 0.08)}" fill="#fff">${esc(op.text)}</text></svg>`);
      buf = await sharp(buf).composite([{ input: band }]).jpeg({ quality: 82 }).toBuffer();
    } else if (op.op === "jpeg") buf = await sharp(buf).jpeg({ quality: op.quality }).toBuffer();
    else if (op.op === "blur") buf = await sharp(buf).blur(op.sigma).jpeg({ quality: 80 }).toBuffer();
    else if (op.op === "resize") buf = await sharp(buf).resize({ width: op.width }).jpeg({ quality: 80 }).toBuffer();
  }
  return buf;
}

async function stillOf(r: MediaRecipe): Promise<Buffer> {
  if (r.kind === "photo") {
    // A generated file is passed through byte for byte, as it would be shared.
    if (r.base.startsWith("file:") && !r.ops.length) return fs.readFileSync(r.base.slice(5));
    const base = r.base.startsWith("file:")
      ? fs.readFileSync(r.base.slice(5))
      : r.base.startsWith("cc0:")
        ? await sharp(path.join(ROOT, "data/cc0", `${r.base.slice(4)}.jpg`)).rotate().resize({ width: 960, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer()
        : await proceduralScene(r.base);
    return applyOps(base, r.ops);
  }
  if (r.kind === "card") return applyOps(await sharp(cardSvg(r.style, r.title, r.body)).jpeg({ quality: 88 }).toBuffer(), r.ops);
  if (r.kind === "placeholder") return sharp(placeholderSvg(r.label, r.seed)).jpeg({ quality: 85 }).toBuffer();
  return stillOf(r.still);
}

async function render(file: string, r: MediaRecipe, tmp: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (r.kind === "placeholder" && r.media === "audio") {
    // A placeholder tone, not a voice: the cloned voice note is made by the team from a consenting member.
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-ac", "1", "-ar", "16000", file]);
    return;
  }
  const still = await stillOf(r);
  if (file.endsWith(".mp4")) {
    const png = path.join(tmp, "still.png");
    await sharp(still).resize({ width: 640, height: 360, fit: "cover" }).png().toFile(png);
    const compressed = r.kind === "video" && r.compressed;
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-loop", "1", "-i", png, "-t", "3", "-r", "12", "-vf", compressed ? "scale=256:-2" : "scale=640:-2", "-c:v", "libx264", "-crf", compressed ? "44" : "26", "-pix_fmt", "yuv420p", file]);
    return;
  }
  fs.writeFileSync(file, still);
}

async function hashImage(file: string) {
  const bytes = fs.readFileSync(file);
  const { data, info } = await sharp(bytes).grayscale().raw().toBuffer({ resolveWithObject: true });
  const gray = trimUniformBorders({ width: info.width, height: info.height, data: new Uint8Array(data) });
  return { sha256: createHash("sha256").update(bytes).digest("hex"), phash: toHex64(phash64(gray)), dhash: toHex64(dhash64(gray)), variants: cropVariantHashes(gray).map(toHex64) };
}

async function build(feed: string) {
  const spec = FEEDS[feed];
  if (!spec) throw new Error(`unknown feed ${feed} (heldout is built from its own templates; see simulator/heldout/README.md)`);
  const index: { file: string }[] = JSON.parse(fs.readFileSync(path.join(GEN, "index-400.json"), "utf8"));
  const genFile = index[spec.generated.index].file;
  const g = generateFeed({ feed, world: WORLDS[spec.world], seed: spec.seed, simStart: spec.simStart, generated: { file: genFile, generator: spec.generated.generator, subject: spec.generated.subject, subject_hi: spec.generated.subject_hi } });
  const dir = path.join(ROOT, "data/feeds", feed);
  fs.rmSync(path.join(dir, "media"), { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(ROOT, "data/.cache", "feed-"));
  try {
    for (const [rel, r] of Object.entries(g.media)) await render(path.join(dir, rel), r, tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const archive = [];
  for (const a of g.archive) archive.push({ id: a.id, src: a.media, year: a.year, outlet: a.outlet, caption: a.caption, ...(await hashImage(path.join(dir, a.media))) });
  fs.writeFileSync(path.join(dir, "archive.json"), JSON.stringify(archive, null, 1) + "\n");
  fs.writeFileSync(path.join(dir, "feed.jsonl"), g.items.map((i) => JSON.stringify(i)).join("\n") + "\n");
  const keyDir = path.join(ROOT, "simulator/answer-keys");
  fs.mkdirSync(keyDir, { recursive: true });
  fs.writeFileSync(path.join(keyDir, `${feed}.json`), JSON.stringify(g.key, null, 1) + "\n");
  const truths = Object.values(g.key.items).reduce((m, a) => ((m[a.truth] = (m[a.truth] ?? 0) + 1), m), {} as Record<string, number>);
  console.log(`${feed}: ${g.items.length} items in ${WORLDS[spec.world].city.en} (${JSON.stringify(truths)}), ${g.key.stories.length} stories, ${Object.keys(g.media).length} media files, ${archive.length} archive photos`);
}

async function main() {
  const want = process.argv.slice(2);
  for (const f of want.length ? want : Object.keys(FEEDS)) await build(f);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
