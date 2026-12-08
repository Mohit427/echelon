"use client";
import { useEffect } from "react";
import { create } from "zustand";
import type { Account } from "@/engine/contracts";
import { getEngine, proxy } from "@/lib/engineClient";
import type { Analysis, LoadProgress, StoryDetail } from "@/workers/protocol";

interface WarRoomState {
  phase: "idle" | "loading" | "ready" | "error";
  error: string | null;
  progress: LoadProgress;
  analysis: Analysis | null;
  accounts: Map<string, Account>;
  placeholderSrcs: Set<string>;
  storyId: string | null;
  story: StoryDetail | null;
  stepId: string | null;
  /** Replay playhead in simulated time; null shows the whole story. */
  playhead: number | null;
  openStory(id: string): Promise<void>;
  selectStep(id: string): void;
  setPlayhead(t: number | null): void;
}

export const useWarRoom = create<WarRoomState>((set, get) => ({
  phase: "idle",
  error: null,
  progress: { progress: 0, line: "Starting the engine" },
  analysis: null,
  accounts: new Map(),
  placeholderSrcs: new Set(),
  storyId: null,
  story: null,
  stepId: null,
  playhead: null,

  async openStory(id) {
    if (get().storyId === id && get().story) return;
    set({ storyId: id, playhead: null });
    const story = await getEngine().story(id);
    if (get().storyId !== id) return;
    // Patient zero's step is the natural first thing to read.
    set({ story, stepId: story?.journey.steps[0]?.id ?? null });
  },
  selectStep: (stepId) => set({ stepId }),
  setPlayhead: (playhead) => set({ playhead }),
}));

/** Boots the engine once per tab and opens the requested (or top) story. */
export function useBootWarRoom() {
  useEffect(() => {
    const initialStory = new URLSearchParams(window.location.search).get("story");
    const s = useWarRoom.getState();
    if (s.phase !== "idle") return;
    useWarRoom.setState({ phase: "loading" });
    getEngine()
      .analyse(proxy((progress: LoadProgress) => useWarRoom.setState({ progress })))
      .then(async (analysis) => {
        useWarRoom.setState({
          analysis,
          phase: "ready",
          accounts: new Map(analysis.accounts.map((a) => [a.id, a])),
          placeholderSrcs: new Set(analysis.placeholderSrcs),
        });
        const wanted = initialStory && analysis.stories.find((x) => x.id === initialStory);
        const first = wanted || analysis.stories[0];
        if (first) await useWarRoom.getState().openStory(first.id);
      })
      .catch((e: unknown) => useWarRoom.setState({ phase: "error", error: e instanceof Error ? e.message : String(e) }));
  }, []);
}
