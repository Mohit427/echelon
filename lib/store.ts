"use client";
import { create } from "zustand";
import type { Account, Narrative } from "@/engine/contracts";
import type { NarrativeSummary } from "@/engine/runtime/engine";
import type { Alert, FeedItem, LoadProgress } from "@/workers/protocol";

/** Simulated minutes per real second at 1x. The 6-hour seed plays in 6 minutes at 1x. */
export const SIM_MINUTES_PER_SECOND = 1;
export const SPEEDS = [1, 5, 20] as const;
export type Speed = (typeof SPEEDS)[number];

export interface JoinPulse {
  id: string;
  narrativeId: string;
  platform: FeedItem["post"]["platform"];
  at: number; // performance.now()
}

interface WarRoomState {
  phase: "idle" | "loading" | "ready" | "error";
  error: string | null;
  boot: LoadProgress[];
  simStart: number;
  simEnd: number;
  now: number;
  totalPosts: number;
  ingested: number;
  done: boolean;
  playing: boolean;
  speed: Speed;
  accounts: Map<string, Account>;
  placeholderSrcs: Set<string>;
  feed: FeedItem[];
  alerts: Alert[];
  narratives: NarrativeSummary[];
  candidates: number;
  pulses: JoinPulse[];
  selectedId: string | null;
  selected: Narrative | null;

  setPlaying(p: boolean): void;
  setSpeed(s: Speed): void;
  select(id: string | null): void;
}

export const useWarRoom = create<WarRoomState>((set) => ({
  phase: "idle",
  error: null,
  boot: [],
  simStart: 0,
  simEnd: 0,
  now: 0,
  totalPosts: 0,
  ingested: 0,
  done: false,
  playing: true,
  speed: 5,
  accounts: new Map(),
  placeholderSrcs: new Set(),
  feed: [],
  alerts: [],
  narratives: [],
  candidates: 0,
  pulses: [],
  selectedId: null,
  selected: null,

  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed, playing: true }),
  select: (selectedId) => set({ selectedId, selected: selectedId ? undefined : null } as Partial<WarRoomState>),
}));

export const FEED_LIMIT = 36;
export const ALERT_LIMIT = 24;
