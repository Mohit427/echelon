"use client";
/**
 * The city's show, outside any component, so it keeps its place when you switch tabs. One round at a
 * time: the next app waits until the verdict has been shown. The agents really run, on the post that
 * is going round and with only what had been posted by then; the beats just set a readable pace.
 */
import { create } from "zustand";
import type { CityCheck } from "@/engine/city/run";
import type { Post } from "@/engine/contracts";
import { getEngine } from "@/lib/engineClient";
import type { CityFeed } from "@/workers/protocol";
import { BEAT, BEATS, ROUNDS } from "./script";

/** A version is judged once this many posts carry it, or all it ever gets. */
const ENOUGH = 8;

export interface RoundResult {
  check: CityCheck;
  at: number;
  /** The post that goes round, and the first post of its story. */
  post: Post;
  original: Post;
  /** Other posts carrying the same version when it was checked. */
  shares: Post[];
}

interface CityState {
  feed: CityFeed | null;
  round: number;
  beat: number;
  playing: boolean;
  /** By round number. */
  results: Record<number, RoundResult>;
  error: string | null;
  start(): Promise<void>;
  toggle(): void;
  /** Jump to the verdict, or from the verdict to the next app. */
  next(): void;
  restart(): void;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let loading = false;

export const useCity = create<CityState>((set, get) => {
  async function run(round: number) {
    const { feed, results } = get();
    const r = ROUNDS[round];
    if (!feed || !r || results[round]) return;
    try {
      const carriers = feed.posts.filter((p) => feed.index.versionOf[p.id] === r.versionId).slice(0, ENOUGH);
      const post = carriers.find((p) => p.id === r.versionId);
      const story = feed.index.stories.find((s) => s.versions.some((v) => v.id === r.versionId));
      const original = feed.posts.find((p) => p.id === story?.postIds[0]);
      if (!post || !original) throw new Error(`the script names a post that is not in the feed (${r.versionId})`);
      const at = Date.parse(carriers[carriers.length - 1].createdAt);
      const check = await getEngine().cityCheck(r.versionId, at);
      if (!check) throw new Error(`the agents could not check ${r.versionId}`);
      set({ results: { ...get().results, [round]: { check, at, post, original, shares: carriers.filter((p) => p.id !== post.id) } } });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e), playing: false });
    }
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (get().playing) timer = setTimeout(step, BEATS[get().beat]);
  }

  function step() {
    const { round, beat, results } = get();
    if (beat < BEATS.length - 1) {
      // The checks cannot be written out before they have run.
      if (beat + 1 >= BEAT.checks && !results[round]) return void (timer = setTimeout(step, 300));
      set({ beat: beat + 1 });
    } else if (round < ROUNDS.length - 1) {
      set({ round: round + 1, beat: 0 });
      void run(round + 1);
    } else set({ playing: false });
    schedule();
  }

  return {
    feed: null,
    round: 0,
    beat: 0,
    playing: false,
    results: {},
    error: null,

    async start() {
      if (get().feed || loading) return;
      loading = true;
      try {
        const feed = await getEngine().cityFeed();
        if (!feed) return;
        set({ feed, playing: true });
        void run(0);
        schedule();
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      } finally {
        loading = false;
      }
    },
    toggle() {
      const { playing, round, beat } = get();
      if (!playing && round === ROUNDS.length - 1 && beat === BEATS.length - 1) return get().restart();
      set({ playing: !playing });
      schedule();
    },
    next() {
      const { round, beat, results } = get();
      if (beat < BEAT.verdict) {
        if (!results[round]) return;
        set({ beat: BEAT.verdict });
      } else if (round < ROUNDS.length - 1) {
        set({ round: round + 1, beat: 0 });
        void run(round + 1);
      }
      schedule();
    },
    restart() {
      set({ round: 0, beat: 0, playing: true, results: {} });
      void run(0);
      schedule();
    },
  };
});
