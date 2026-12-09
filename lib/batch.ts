/**
 * Batch uploads: many posts at once, with their accounts and times, so the
 * Coordination agent can measure how they spread. Parsed here in the browser;
 * nothing leaves the device.
 *
 * CSV (first row is the header) or JSON (an array of objects, or { posts: [...] }).
 *   text            required  the post's words
 *   account         required  the handle that posted it (also: handle, author, user)
 *   time            required  when it was posted: ISO 8601 ("2026-12-09T08:14:00+05:30") or "08:14"
 *   platform        optional  chirp, relay or reel (default relay); also: twitter/x → chirp, whatsapp → relay, instagram/reels → reel
 *   account_created optional  when the account was made (ISO date); without it, account age is not checked
 *   followers       optional  whole number
 *   verified        optional  true / yes / 1
 *   type            optional  post (default), repost, forward or quote
 */
import type { Platform } from "@/engine/contracts";

export interface BatchRow {
  text: string;
  account: string;
  /** Epoch ms of the post. */
  t: number;
  platform: Platform;
  /** Epoch ms the account was created, when given. */
  accountCreated: number | null;
  followers: number | null;
  verified: boolean;
  relation: "none" | "repost" | "forward" | "quote";
}

export interface ParsedBatch {
  rows: BatchRow[];
  /** Rows left out, with the reason, 1-based as a spreadsheet shows them (the header is row 1). */
  skipped: { row: number; reason: string }[];
}

export const BATCH_LIMITS = { rows: 500, textChars: 2000, bytes: 2 * 1024 * 1024 } as const;

const ALIASES: Record<string, string> = {
  text: "text",
  post: "text",
  message: "text",
  content: "text",
  account: "account",
  handle: "account",
  author: "account",
  user: "account",
  username: "account",
  time: "time",
  timestamp: "time",
  posted_at: "time",
  created_at: "time",
  date: "time",
  platform: "platform",
  app: "platform",
  account_created: "account_created",
  account_created_at: "account_created",
  joined: "account_created",
  followers: "followers",
  verified: "verified",
  type: "type",
  relation: "type",
};

const PLATFORMS: Record<string, Platform> = {
  chirp: "chirp",
  twitter: "chirp",
  x: "chirp",
  relay: "relay",
  whatsapp: "relay",
  telegram: "relay",
  reel: "reel",
  reels: "reel",
  instagram: "reel",
  tiktok: "reel",
};

/** RFC 4180-style CSV: quoted fields may hold commas, quotes ("") and newlines. */
export function parseCsv(src: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = src.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

/** "08:14" is read as that time today in India (the feed's time zone); anything else must parse as a date. */
function parseTime(v: string, today: Date): number | null {
  const s = v.trim();
  const hm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (hm) {
    const d = today.toISOString().slice(0, 10);
    return Date.parse(`${d}T${hm[1].padStart(2, "0")}:${hm[2]}:${hm[3] ?? "00"}+05:30`);
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

function rowsOf(src: string, name: string): Record<string, string>[] {
  const looksJson = /\.json$/i.test(name) || /^\s*[[{]/.test(src);
  if (looksJson) {
    const j = JSON.parse(src) as unknown;
    const arr = Array.isArray(j) ? j : j && typeof j === "object" && Array.isArray((j as { posts?: unknown }).posts) ? (j as { posts: unknown[] }).posts : null;
    if (!arr) throw new Error("the JSON must be a list of posts, or an object with a \"posts\" list");
    return arr.map((o) => Object.fromEntries(Object.entries((o ?? {}) as Record<string, unknown>).map(([k, v]) => [k, v == null ? "" : String(v)])));
  }
  const table = parseCsv(src);
  if (table.length < 2) throw new Error("the file needs a header row and at least one post");
  const header = table[0].map((h) => h.trim());
  return table.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

export function parseBatch(src: string, name = "", today = new Date()): ParsedBatch {
  const raw = rowsOf(src, name);
  const rows: BatchRow[] = [];
  const skipped: ParsedBatch["skipped"] = [];
  raw.forEach((r, i) => {
    const n = i + 2;
    const get = (k: string) => {
      for (const [key, v] of Object.entries(r)) if (ALIASES[key.trim().toLowerCase().replace(/[\s-]+/g, "_")] === k) return v.trim();
      return "";
    };
    if (rows.length >= BATCH_LIMITS.rows) return skipped.push({ row: n, reason: `over the ${BATCH_LIMITS.rows}-post limit` });
    const text = get("text");
    const account = get("account").replace(/^@/, "");
    const time = get("time");
    if (!text) return skipped.push({ row: n, reason: "no text" });
    if (!account) return skipped.push({ row: n, reason: "no account" });
    const t = time ? parseTime(time, today) : null;
    if (t === null) return skipped.push({ row: n, reason: time ? `"${time}" is not a time` : "no time" });
    const p = get("platform").toLowerCase();
    if (p && !PLATFORMS[p]) return skipped.push({ row: n, reason: `"${p}" is not chirp, relay or reel` });
    const created = get("account_created");
    const accountCreated = created ? Date.parse(created) : null;
    if (created && !Number.isFinite(accountCreated)) return skipped.push({ row: n, reason: `"${created}" is not a date` });
    const f = get("followers");
    const followers = f ? Number.parseInt(f.replace(/[,_]/g, ""), 10) : null;
    const type = get("type").toLowerCase();
    rows.push({
      text: text.slice(0, BATCH_LIMITS.textChars),
      account: account.slice(0, 40),
      t,
      platform: PLATFORMS[p] ?? "relay",
      accountCreated,
      followers: followers !== null && Number.isFinite(followers) && followers >= 0 ? followers : null,
      verified: /^(true|yes|y|1)$/i.test(get("verified")),
      relation: type === "repost" || type === "forward" || type === "quote" ? type : "none",
    });
  });
  rows.sort((a, b) => a.t - b.t);
  return { rows, skipped };
}
