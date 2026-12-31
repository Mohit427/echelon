import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { adaptFeed, applyMapping, flatten, guessMapping, parseTime, readMediaFolder, readRecords } from "../feed/adapter";
import { toPost } from "../feed/ingest";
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
    // The unlisted file has no time of its own: it is kept, in the order it arrived, and says so.
    const { items, skipped } = applyMapping(records, guess.mapping, { mediaBase: "fixtures/feeds/reel-folder" });
    expect(items).toHaveLength(mediaFiles);
    expect(skipped).toEqual([]);
    expect(items[sidecarRows]).toMatchObject({ extra: { _timeFrom: "arrival order" } });
    expect(Date.parse(items[sidecarRows].t)).toBe(Date.parse(items[sidecarRows - 1].t) + 60_000);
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
  it("keeps an item whose time it cannot read, in the order it arrived, and skips one with no words and no media", () => {
    const { items, skipped } = adaptFeed("time,text,user\n2026-12-11T08:00:00Z,hello there Velmora,a\nsoon,hi there friends,b\n2026-12-11T08:01:00Z,,c\n", "x.csv");
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ t: "2026-12-11T08:01:00.000Z", extra: { _timeFrom: "arrival order", "time (unreadable)": "soon" } });
    expect(skipped).toEqual([{ index: 2, reason: "no words and no media" }]);
  });
});

describe("feed adapter: the time and list shapes real exports use", () => {
  const BASE = "2026-12-25T00:00:00.000Z";
  const withBase = (src: string, name: string) => {
    const { guess } = adaptFeed(src, name);
    return { guess, ...applyMapping(readRecords(src, name).records, { ...guess.mapping, time: { kind: "absolute", ...guess.mapping.time, base: BASE } }) };
  };

  it("reads day-first dates like 25/12/2026 14:30, and month-first ones when the feed shows it", () => {
    const dmy = adaptFeed("date,message,sender\n25/12/2026 14:30,Velmora bridge closed say police,a\n03/01/2027 9:05 pm,Velmora bridge open again,b\n", "g.csv");
    expect(dmy.items.map((i) => i.t)).toEqual(["2026-12-25T14:30:00.000Z", "2027-01-03T21:05:00.000Z"]);
    expect(dmy.guess.mapping.time).toEqual({ kind: "absolute", dateOrder: "dmy" });
    const mdy = adaptFeed("date,message,sender\n12/25/2026 14:30,Velmora bridge closed say police,a\n01/03/2027 09:05,Velmora bridge open again,b\n", "g.csv");
    expect(mdy.items.map((i) => i.t)).toEqual(["2026-12-25T14:30:00.000Z", "2027-01-03T09:05:00.000Z"]);
    expect(parseTime("31/02/2026 10:00")).toBeNull();
    expect(parseTime("25/12/2026 14:30 +05:30")).toBe(Date.parse("2026-12-25T09:00:00Z"));
  });

  it("reads clock-only times on the feed's day, running on past midnight", () => {
    const r = withBase("time,text,user\n23:58,Velmora market fire rumour spreads,a\n11:59 PM,Velmora market fire is old news,b\n00:03,Velmora market fire denied,c\n", "c.csv");
    expect(r.guess.mapping.time).toEqual({ kind: "clock" });
    expect(r.items.map((i) => i.t)).toEqual(["2026-12-25T23:58:00.000Z", "2026-12-25T23:59:00.000Z", "2026-12-26T00:03:00.000Z"]);
  });

  it("reads offsets in seconds from the feed's start", () => {
    const r = withBase(JSON.stringify([{ offset: 0, text: "Velmora flood photo shared widely" }, { offset: 90, text: "Velmora flood photo is from 2019" }, { offset: 3600, text: "Velmora flood photo debunked" }]), "o.json");
    expect(r.guess.mapping.fields.t).toBe("offset");
    expect(r.guess.mapping.time).toEqual({ kind: "offset", unit: "s" });
    expect(r.items.map((i) => i.t)).toEqual(["2026-12-25T00:00:00.000Z", "2026-12-25T00:01:30.000Z", "2026-12-25T01:00:00.000Z"]);
  });

  it("reads every list when the feed keeps one list per app, and takes the app from the list's name", () => {
    const doc = {
      exported: "2026-12-25",
      chirp: [{ id: "c1", text: "Velmora Metro stopped near Lantern Market", time: "2026-12-25T08:00:00Z", user: "a" }],
      relay: [
        { id: "r1", text: "Forwarded: Velmora Metro stopped, stay home", time: "2026-12-25T08:02:00Z", user: "b" },
        { id: "r2", text: "Forwarded again: Velmora Metro stopped", time: "2026-12-25T08:03:00Z", user: "c" },
      ],
      reel: [{ id: "v1", text: "Video of the Velmora Metro platform", time: "2026-12-25T08:05:00Z", user: "d" }],
    };
    const r = adaptFeed(JSON.stringify(doc), "apps.json");
    expect(r.items.map((i) => [i.id, i.platform])).toEqual([["c1", "chirp"], ["r1", "relay"], ["r2", "relay"], ["v1", "reel"]]);
  });

  it("keeps every item of a feed with no times at all, in arrival order, and marks them so timing is not read", () => {
    const r = withBase(JSON.stringify([{ text: "Velmora water supply poisoned, do not drink" }, { text: "Velmora water supply is safe say officials" }, { text: "Velmora water rumour again" }]), "n.json");
    expect(r.items).toHaveLength(3);
    expect(r.items.map((i) => i.t)).toEqual(["2026-12-25T00:00:00.000Z", "2026-12-25T00:01:00.000Z", "2026-12-25T00:02:00.000Z"]);
    expect(r.items.every((i) => i.extra._timeFrom === "arrival order")).toBe(true);
    expect(toPost(r.items[0], [], () => false).timeFromOrder).toBe(true);
  });
});
