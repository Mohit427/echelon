/**
 * The feed adapter: reads a feed in whatever shape it comes (JSON, nested or flat;
 * JSON Lines; CSV; a folder of media with a sidecar CSV), guesses which of its
 * fields mean what from their names and sample values, and turns every item into a
 * canonical FeedItem. The guess is shown to a person, who can correct any field and
 * save the mapping. Unmapped fields are kept in `extra`. Pure: runs in the browser
 * worker and in Node.
 */
import type { Platform } from "../contracts/post";
import { parseCsv } from "./csv";
import { FEED_FIELDS, type FeedField, type FeedItem, type FeedItemType, type FeedMapping } from "./schema";

/** One source item, flattened: nested keys become dotted paths, lists of objects become `path[].key` lists. */
export type FlatRecord = Record<string, unknown>;
export type FeedFormat = "json" | "jsonl" | "csv" | "folder";

export interface ReadResult {
  format: FeedFormat;
  records: FlatRecord[];
  /** For nested JSON: where the list of items was found ("" for a top-level list). */
  listPath?: string;
}

// ───────────────────────── Reading ─────────────────────────

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function flatten(obj: Record<string, unknown>, prefix = "", out: FlatRecord = {}): FlatRecord {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v)) flatten(v, path, out);
    else if (Array.isArray(v) && v.some(isPlainObject)) {
      // A list of objects: each of their fields becomes a list under `path[].field`.
      const parts = v.filter(isPlainObject).map((o) => flatten(o));
      const keys = new Set(parts.flatMap((p) => Object.keys(p)));
      for (const key of keys) out[`${path}[].${key}`] = parts.map((p) => p[key]).flat().filter((x) => x !== undefined);
    } else out[path] = v;
  }
  return out;
}

/** The list of items in a JSON document: the document itself, or its largest list of objects (two levels deep at most). */
function findList(j: unknown): { list: unknown[]; path: string } | null {
  if (Array.isArray(j)) return { list: j, path: "" };
  if (!isPlainObject(j)) return null;
  let best: { list: unknown[]; path: string } | null = null;
  const visit = (o: Record<string, unknown>, prefix: string, depth: number) => {
    for (const [k, v] of Object.entries(o)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (Array.isArray(v) && v.some(isPlainObject) && (!best || v.length > best.list.length)) best = { list: v, path };
      else if (isPlainObject(v) && depth < 2) visit(v, path, depth + 1);
    }
  };
  visit(j, "", 0);
  return best;
}

export function readRecords(src: string, name = ""): ReadResult {
  const text = src.replace(/^﻿/, "");
  const trimmed = text.trimStart();
  if (/\.jsonl$|\.ndjson$/i.test(name) || (/^\{/.test(trimmed) && /\}\s*\r?\n\s*\{/.test(trimmed))) {
    const records = text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l, i) => {
        try {
          return flatten(JSON.parse(l) as Record<string, unknown>);
        } catch {
          throw new Error(`line ${i + 1} is not JSON`);
        }
      });
    return { format: "jsonl", records };
  }
  if (/\.json$/i.test(name) || /^[[{]/.test(trimmed)) {
    const found = findList(JSON.parse(text) as unknown);
    if (!found) throw new Error("the JSON has no list of items");
    return { format: "json", listPath: found.path, records: found.list.filter(isPlainObject).map((o) => flatten(o)) };
  }
  const table = parseCsv(text);
  if (table.length < 2) throw new Error("the file needs a header row and at least one item");
  const header = table[0].map((h) => h.trim());
  return { format: "csv", records: table.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""]))) };
}

