import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { FeedItem } from "../feed/schema";
import { WatchLoop, summarizeCoverage, type StateStore, type WatchState } from "../watch/loop";
import { fileStateStore, fileTailSource, folderSource } from "../watch/node";
import { httpSource, listSource, replaySource } from "../watch/sources";
import { ROOT } from "../../scripts/lib/load";

const T0 = Date.parse("2026-12-11T06:00:00Z");
function item(i: number, minute: number, over: Partial<FeedItem> = {}): FeedItem {
  return {
    id: `I-${i}`,
    platform: (["chirp", "relay", "reel"] as const)[i % 3],
    type: i % 3 === 2 ? "video" : "text",
    author: { handle: `a${i % 5}`, createdAt: null, followers: null, verified: null },
    text: `item ${i}`,
    media: [],
    t: new Date(T0 + minute * 60_000).toISOString(),
    forwardCount: null,
    replyTo: null,
    lang: "en",
    extra: {},
    ...over,
  };
}
const memoryStore = (): StateStore & { data: Map<string, WatchState> } => {
  const data = new Map<string, WatchState>();
  return { data, load: async (s) => structuredClone(data.get(s) ?? null), save: async (s) => void data.set(s.source, structuredClone(s)) };
};

describe("watch loop", () => {
  it("replays a feed on the clock: every item once, in time order, never ahead of the clock", async () => {
    const items = Array.from({ length: 40 }, (_, i) => item(i, (i * 7) % 120)); // out of order on purpose
    const got: string[] = [];
    const clocks: number[] = [];
    const loop = new WatchLoop(replaySource("replay", items, { start: T0, stepMs: 10 * 60_000 }), (batch, now) => {
      for (const it of batch) {
        expect(Date.parse(it.t)).toBeLessThanOrEqual(now);
        got.push(it.id);
      }
      clocks.push(now);
      return { screened: batch.map((b) => b.id) };
    });
    while (!(await loop.tick()).done);
    expect(got.slice().sort()).toEqual(items.map((i) => i.id).sort());
    expect(new Set(got).size).toBe(got.length);
    expect(clocks).toEqual(clocks.slice().sort((a, b) => a - b));
    const c = loop.coverage();
    expect(c.seen).toBe(40);
    expect(c.screened).toBe(40);
    expect(c.byPlatform.chirp + c.byPlatform.relay + c.byPlatform.reel).toBe(40);
    expect(c.byType.video).toBe(items.filter((i) => i.type === "video").length);
  });

  it("holds the clock while there is a backlog, and reads it again at once", async () => {
    const items = Array.from({ length: 30 }, (_, i) => item(i, 1)); // all in the first minute
    const loop = new WatchLoop(replaySource("replay", items, { start: T0, stepMs: 60_000 }), (b) => ({ screened: b.map((x) => x.id) }), { maxPerRead: 8 });
    const r1 = await loop.tick();
    expect(r1).toMatchObject({ fresh: 8, backlog: 22, done: false });
    expect(loop.coverage().backlog).toBe(22);
    while (!(await loop.tick()).done);
    expect(loop.coverage()).toMatchObject({ seen: 30, backlog: 0 });
  });

  it("resumes from its saved cursor after a restart: nothing missed, nothing read twice", async () => {
    const items = Array.from({ length: 25 }, (_, i) => item(i, i * 3));
    const store = memoryStore();
    const got: string[] = [];
    const sink = (b: FeedItem[]) => (got.push(...b.map((x) => x.id)), { screened: b.map((x) => x.id) });
    const src = () => replaySource("replay", items, { start: T0, stepMs: 15 * 60_000 });
    const first = new WatchLoop(src(), sink, { store });
    await first.tick();
    await first.tick();
    const half = got.length;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(25);
    const second = new WatchLoop(src(), sink, { store });
    expect(await second.restore()).toBe(true);
    while (!(await second.tick()).done);
    expect(got.slice().sort()).toEqual(items.map((i) => i.id).sort());
    expect(second.coverage().seen).toBe(25);
  });

  it("drops an item a source hands over twice, and counts it", async () => {
    const items = [item(1, 1), item(2, 2), item(1, 3)];
    const loop = new WatchLoop(listSource("list", items), (b) => ({ screened: b.map((x) => x.id) }));
    await loop.tick();
    expect(loop.coverage()).toMatchObject({ seen: 2, duplicates: 1 });
  });

  it("runs by itself once started, and stops when told", async () => {
    const items = Array.from({ length: 6 }, (_, i) => item(i, i));
    const pending: (() => void)[] = [];
    const timers = { set: (fn: () => void) => pending.push(fn), clear: () => {} };
    const loop = new WatchLoop(listSource("list", items), (b) => ({ screened: b.map((x) => x.id) }), { maxPerRead: 2, timers });
    loop.start();
    for (let k = 0; k < 3; k++) {
      pending.shift()!();
      await new Promise((r) => setTimeout(r, 0));
    }
    expect(loop.coverage().seen).toBe(6);
    loop.stop();
    expect(loop.running).toBe(false);
  });

  it("loses nothing when processing a batch fails: the same items come again on the next read", async () => {
    const items = Array.from({ length: 4 }, (_, i) => item(i, i));
    let fail = true;
    const got: string[] = [];
    const loop = new WatchLoop(listSource("list", items), (b) => {
      if (fail) {
        fail = false;
        throw new Error("checker crashed");
      }
      got.push(...b.map((x) => x.id));
      return { screened: b.map((x) => x.id) };
    });
    await expect(loop.tick()).rejects.toThrow("checker crashed");
    expect(loop.coverage()).toMatchObject({ seen: 0, duplicates: 0 });
    await loop.tick();
    expect(got).toEqual(["I-0", "I-1", "I-2", "I-3"]);
    expect(loop.coverage()).toMatchObject({ seen: 4, screened: 4, duplicates: 0 });
  });

  it("sets aside an item that always crashes the checker after 3 tries, and keeps reading the rest", async () => {
    const items = Array.from({ length: 4 }, (_, i) => item(i, i));
    const got: string[] = [];
    let calls = 0;
    const loop = new WatchLoop(listSource("list", items), (b) => {
      calls++;
      if (b.some((x) => x.id === "I-2")) throw new Error("bad item");
      got.push(...b.map((x) => x.id));
      return { screened: b.map((x) => x.id) };
    });
    await expect(loop.tick()).rejects.toThrow("bad item");
    await expect(loop.tick()).rejects.toThrow("bad item");
    await loop.tick(); // third failure: one at a time
    expect(got).toEqual(["I-0", "I-1", "I-3"]);
    expect(calls).toBe(3 + 4);
    expect(loop.coverage()).toMatchObject({ seen: 4, screened: 3, setAside: [{ id: "I-2", reason: "bad item" }] });
    expect((await loop.tick()).fresh).toBe(0);
  });

  it("counts items the sink marks as deep-checked while it is still processing them", async () => {
    let loop!: WatchLoop;
    loop = new WatchLoop(listSource("list", [item(1, 0), item(2, 1)]), (b) => {
      loop.markDeepChecked(b.map((x) => x.id));
      return { screened: b.map((x) => x.id) };
    });
    await loop.tick();
    expect(summarizeCoverage(loop.coverage()).deepShare).toBe(1);
  });

  it("counts deep checks once per item and keeps the earliest flag per story", async () => {
    const loop = new WatchLoop(listSource("list", [item(1, 0), item(2, 10), item(3, 20)]), (b) => ({ screened: b.map((x) => x.id) }));
    await loop.tick();
    loop.markDeepChecked(["I-1", "I-2"]);
    loop.markDeepChecked(["I-2", "I-3", "not-seen"]);
    loop.recordFlag({ storyId: "S", firstPostT: T0, flaggedT: T0 + 30 * 60_000, reportedT: null, label: "x" });
    loop.recordFlag({ storyId: "S", firstPostT: T0, flaggedT: T0 + 20 * 60_000, reportedT: null, label: "x" });
    const s = summarizeCoverage(loop.coverage());
    expect(s).toMatchObject({ seen: 3, deepShare: 1, flagged: 1, medianMinutesToFlag: 20, beforeReport: null });
  });
});

