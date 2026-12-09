"use client";
import { create } from "zustand";
import type { Platform } from "@/engine/contracts";
import { forgetUpload, listUploads } from "@/lib/uploads";
import { useWarRoom } from "@/lib/warRoom";
import type { StorySummary, UploadResult } from "@/workers/protocol";

/** One item the judge dropped, after the engine placed it, waiting for its case file to play the absorb. */
export interface Absorption {
  result: UploadResult;
  /** The story as it was before the item arrived (null when the item started a new story). */
  before: StorySummary | null;
  played: boolean;
}

interface CaseDropState {
  /** Pending absorb per story id. */
  pending: Record<string, Absorption>;
  /** Where the item went, for the "belongs to another story" message. */
  last: UploadResult | null;
  /**
   * Runs the dropped item through the same upload pipeline as the War Room
   * (fingerprints, meaning, clustering, the five agents, the judge).
   */
  drop(input: { text: string; file: File | null; platform: Platform }): Promise<UploadResult | null>;
  markPlayed(storyId: string): void;
  /** Text handed over from Try to fool it, to be dropped when its case file opens. */
  handoff: { storyId: string; text: string; file?: File | null } | null;
  setHandoff(h: { storyId: string; text: string; file?: File | null } | null): void;
}

export const useCaseDrop = create<CaseDropState>((set, get) => ({
  pending: {},
  last: null,
  handoff: null,
  setHandoff: (handoff) => set({ handoff }),
  async drop({ text, file, platform }) {
    const wr = useWarRoom.getState();
    const beforeStories = new Map((wr.analysis?.stories ?? []).map((s) => [s.id, s]));
    wr.setDraft({ text, file, platform });
    await wr.submitUpload();
    const after = useWarRoom.getState();
    if (after.uploadError || !after.storyId) return null;
    const result = after.uploadsByStory[after.storyId];
    if (!result) return null;
    set({ pending: { ...get().pending, [result.storyId]: { result, before: beforeStories.get(result.storyId) ?? null, played: false } }, last: result });
    return result;
  },
  markPlayed(storyId) {
    const p = get().pending[storyId];
    if (p) set({ pending: { ...get().pending, [storyId]: { ...p, played: true } } });
  },
}));

/** Forgets every item the judge added in this browser; the engine starts clean on reload. */
export async function clearMyAdditions() {
  for (const u of await listUploads()) await forgetUpload(u.id);
  window.location.reload();
}

// Inspection handle for tests and debugging (read-only use).
if (typeof window !== "undefined") (window as unknown as { __echelon: unknown }).__echelon = { useWarRoom, useCaseDrop };
