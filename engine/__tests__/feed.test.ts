import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { adaptFeed, applyMapping, flatten, guessMapping, readMediaFolder, readRecords } from "../feed/adapter";
import { FeedItem } from "../feed/schema";
import { parseCsv } from "../feed/csv";
import { ROOT } from "../../scripts/lib/load";

const FEEDS = path.join(ROOT, "fixtures/feeds");
const read = (f: string) => fs.readFileSync(path.join(FEEDS, f), "utf8");

describe("feed adapter: three feeds in different shapes", () => {
  it("nested JSON (a social API export) loads every item, with author fields from inside the item", () => {
    const src = read("chirp-export.json");
    const count = JSON.parse(src).data.length;
    const { items, skipped, guess, format } = adaptFeed(src, "chirp-export.json");
    expect(format).toBe("json");
    expect(skipped).toEqual([]);
    expect(items).toHaveLength(count);
    expect(guess.mapping.fields).toMatchObject({
      id: "id",
      t: "created_at",
      text: "text",
      author: "author.username",
      authorCreated: "author.created_at",
      followers: "author.public_metrics.followers_count",
      verified: "author.verified",
      forwardCount: "public_metrics.retweet_count",
      replyTo: "in_reply_to_id",
      lang: "lang",
      media: "attachments.media[].url",
    });
    const collapse = items.find((i) => i.id === "CH-9003")!;
    expect(guess.mapping.defaults).toEqual({ platform: "chirp" });
    expect(collapse).toMatchObject({ platform: "chirp", type: "image", author: { handle: "truth_tide_44", followers: 11, verified: false }, forwardCount: 402 });
    expect(collapse.media).toEqual([{ src: "https://media.chirp.example/jetty-collapse.jpg", type: "image" }]);
    // Unmapped fields are kept, never dropped.
    expect(collapse.extra["public_metrics.like_count"]).toBe(1206);
    expect(collapse.extra["author.name"]).toBe("truth tide");
  });

  it("flat CSV (a messaging-group export) loads every row, with forwards and voice notes typed", () => {
    const src = read("relay-groups.csv");
    const count = parseCsv(src).length - 1;
    const { items, skipped, guess } = adaptFeed(src, "relay-groups.csv");
    expect(skipped).toEqual([]);
    expect(items).toHaveLength(count);
    expect(guess.mapping.fields).toMatchObject({ id: "msg_id", t: "sent_at", author: "sender", authorCreated: "sender_joined", text: "message", forwardCount: "forwarded_times", type: "msg_type", media: "attachment", lang: "lang" });
    expect(items.find((i) => i.id === "RL-501")).toMatchObject({ type: "forward", platform: "relay", forwardCount: 42 });
    expect(items.find((i) => i.id === "RL-507")).toMatchObject({ type: "audio", platform: "relay", text: "", media: [{ src: "jetty-voice-note.ogg", type: "audio" }] });
    expect(items[0].extra.group).toBe("Velmora Residents 3");
    // No platform column: a messaging export is Relay throughout, decided once for the feed.
    expect(guess.mapping.defaults).toEqual({ platform: "relay" });
    expect(items.every((i) => i.platform === "relay")).toBe(true);
  });

  it("a media folder with a sidecar CSV loads every row, plus files the sidecar does not list", () => {
    const dir = path.join(FEEDS, "reel-folder");
    const files = fs.readdirSync(dir);
    const sidecarRows = parseCsv(read("reel-folder/sidecar.csv")).length - 1;
    const mediaFiles = files.filter((f) => /\.(mp4|png)$/.test(f)).length;
    const { records, fileField } = readMediaFolder(files, { src: read("reel-folder/sidecar.csv"), name: "sidecar.csv" });
    expect(fileField).toBe("filename");
    expect(records).toHaveLength(sidecarRows + 1); // one image is not in the sidecar
    const guess = guessMapping(records, "reel-folder");
    expect(guess.mapping.fields).toMatchObject({ media: "filename", author: "uploader", t: "uploaded", text: "caption", authorCreated: "channel_created" });
    // The unlisted file has no time of its own; the person maps or skips it, and it is reported, not lost.
    const { items, skipped } = applyMapping(records, guess.mapping, { mediaBase: "fixtures/feeds/reel-folder" });
    expect(items.length + skipped.length).toBe(mediaFiles);
    expect(skipped).toEqual([{ index: sidecarRows, reason: `"" is not a time` }]);
    expect(items.filter((i) => i.type === "video")).toHaveLength(3);
    expect(items.every((i) => i.platform === "reel")).toBe(true);
    expect(items[0].media[0].src).toBe("fixtures/feeds/reel-folder/jetty-walkthrough.mp4");
  });

  it("every item from every feed is a valid FeedItem", () => {
    const all = [...adaptFeed(read("chirp-export.json"), "chirp-export.json").items, ...adaptFeed(read("relay-groups.csv"), "relay-groups.csv").items];
    for (const it of all) expect(() => FeedItem.parse(it)).not.toThrow();
  });
});

describe("feed adapter details", () => {
  it("reads JSON Lines and finds the item list inside a wrapper object", () => {
    const jsonl = '{"id":1,"ts":1765420000,"body":"Velmora Metro is running late today","user":{"login":"a"}}\n{"id":2,"ts":1765420060,"body":"Velmora Metro back on time","user":{"login":"b"}}\n';
    const r = readRecords(jsonl, "x.jsonl");
    expect(r.format).toBe("jsonl");
    expect(r.records[0]).toMatchObject({ id: 1, "user.login": "a" });
    const g = guessMapping(r.records, "x");
    expect(g.mapping.fields).toMatchObject({ t: "ts", text: "body", author: "user.login" });
    expect(readRecords(JSON.stringify({ feed: { page: 1, items: [{ a: 1 }, { a: 2 }] } })).listPath).toBe("feed.items");
  });
  it("flattens lists of objects into lists", () => {
    expect(flatten({ a: { b: [{ u: "x.jpg" }, { u: "y.jpg" }] } })).toEqual({ "a.b[].u": ["x.jpg", "y.jpg"] });
  });
  it("skips items with no time, or no words and no media, and says why", () => {
    const { items, skipped } = adaptFeed("time,text,user\n2026-12-11T08:00:00Z,hello there Velmora,a\nsoon,hi there friends,b\n2026-12-11T08:01:00Z,,c\n", "x.csv");
    expect(items).toHaveLength(1);
    expect(skipped).toEqual([
      { index: 1, reason: '"soon" is not a time' },
      { index: 2, reason: "no words and no media" },
    ]);
  });
});
