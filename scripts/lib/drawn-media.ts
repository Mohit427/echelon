/** Drawn notices, chat screenshots and stamped copies of our CC0 photos, for the text-and-picture feeds. */
import path from "node:path";
import sharp, { type Sharp } from "sharp";

const CC0 = path.resolve(import.meta.dirname, "../../data/cc0");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const svg = (w: number, h: number, body: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="Arial, Nirmala UI, sans-serif">${body}</svg>`)).flatten({ background: "#fff" });

/** A photo as a phone would share it. */
export const photo = (file: string, width = 1000) => sharp(path.join(CC0, file)).rotate().resize(width);

/** A printed notice on letterhead. */
export function notice(from: string, title: string, lines: string[], colour = "#14507a"): Sharp {
  return svg(900, 700, `<rect width="900" height="700" fill="#fdfdf8"/><rect width="900" height="110" fill="${colour}"/><text x="450" y="70" font-size="40" font-weight="700" fill="#fff" text-anchor="middle">${esc(from)}</text><text x="450" y="190" font-size="38" font-weight="700" fill="#222" text-anchor="middle">${esc(title)}</text>${lines.map((l, i) => `<text x="80" y="${280 + i * 70}" font-size="40" fill="#222">${esc(l)}</text>`).join("")}<rect x="80" y="600" width="300" height="3" fill="#777"/><text x="80" y="640" font-size="24" fill="#555">Office seal</text>`);
}

/** A chat message on a phone screen. */
export function chat(from: string, lines: string[]): Sharp {
  return svg(760, 900, `<rect width="760" height="900" fill="#e6e0d6"/><rect width="760" height="110" fill="#075e54"/><text x="40" y="68" font-size="36" font-weight="700" fill="#fff">${esc(from)}</text><rect x="30" y="170" rx="18" width="690" height="${70 + lines.length * 56}" fill="#fff"/>${lines.map((l, i) => `<text x="60" y="${232 + i * 56}" font-size="34" fill="#111">${esc(l)}</text>`).join("")}`);
}

/** Part of a photo with a news-style banner put on it. */
export async function stamp(file: string, box: { left: number; top: number; width: number; height: number }, words: string): Promise<Sharp> {
  const whole = await photo(file).toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = whole.info;
  const w = Math.round(W * box.width);
  const h = Math.round(H * box.height);
  const cut = await sharp(whole.data).extract({ left: Math.round(W * box.left), top: Math.round(H * box.top), width: w, height: h }).toBuffer();
  const bar = Math.round(h * 0.16);
  const over = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${bar}"><rect width="${w}" height="${bar}" fill="#c00"/><text x="24" y="${Math.round(bar * 0.68)}" font-family="Arial" font-size="${Math.round(bar * 0.5)}" font-weight="700" fill="#fff">${esc(words)}</text></svg>`);
  return sharp(await sharp(cut).composite([{ input: over, left: 0, top: h - bar }]).toBuffer());
}

/** id, clock time, account, verified, account made, followers, words, picture. */
export type Row = [string, string, string, "yes" | "no", string, number, string, string];
export function toCsv(day: string, rows: Row[], head = ["id", "time", "username", "verified", "account_created", "followers", "text", "media"]): string {
  const q = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [head.join(","), ...rows.map(([id, t, ...rest]) => [id, `${day}T${t}:00+05:30`, ...rest].map(q).join(","))].join("\n") + "\n";
}
