/**
 * Feed sources the watch loop can read, usable in the browser and in Node:
 *   replay  a recorded feed played forward on a simulated clock, one step per read
 *   list    items already in memory (a dropped file), handed over in reads of at most `max`
 *   http    an endpoint polled for its latest items, in any format the adapter reads
 * Node-only sources (file tail, folder watch) live in node.ts.
 */
import { adaptFeed } from "../feed/adapter";
import type { FeedItem, FeedMapping } from "../feed/schema";
import type { WatchSource } from "./loop";

const tOf = (it: FeedItem) => Date.parse(it.t);

/**
 * Plays `items` forward from `start`, `stepMs` of feed time per read. The cursor holds the
 * index of the next item and the clock, so a restarted loop resumes at the same moment.
 */
export function replaySource(name: string, items: FeedItem[], opts: { start: number; stepMs: number; end?: number }): WatchSource {
  const sorted = items.slice().sort((a, b) => tOf(a) - tOf(b));
  const end = opts.end ?? (sorted.length ? tOf(sorted[sorted.length - 1]) : opts.start);
  return {
    name,
    async read(cursor, max) {
      const c = cursor ? (JSON.parse(cursor) as { i: number; clock: number }) : { i: 0, clock: opts.start };
      const clock = Math.min(c.clock + opts.stepMs, Math.max(end, opts.start));
      let j = c.i;
      while (j < sorted.length && tOf(sorted[j]) <= clock && j - c.i < max) j++;
      let backlog = 0;
      for (let k = j; k < sorted.length && tOf(sorted[k]) <= clock; k++) backlog++;
      // With a backlog the clock holds still until it is read, so feed time never runs ahead of what was read.
      const nextClock = backlog ? c.clock : clock;
      return {
        items: sorted.slice(c.i, j),
        cursor: JSON.stringify({ i: j, clock: nextClock }),
        backlog,
        now: backlog && j > c.i ? tOf(sorted[j - 1]) : clock,
        done: j >= sorted.length && clock >= end,
      };
    },
  };
}

/** Items already loaded, handed over in order. */
export function listSource(name: string, items: FeedItem[]): WatchSource {
  return {
    name,
    async read(cursor, max) {
      const i = cursor ? Number(cursor) : 0;
      const j = Math.min(items.length, i + max);
      return { items: items.slice(i, j), cursor: String(j), backlog: items.length - j, done: j >= items.length };
    },
  };
}

/**
 * Polls an endpoint that returns the feed (JSON, JSON Lines or CSV). Every item it returns is
 * handed over; the loop's seen-set drops the ones it already has. If the URL contains {since},
 * it is replaced by the newest item time read so far, so the endpoint can return only new items.
 */
export function httpSource(name: string, url: string, opts: { mapping?: FeedMapping; fetch?: typeof fetch } = {}): WatchSource {
  const get = opts.fetch ?? fetch;
  return {
    name,
    async read(cursor) {
      const since = cursor ?? "";
      const res = await get(url.replace("{since}", encodeURIComponent(since)));
      if (!res.ok) throw new Error(`${url} answered ${res.status}`);
      const body = await res.text();
      const type = res.headers.get("content-type") ?? "";
      const nameHint = /csv/.test(type) ? "feed.csv" : /ndjson|jsonl/.test(type) ? "feed.jsonl" : "feed.json";
      const { items } = adaptFeed(body, nameHint, opts.mapping);
      const newest = items.reduce((m, it) => (it.t > m ? it.t : m), since);
      return { items, cursor: newest || null, backlog: 0 };
    },
  };
}
