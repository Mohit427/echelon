"use client";
/**
 * The city's morning, outside any component, so the feed and the agents keep going while you read a
 * post or sit on another tab. The agents run on each version as soon as its posts arrive; the written
 * steps are a slower replay of runs that really happened, with the ones worth reading first.
 */
import { create } from "zustand";
import type { CityCheck, CityStory, CityVersionRef } from "@/engine/city/run";
import { getEngine } from "@/lib/engineClient";
import type { CityFeed } from "@/workers/protocol";

/** Simulated minutes per real second. */
export const CITY_SPEEDS = [1, 3, 10] as const;
const TICK = 250;

interface Job {
  version: CityVersionRef;
  at: number;
}

export interface ActiveRun {
  job: Job;
  check: CityCheck;
  /** How many of the run's events are written out so far. */
  shown: number;
}

interface CityState {
  feed: CityFeed | null;
  stories: Map<string, CityStory>;
  clock: number;
  playing: boolean;
  speed: number;
  waiting: number;
  active: ActiveRun | null;
  /** Latest finished check of each version. */
  checks: Record<string, CityCheck & { at: number }>;
  /** Version ids, newest finished first. */
  finished: string[];
  error: string | null;
  start(): Promise<void>;
  toggle(): void;
  setSpeed(s: number): void;
  restart(): void;
}

let jobs: Job[] = [];
let next = 0;
let queue: Job[] = [];
let pumping = false;
let pending: { job: Job; check: CityCheck }[] = [];
let writing = false;
let timer: ReturnType<typeof setInterval> | null = null;
let generation = 0;
let loading = false;

/** Fakes first, then the misleading, then the newest. */
const urgency = ({ job, check }: { job: Job; check: CityCheck }) => (check.call === "fake" ? 2 : check.call === "misleading" ? 1 : 0) * 1e13 + job.at;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function plan(feed: CityFeed): Job[] {
  return feed.index.stories
    .flatMap((s) => s.versions.flatMap((v) => [{ version: v, at: v.due }, ...(v.again ? [{ version: v, at: v.again }] : [])]))
    .sort((a, b) => a.at - b.at);
}

export const useCity = create<CityState>((set, get) => {
  /** Checks run as soon as their posts have arrived; nothing on screen holds them back. */
  async function pump() {
    if (pumping) return;
    pumping = true;
    const gen = generation;
    try {
      while (queue.length && gen === generation) {
        const job = queue.shift()!;
        const check = await getEngine().cityCheck(job.version.id, job.at);
        if (gen !== generation) break;
        set({ waiting: queue.length });
        if (!check) continue;
        set({
          checks: { ...get().checks, [job.version.id]: { ...check, at: job.at } },
          finished: [job.version.id, ...get().finished.filter((id) => id !== job.version.id)],
        });
        // The write-out is slower than the work, so it keeps only the most worth reading.
        pending = [...pending, { job, check }].sort((a, b) => urgency(b) - urgency(a)).slice(0, 4);
        void writeOut();
      }
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      pumping = false;
      if (queue.length) void pump();
    }
  }

  async function writeOut() {
    if (writing) return;
    writing = true;
    const gen = generation;
    while (pending.length && gen === generation) {
      const { job, check } = pending.shift()!;
      const pace = calm() ? 0 : Math.max(20, Math.min(160, 3200 / check.events.length));
      for (let shown = 1; pace && shown < check.events.length && gen === generation; shown += 1) {
        set({ active: { job, check, shown } });
        await sleep(pace);
      }
      if (gen !== generation) break;
      set({ active: { job, check, shown: check.events.length } });
      await sleep(3500);
    }
    writing = false;
    if (pending.length) void writeOut();
  }

  function tick() {
    const { feed, clock, speed, playing } = get();
    if (!feed || !playing) return;
    const now = Math.min(feed.simEnd, clock + speed * 60_000 * (TICK / 1000));
    while (next < jobs.length && jobs[next].at <= now) queue.push(jobs[next++]);
    set({ clock: now, waiting: queue.length, ...(now >= feed.simEnd ? { playing: false } : {}) });
    if (queue.length) void pump();
  }

  return {
    feed: null,
    stories: new Map(),
    clock: 0,
    playing: false,
    speed: CITY_SPEEDS[1],
    waiting: 0,
    active: null,
    checks: {},
    finished: [],
    error: null,

    async start() {
      if (get().feed || loading) return;
      loading = true;
      try {
        const feed = await getEngine().cityFeed();
        if (!feed) return;
        jobs = plan(feed);
        next = 0;
        set({ feed, stories: new Map(feed.index.stories.map((s) => [s.id, s])), clock: feed.simStart + 15 * 60_000, playing: true });
        timer ??= setInterval(tick, TICK);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      } finally {
        loading = false;
      }
    },
    toggle() {
      const { playing, feed, clock } = get();
      if (!feed) return;
      if (!playing && clock >= feed.simEnd) return get().restart();
      set({ playing: !playing });
    },
    setSpeed: (speed) => set({ speed }),
    restart() {
      const { feed } = get();
      if (!feed) return;
      generation++;
      queue = [];
      pending = [];
      next = 0;
      set({ clock: feed.simStart, playing: true, active: null, checks: {}, finished: [], waiting: 0 });
    },
  };
});
