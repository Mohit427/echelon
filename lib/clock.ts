"use client";
import { create } from "zustand";

/**
 * The simulated morning's playback clock. The engine has already read the whole
 * morning (06:00 to 12:00); this replays what it saw, moment by moment, so the
 * status line and the briefing can show the monitor as it was at any time.
 * `t === null` means "now": the end of the morning, everything seen.
 */
interface ClockState {
  t: number | null;
  playing: boolean;
  /** Simulated minutes per real second. */
  speed: number;
  play: (from: number) => void;
  pause: () => void;
  live: () => void;
  setSpeed: (s: number) => void;
  seek: (t: number) => void;
}

export const SPEEDS = [2, 6, 20] as const;

export const useClock = create<ClockState>((set) => ({
  t: null,
  playing: false,
  speed: 6,
  play: (from) => set((s) => ({ playing: true, t: s.t ?? from })),
  pause: () => set({ playing: false }),
  live: () => set({ playing: false, t: null }),
  setSpeed: (speed) => set({ speed }),
  seek: (t) => set({ t }),
}));

/** Advances the clock while it plays; call once, from the app shell. */
export function tickClock(dtMs: number, simEnd: number) {
  const s = useClock.getState();
  if (!s.playing || s.t === null) return;
  const next = s.t + (dtMs / 1000) * s.speed * 60_000;
  if (next >= simEnd) useClock.setState({ t: null, playing: false });
  else useClock.setState({ t: next });
}
