import type { Platform } from "@/engine/contracts";

const IST_OFFSET = 5.5 * 3_600_000;

/** Wall-clock time in IST, "08:14". */
export function clockIST(t: number): string {
  const d = new Date(t + IST_OFFSET);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Elapsed simulated time since start, "T+02:14". */
export function tPlus(t: number, start: number): string {
  const m = Math.max(0, Math.floor((t - start) / 60_000));
  return `T+${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Relative age in simulated minutes, "4 min", "1 h 12 min". */
export function age(t: number, now: number): string {
  const m = Math.max(0, Math.round((now - t) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const PLATFORM_NAME: Record<Platform, string> = { chirp: "Chirp", relay: "Relay", reel: "Reel" };

export const nf = new Intl.NumberFormat("en-IN");