describe("watch sources", () => {
  it("tails a growing JSON Lines file and a growing CSV, reading only what was added", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "echelon-tail-"));
    try {
      const jl = path.join(dir, "feed.jsonl");
      const line = (i: number) => JSON.stringify({ id: `J${i}`, time: `2026-12-11T06:0${i}:00Z`, text: `Velmora update number ${i}`, user: `u${i}` }) + "\n";
      fs.writeFileSync(jl, line(1) + line(2));
      const store = fileStateStore(path.join(dir, "state.json"));
      const got: string[] = [];
      const sink = (b: FeedItem[]) => (got.push(...b.map((x) => x.id)), { screened: [] });
      const loop = new WatchLoop(fileTailSource(jl), sink, { store });
      await loop.tick();
      fs.appendFileSync(jl, line(3) + '{"id":"J4","ti'); // the last line is still being written
      await loop.tick();
      expect(got).toEqual(["J1", "J2", "J3"]);
      fs.appendFileSync(jl, 'me":"2026-12-11T06:04:00Z","text":"Velmora update number 4","user":"u4"}\n');
      const again = new WatchLoop(fileTailSource(jl), sink, { store }); // a restart
      await again.restore();
      await again.tick();
      expect(got).toEqual(["J1", "J2", "J3", "J4"]);

      const csv = path.join(dir, "feed.csv");
      fs.writeFileSync(csv, "id,time,text,user\nC1,2026-12-11T06:01:00Z,Velmora is calm today,a\n");
      const seen: string[] = [];
      const csvLoop = new WatchLoop(fileTailSource(csv), (b) => (seen.push(...b.map((x) => x.id)), { screened: [] }));
      await csvLoop.tick();
      fs.appendFileSync(csv, 'C2,2026-12-11T06:02:00Z,"Velmora, still calm",b\n');
      await csvLoop.tick();
      expect(seen).toEqual(["C1", "C2"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("watches the media folder fixture and picks up a file added later", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "echelon-folder-"));
    try {
      const src = path.join(ROOT, "fixtures/feeds/reel-folder");
      for (const f of fs.readdirSync(src)) if (f !== "unlisted-upload.png") fs.copyFileSync(path.join(src, f), path.join(dir, f));
      const got: string[] = [];
      const loop = new WatchLoop(folderSource(dir), (b) => (got.push(...b.map((x) => x.id)), { screened: [] }));
      await loop.tick();
      expect(got).toHaveLength(5);
      fs.appendFileSync(path.join(dir, "sidecar.csv"), "late-clip.mp4,dunmere_vlogs,2026-12-11T11:00:00+05:30,Jetty repairs started,2020-03-01,300\n");
      fs.copyFileSync(path.join(src, "jetty-walkthrough.mp4"), path.join(dir, "late-clip.mp4"));
      await loop.tick();
      expect(got).toHaveLength(6);
      expect(loop.coverage().byType.video).toBe(4);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("polls an endpoint and hands over only what is new to the loop", async () => {
    let calls = 0;
    const feed = [
      { id: "H1", time: "2026-12-11T06:01:00Z", text: "Velmora Metro running late", user: "a" },
      { id: "H2", time: "2026-12-11T06:02:00Z", text: "Velmora Metro back on time", user: "b" },
    ];
    const fakeFetch = (async (url: string) => {
      calls++;
      const since = decodeURIComponent(new URL(url).searchParams.get("since") ?? "");
      const body = JSON.stringify(feed.slice(0, calls + 0).filter((f) => !since || f.time > since));
      return new Response(body, { headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const got: string[] = [];
    const loop = new WatchLoop(httpSource("http", "https://feed.example/items?since={since}", { fetch: fakeFetch }), (b) => (got.push(...b.map((x) => x.id)), { screened: [] }));
    await loop.tick();
    await loop.tick();
    await loop.tick();
    expect(got).toEqual(["H1", "H2"]);
  });
});