const MEDIA_EXT: Record<string, "image" | "video" | "audio"> = {
  jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image", bmp: "image", heic: "image",
  mp4: "video", webm: "video", mov: "video", mkv: "video", m4v: "video",
  mp3: "audio", wav: "audio", ogg: "audio", m4a: "audio", opus: "audio", aac: "audio", flac: "audio",
};
export function mediaTypeOf(src: string): "image" | "video" | "audio" | null {
  const ext = src.split(/[?#]/)[0].split(".").pop()?.toLowerCase() ?? "";
  return MEDIA_EXT[ext] ?? null;
}

/**
 * A folder of media with a sidecar CSV (or JSON): one item per sidecar row, plus one per media
 * file the sidecar does not list, so nothing in the folder goes uncounted.
 * `files` are paths relative to the folder.
 */
export function readMediaFolder(files: string[], sidecar: { src: string; name: string } | null): ReadResult & { fileField: string | null } {
  const media = files.filter((f) => mediaTypeOf(f));
  const rows = sidecar ? readRecords(sidecar.src, sidecar.name).records : [];
  const base = (f: string) => f.split(/[\\/]/).pop()!.toLowerCase();
  const known = new Set(media.map(base));
  // The sidecar column that names the files: the one whose values are most often files in the folder.
  let fileField: string | null = null;
  let bestHits = 0;
  for (const key of new Set(rows.flatMap((r) => Object.keys(r)))) {
    const hits = rows.filter((r) => typeof r[key] === "string" && known.has(base(r[key] as string))).length;
    if (hits > bestHits) [fileField, bestHits] = [key, hits];
  }
  const listed = new Set(fileField ? rows.map((r) => base(String(r[fileField!] ?? ""))) : []);
  const key = fileField ?? "file";
  const records = [...rows, ...media.filter((f) => !listed.has(base(f))).map((f) => ({ [key]: f }))];
  return { format: "folder", records, fileField: records.length ? key : null };
}

// ───────────────────────── Guessing the mapping ─────────────────────────

const PLATFORMS: Record<string, Platform> = {
  chirp: "chirp", twitter: "chirp", x: "chirp", tweet: "chirp", social: "chirp", facebook: "chirp", threads: "chirp", mastodon: "chirp",
  relay: "relay", whatsapp: "relay", telegram: "relay", signal: "relay", sms: "relay", messaging: "relay", chat: "relay",
  reel: "reel", reels: "reel", instagram: "reel", tiktok: "reel", youtube: "reel", shorts: "reel", video: "reel",
};

const TYPES: Record<string, FeedItemType> = {
  text: "text", post: "text", status: "text", message: "text", tweet: "text",
  image: "image", photo: "image", picture: "image", img: "image",
  video: "video", clip: "video", reel: "video",
  audio: "audio", voice: "audio", voice_note: "audio", "voice note": "audio", ptt: "audio",
  forward: "forward", forwarded: "forward", fwd: "forward", share: "forward",
};

/** Names a field goes by, most telling first. Matched against the last part of a path. */
const NAMES: Record<FeedField, string[]> = {
  id: ["id", "post_id", "msg_id", "message_id", "item_id", "uid", "guid", "tweet_id", "video_id"],
  platform: ["platform", "app", "network", "source_app", "service"],
  type: ["type", "kind", "media_type", "msg_type", "message_type", "content_type", "post_type"],
  author: ["handle", "username", "screen_name", "user", "author", "sender", "from", "account", "uploader", "channel", "poster", "user_name"],
  authorCreated: ["account_created", "account_created_at", "joined", "user_since", "member_since", "sender_joined", "registered", "created_at", "created", "joined_at"],
  followers: ["followers", "followers_count", "follower_count", "subscribers", "subscriber_count", "fans"],
  verified: ["verified", "is_verified", "blue_check"],
  text: ["text", "full_text", "message", "body", "content", "caption", "post", "description", "title", "transcript"],
  media: ["media", "media_url", "media_urls", "url", "urls", "attachments", "attachment", "image", "images", "video", "file", "filename", "file_name", "path"],
  t: ["timestamp", "time", "created_at", "posted_at", "sent_at", "date", "datetime", "ts", "uploaded", "uploaded_at", "published", "published_at"],
  forwardCount: ["forward_count", "forwards", "forwarded_times", "times_forwarded", "shares", "share_count", "retweet_count", "retweets", "reposts", "repost_count"],
  replyTo: ["reply_to", "in_reply_to", "in_reply_to_id", "reply_to_id", "parent", "parent_id", "quoted_id", "forwarded_from", "forward_of"],
  lang: ["lang", "language", "locale"],
};

/** Path parts that say a field describes the author, not the item. */
const AUTHOR_CONTEXT = /(^|\.|\[\]\.)(author|user|sender|account|uploader|channel|owner|profile|poster|from)(\.|\[\]|$)|^(sender|user|author|account|uploader|channel|owner|profile)_/i;

const norm = (s: string) => s.toLowerCase().replace(/[\s-]+/g, "_");
const lastPart = (path: string) => norm(path.split(/\.|\[\]\./).pop()!);

export function parseTime(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v > 1e12 ? v : v > 1e9 ? v * 1000 : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim();
  if (/^\d{10}(\.\d+)?$/.test(s)) return Number(s) * 1000;
  if (/^\d{13}$/.test(s)) return Number(s);
  if (!/\d{4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(s)) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}
const isInt = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0) || (typeof v === "string" && /^\d[\d,_]*$/.test(v.trim()));
const isBool = (v: unknown) => typeof v === "boolean" || (typeof v === "string" && /^(true|false|yes|no|y|n|0|1)$/i.test(v.trim()));
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(strings) : v == null || v === "" ? [] : [String(v)]);
const isMediaRef = (v: unknown) => strings(v).length > 0 && strings(v).every((s) => s.split(/[;|]/).every((x) => mediaTypeOf(x.trim()) !== null));
const isWords = (v: unknown) => typeof v === "string" && v.trim().length >= 12 && /\s/.test(v.trim());

/** How well each field's sample values fit, 0..1 (share of non-empty samples that pass). */
const VALUE_TESTS: Record<FeedField, (v: unknown) => boolean> = {
  id: (v) => (typeof v === "string" || typeof v === "number") && String(v).trim().length > 0 && String(v).length < 80 && !/\s/.test(String(v)),
  platform: (v) => typeof v === "string" && norm(v) in PLATFORMS,
  type: (v) => typeof v === "string" && norm(v).replace(/_/g, " ") in TYPES || (typeof v === "string" && norm(v) in TYPES),
  author: (v) => typeof v === "string" && v.trim().length > 0 && v.trim().length <= 40 && !/\s{2,}/.test(v),
  authorCreated: (v) => parseTime(v) !== null,
  followers: isInt,
  verified: isBool,
  text: isWords,
  media: isMediaRef,
  t: (v) => parseTime(v) !== null,
  forwardCount: isInt,
  replyTo: (v) => typeof v === "string" || typeof v === "number",
  lang: (v) => typeof v === "string" && /^([a-z]{2,3}([-_][a-z]{2})?|english|hindi)$/i.test(v.trim()),
};

export interface FieldGuess {
  path: string | null;
  /** Why: matched by name and values, by name only, or by values only. */
  by: "name+values" | "name" | "values" | null;
  /** Up to three sample values from the source, for a person to check the guess. */
  samples: string[];
}

export interface MappingGuess {
  mapping: FeedMapping;
  fields: Record<FeedField, FieldGuess>;
  /** Every source path with a few sample values, for the correction screen. */
  paths: { path: string; samples: string[] }[];
}

export function guessMapping(records: FlatRecord[], name: string): MappingGuess {
  const sample = records.slice(0, 200);
  const paths = [...new Set(sample.flatMap((r) => Object.keys(r)))];
  const valuesOf = (p: string) => sample.map((r) => r[p]).filter((v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0));
  const samplesOf = (p: string) => valuesOf(p).slice(0, 3).map((v) => (Array.isArray(v) ? v.join(", ") : String(v)).slice(0, 80));

  const fit = (field: FeedField, p: string) => {
    const vals = valuesOf(p);
    if (!vals.length) return 0;
    const test = VALUE_TESTS[field];
    return vals.filter((v) => test(v)).length / vals.length;
  };

  // Score every (field, path) pair; take the best pairs greedily so one path feeds one field.
  const pairs: { field: FeedField; path: string; score: number; by: FieldGuess["by"] }[] = [];
  for (const field of FEED_FIELDS)
    for (const p of paths) {
      const last = lastPart(p);
      const names = NAMES[field];
      const authorish = AUTHOR_CONTEXT.test(p);
      let nameScore = names.includes(last) ? 3 - names.indexOf(last) / names.length : names.some((n) => last.includes(n) && n.length >= 4) ? 1 : 0;
      // "created_at" means the item's time at the top level and the account's age under the author.
      if (field === "t" && authorish) nameScore = 0;
      if (field === "authorCreated" && !authorish && !["account_created", "account_created_at", "joined", "user_since", "member_since", "sender_joined", "registered", "joined_at"].includes(last)) nameScore = 0;
      if ((field === "followers" || field === "verified") && !nameScore) continue;
      if (field === "author" && authorish && !names.includes(last) && !["name", "login"].includes(last)) nameScore = 0;
      if (field === "author" && authorish && ["name", "login"].includes(last)) nameScore = 1.5;
      if (field === "id" && authorish) nameScore = 0;
      const valueScore = fit(field, p);
      if (nameScore === 0 && valueScore < 0.9) continue;
      // Values alone are trusted only for fields whose values are unmistakable.
      if (nameScore === 0 && !["text", "media", "t", "platform", "lang"].includes(field)) continue;
      if (nameScore > 0 && valueScore < 0.5) continue;
      const score = nameScore * 2 + valueScore * 3 + (field === "text" ? Math.min(1, avgLen(valuesOf(p)) / 80) : 0);
      pairs.push({ field, path: p, score, by: nameScore && valueScore ? "name+values" : nameScore ? "name" : "values" });
    }
  pairs.sort((a, b) => b.score - a.score);
  const taken = new Set<string>();
  const fields = Object.fromEntries(FEED_FIELDS.map((f) => [f, { path: null, by: null, samples: [] } as FieldGuess])) as Record<FeedField, FieldGuess>;
  for (const pr of pairs) {
    if (fields[pr.field].path || taken.has(pr.path)) continue;
    fields[pr.field] = { path: pr.path, by: pr.by, samples: samplesOf(pr.path) };
    taken.add(pr.path);
  }
  const mapping: FeedMapping = {
    name,
    fields: Object.fromEntries(FEED_FIELDS.filter((f) => fields[f].path).map((f) => [f, fields[f].path!])),
  };
  // A feed with no platform field is one app's export: decide which, once, for the whole feed.
  if (!mapping.fields.platform) mapping.defaults = { platform: feedPlatform(sample, mapping, paths) };
  return { mapping, fields, paths: paths.map((p) => ({ path: p, samples: samplesOf(p) })) };
}

/** Messaging if items are forwarded or sit in groups or chats; video if most items are videos; otherwise social. */
function feedPlatform(sample: FlatRecord[], mapping: FeedMapping, paths: string[]): Platform {
  const f = mapping.fields;
  const typeVals = f.type ? sample.map((r) => norm(String(r[f.type!] ?? ""))) : [];
  const messaging = paths.some((p) => /^(group|chat|chat_id|group_name|conversation|thread)$/i.test(lastPart(p))) || /forward/i.test(f.forwardCount ?? "") || typeVals.some((v) => TYPES[v] === "forward" || TYPES[v] === "audio");
  if (messaging) return "relay";
  const media = f.media ? sample.flatMap((r) => strings(r[f.media!])).map(mediaTypeOf) : [];
  if (media.length && media.filter((m) => m === "video").length / sample.length >= 0.5) return "reel";
  return "chirp";
}

function avgLen(vals: unknown[]): number {
  const s = vals.filter((v): v is string => typeof v === "string");
  return s.length ? s.reduce((a, v) => a + v.length, 0) / s.length : 0;
}

// ───────────────────────── Applying it ─────────────────────────

export interface AdaptResult {
  items: FeedItem[];
  /** Items left out, with the reason; `index` counts from 0 in the source list. */
  skipped: { index: number; reason: string }[];
}

/** Reads the script, not the words: Devanagari is Hindi, Latin letters English. Other scripts are kept as "und". */
export function detectLang(text: string): string | null {
  if (!text.trim()) return null;
  const deva = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (deva === 0 && latin === 0) return "und";
  return deva > latin * 0.3 ? "hi" : "en";
}

function normLang(v: string): string {
  const s = v.trim().toLowerCase();
  if (s === "english") return "en";
  if (s === "hindi") return "hi";
  return s.split(/[-_]/)[0];
}

export function applyMapping(records: FlatRecord[], mapping: FeedMapping, opts: { mediaBase?: string } = {}): AdaptResult {
  const items: FeedItem[] = [];
  const skipped: AdaptResult["skipped"] = [];
  const used = new Set(Object.values(mapping.fields));
  const ids = new Set<string>();
  records.forEach((r, index) => {
    const get = (f: FeedField) => (mapping.fields[f] ? r[mapping.fields[f]!] : undefined);
    const one = (f: FeedField) => {
      const v = get(f);
      return Array.isArray(v) ? v[0] : v;
    };
    const str = (f: FeedField) => {
      const v = one(f);
      return v == null ? "" : String(v).trim();
    };

    const t = parseTime(one("t"));
    if (t === null) return skipped.push({ index, reason: mapping.fields.t ? `"${str("t")}" is not a time` : "no time field is mapped" });

    const text = str("text");
    const media = strings(get("media"))
      .flatMap((s) => s.split(/[;|]/))
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => ({ src: opts.mediaBase && !/^[a-z]+:|^\//i.test(s) ? `${opts.mediaBase.replace(/\/$/, "")}/${s}` : s, type: mediaTypeOf(s) ?? "image" }));
    if (!text && !media.length) return skipped.push({ index, reason: "no words and no media" });

    let id = str("id") || `${mapping.name}-${index + 1}`;
    if (ids.has(id)) id = `${id}#${index + 1}`;
    ids.add(id);

    const forwardRaw = str("forwardCount");
    const forwardCount = forwardRaw && isInt(forwardRaw) ? Number.parseInt(forwardRaw.replace(/[,_]/g, ""), 10) : null;
    const typeRaw = norm(str("type")).replace(/_/g, " ");
    const mediaKind = media[0]?.type;
    const type: FeedItemType =
      TYPES[typeRaw] ?? TYPES[typeRaw.replace(/ /g, "_")] ?? (mediaKind === "video" ? "video" : mediaKind === "audio" ? "audio" : mediaKind === "image" ? "image" : "text");
    const platformRaw = norm(str("platform"));
    const platform: Platform = PLATFORMS[platformRaw] ?? mapping.defaults?.platform ?? (type === "video" ? "reel" : type === "forward" || type === "audio" ? "relay" : "chirp");

    const created = parseTime(one("authorCreated"));
    const followersRaw = str("followers");
    const verifiedRaw = str("verified");
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) if (!used.has(k)) extra[k] = v;
    if (platformRaw && !PLATFORMS[platformRaw]) extra["platform (unrecognised)"] = str("platform");

    items.push({
      id,
      platform,
      type,
      author: {
        handle: str("author").replace(/^@/, "") || "unknown",
        createdAt: created !== null ? new Date(created).toISOString() : null,
        followers: followersRaw && isInt(followersRaw) ? Number.parseInt(followersRaw.replace(/[,_]/g, ""), 10) : null,
        verified: verifiedRaw ? /^(true|yes|y|1)$/i.test(verifiedRaw) : null,
      },
      text,
      media,
      t: new Date(t).toISOString(),
      forwardCount,
      replyTo: str("replyTo") || null,
      lang: str("lang") ? normLang(str("lang")) : detectLang(text),
      extra,
    });
  });
  return { items, skipped };
}

/** Read, guess and apply in one go, for scripts and tests. A saved mapping wins over the guess. */
export function adaptFeed(src: string, name: string, saved?: FeedMapping): AdaptResult & { guess: MappingGuess; format: FeedFormat } {
  const { records, format } = readRecords(src, name);
  const guess = guessMapping(records, name.replace(/\.[^.]+$/, ""));
  return { ...applyMapping(records, saved ?? guess.mapping), guess, format };
}
