/**
 * Builds every seed media file from simulator/assets.ts recipes:
 * CC0 photos (resized), crops, overlays, re-encodes, title cards, labelled AI
 * placeholders, and short Reel videos (ffmpeg). Writes public/data/media-manifest.json.
 *
 *   npx tsx scripts/build-media.ts
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ASSETS, VIDEO_FROM, type ManifestEntry, type MediaManifest } from "../simulator/assets";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public/media/seed");
const CC0 = path.join(ROOT, "data/cc0");
fs.mkdirSync(OUT, { recursive: true });

const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const FONT = "Arial Black, Arial, Helvetica, sans-serif";

async function writeJpeg(id: string, img: ReturnType<typeof sharp>, quality = 82): Promise<ManifestEntry> {
  // sharp strips EXIF by default, so output bytes are deterministic.
  const clean = await img.jpeg({ quality, mozjpeg: true }).toBuffer();
  const file = path.join(OUT, `${id}.jpg`);
  fs.writeFileSync(file, clean);
  const meta = await sharp(clean).metadata();
  return { id, type: "image", src: `/media/seed/${id}.jpg`, sha256: sha256(clean), width: meta.width!, height: meta.height! };
}

function bannerSvg(w: number, h: number, text: string, tone: "red" | "amber") {
  const bh = Math.round(h * 0.17);
  // Fit the text to the width (Arial Black averages ~0.72em per glyph), leaving room for the dot.
  const fs_ = Math.round(Math.min(bh * 0.46, (w * 0.78) / (text.length * 0.72)));
  const bg = tone === "red" ? "#d0161b" : "#e89a00";
  return Buffer.from(
    `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="${h - bh}" width="${w}" height="${bh}" fill="${bg}"/>
      <text x="${Math.round(w * 0.04)}" y="${h - bh / 2 + fs_ * 0.36}" font-family="${FONT}" font-weight="900" font-size="${fs_}" fill="#fff">${esc(text)}</text>
      <circle cx="${w - bh * 0.6}" cy="${h - bh / 2}" r="${bh * 0.16}" fill="#fff"/>
    </svg>`,
  );
}

function cardSvg(size: number, kicker: string, title: string, hue: number) {
  const lines = title.split("\n");
  const longest = Math.max(...lines.map((l) => l.length));
  const fsTitle = Math.round(Math.min(size * 0.15, (size * 0.86) / (longest * 0.74)));
  const ys = lines.map((_, i) => Math.round(size * 0.46 + i * fsTitle * 1.05));
  return Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="hsl(${hue},70%,22%)"/>
          <stop offset="1" stop-color="hsl(${(hue + 40) % 360},80%,8%)"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <rect x="${size * 0.07}" y="${size * 0.2}" width="${size * 0.12}" height="${size * 0.018}" fill="hsl(${hue},95%,60%)"/>
      <text x="${size * 0.07}" y="${size * 0.3}" font-family="Arial, sans-serif" font-weight="700" font-size="${size * 0.04}" letter-spacing="3" fill="hsl(${hue},90%,75%)">${esc(kicker)}</text>
      ${lines.map((l, i) => `<text x="${size * 0.07}" y="${ys[i]}" font-family="${FONT}" font-weight="900" font-size="${fsTitle}" fill="#fff">${esc(l)}</text>`).join("")}
      <text x="${size * 0.07}" y="${size * 0.9}" font-family="Arial, sans-serif" font-size="${size * 0.032}" fill="rgba(255,255,255,0.7)">Forward to everyone ➜</text>
    </svg>`,
  );
}

/** Placeholders get structurally different patterns per hue, so their pHashes do not collide. */
function placeholderSvg(size: number, title: string, hue: number) {
  const variant = hue % 2;
  const pattern =
    variant === 0
      ? Array.from({ length: 24 }, (_, i) => `<rect x="${i * 64 - 400}" y="-50" width="22" height="${size * 2}" transform="rotate(35)" fill="hsl(${hue},40%,${14 + (i % 3) * 3}%)"/>`).join("")
      : Array.from({ length: 9 }, (_, i) => `<circle cx="${size * 0.78}" cy="${size * 0.2}" r="${(9 - i) * size * 0.11}" fill="hsl(${hue},${30 + i * 4}%,${8 + i * 3}%)"/>`).join("");
  return Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="hsl(${hue},35%,10%)"/>
      ${pattern}
      <rect x="${size * 0.08}" y="${size * 0.36}" width="${size * 0.84}" height="${size * 0.28}" fill="rgba(0,0,0,0.72)" stroke="hsl(${hue},80%,60%)" stroke-width="3"/>
      <text x="50%" y="${size * 0.46}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="${size * 0.04}" fill="hsl(${hue},90%,70%)">AI IMAGE SLOT · PLACEHOLDER</text>
      <text x="50%" y="${size * 0.53}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${size * 0.034}" fill="#fff">${esc(title)}</text>
      <text x="50%" y="${size * 0.59}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${size * 0.026}" fill="rgba(255,255,255,0.65)">Replaced by a locally generated image in M5</text>
    </svg>`,
  );
}

async function main() {
  const manifest: MediaManifest = {};
  const built = new Map<string, string>(); // asset id -> file path

  for (const a of ASSETS) {
    let entry: ManifestEntry;
    switch (a.kind) {
      case "cc0": {
        const img = sharp(path.join(CC0, `${a.source}.jpg`)).rotate().resize({ width: 960, withoutEnlargement: true });
        entry = await writeJpeg(a.id, img);
        break;
      }
      case "crop": {
        const src = built.get(a.from)!;
        const m = await sharp(src).metadata();
        const [fx, fy, fw, fh] = a.rect;
        const img = sharp(src).extract({
          left: Math.round(fx * m.width!),
          top: Math.round(fy * m.height!),
          width: Math.round(fw * m.width!),
          height: Math.round(fh * m.height!),
        });
        entry = await writeJpeg(a.id, img, 78);
        break;
      }
      case "overlay": {
        const src = built.get(a.from)!;
        const m = await sharp(src).metadata();
        entry = await writeJpeg(a.id, sharp(src).composite([{ input: bannerSvg(m.width!, m.height!, a.text, a.tone) }]), 76);
        break;
      }
      case "reencode": {
        const src = built.get(a.from)!;
        const m = await sharp(src).metadata();
        entry = await writeJpeg(a.id, sharp(src).resize({ width: Math.round(m.width! * a.scale) }), a.quality);
        break;
      }
      case "card":
        entry = await writeJpeg(a.id, sharp(cardSvg(720, a.kicker, a.title, a.hue)), 84);
        break;
      case "ai-placeholder":
        entry = { ...(await writeJpeg(a.id, sharp(placeholderSvg(768, a.title, a.hue)), 84)), placeholder: true };
        break;
    }
    manifest[a.id] = entry;
    built.set(a.id, path.join(OUT, `${a.id}.jpg`));
    console.log(`image  ${a.id.padEnd(20)} ${entry.width}x${entry.height}  ${entry.sha256.slice(0, 12)}`);
  }

  // Reel videos: 4 s vertical clip with a slow push-in, plus a matching poster frame.
  for (const id of VIDEO_FROM) {
    const src = built.get(id)!;
    const poster = await sharp(src)
      .resize(480, 854, { fit: "contain", background: "#07070C" })
      .jpeg({ quality: 80 })
      .toBuffer();
    const posterId = `reel-${id}`;
    fs.writeFileSync(path.join(OUT, `${posterId}.jpg`), poster);
    const mp4 = path.join(OUT, `${posterId}.mp4`);
    execFileSync(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-loop", "1", "-i", path.join(OUT, `${posterId}.jpg`),
        "-vf", "zoompan=z='min(zoom+0.0009,1.08)':d=100:s=480x854:fps=25",
        "-t", "4", "-c:v", "libx264", "-preset", "veryfast", "-crf", "33",
        "-pix_fmt", "yuv420p", "-threads", "1", "-an",
        "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:v", "+bitexact",
        "-movflags", "+faststart", mp4,
      ],
      { stdio: "inherit" },
    );
    const buf = fs.readFileSync(mp4);
    manifest[`video:${id}`] = {
      id: `video:${id}`,
      type: "video",
      src: `/media/seed/${posterId}.mp4`,
      sha256: sha256(buf),
      width: 480,
      height: 854,
      poster: `/media/seed/${posterId}.jpg`,
      ...(manifest[id].placeholder ? { placeholder: true } : {}),
    };
    console.log(`video  ${id.padEnd(20)} ${(buf.length / 1024).toFixed(0)} KB`);
  }

  const outFile = path.join(ROOT, "public/data/media-manifest.json");
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(manifest, null, 1));
  const total = fs.readdirSync(OUT).reduce((a, f) => a + fs.statSync(path.join(OUT, f)).size, 0);
  console.log(`\n${Object.keys(manifest).length} entries, ${(total / 1024 / 1024).toFixed(2)} MB in public/media/seed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
