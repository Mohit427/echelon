"use client";
import { create } from "zustand";
import type { Platform } from "@/engine/contracts";
import { BATCH_LIMITS, parseBatch } from "@/lib/batch";
import { forgetBatch, forgetUpload, listBatches, listUploads, saveBatch, type StoredBatch } from "@/lib/uploads";
import { runBatch, upsertStory, useWarRoom } from "@/lib/warRoom";
import type { BatchResult, StorySummary, UploadResult } from "@/workers/protocol";

/** What a batch did, for the banner on the case file it opens. */
export interface BatchOutcome {
  name: string;
  rows: number;
  accounts: number;
  skipped: { row: number; reason: string }[];
  noMeaning: number;
  stories: BatchResult["stories"];
}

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
  /** The last batch dropped in this tab. */
  batch: BatchOutcome | null;
  clearBatch(): void;
  /**
   * Many posts at once, from a CSV or JSON file with accounts and times: each is placed
   * in a story, and every story touched is checked again, coordination included.
   */
  dropBatch(file: File): Promise<BatchOutcome | null>;
  /** Text handed over from Try to fool it, to be dropped when its case file opens. */
  handoff: { storyId: string; text: string; file?: File | null } | null;
  setHandoff(h: { storyId: string; text: string; file?: File | null } | null): void;
}

export const useCaseDrop = create<CaseDropState>((set, get) => ({
  pending: {},
  last: null,
  handoff: null,
  setHandoff: (handoff) => set({ handoff }),
  batch: null,
  clearBatch: () => set({ batch: null }),
  async dropBatch(file) {
    const wr = useWarRoom.getState();
    if (!wr.analysis || wr.uploadBusy) return null;
    const fail = (msg: string) => (useWarRoom.setState({ uploadBusy: false, uploadError: msg }), null);
    if (file.size > BATCH_LIMITS.bytes) return fail(`the file is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is 2 MB`);
    useWarRoom.setState({ uploadBusy: true, uploadLines: [`Reading ${file.name}`], modelProgress: null, uploadError: null });
    let parsed;
    try {
      parsed = parseBatch(await file.text(), file.name);
    } catch (e) {
      return fail(`${file.name} could not be read: ${(e as Error).message}`);
    }
    if (!parsed.rows.length) return fail(`no usable posts in ${file.name}${parsed.skipped.length ? ` (row ${parsed.skipped[0].row}: ${parsed.skipped[0].reason})` : ""}`);
    const stored: StoredBatch = { id: `B-${Date.now().toString(36)}`, name: file.name, createdAt: new Date().toISOString(), rows: parsed.rows, embeddings: [] };
    const lines = () => useWarRoom.getState().uploadLines;
    try {
      const r = await runBatch(stored, (s) => {
        if (s.stage === "agent") return;
        if (s.stage === "model") return useWarRoom.setState({ modelProgress: s.progress, uploadLines: [...lines().filter((l) => !l.startsWith("Downloading") && !l.startsWith("Loading the meaning")), s.line] });
        // Counting lines replace each other instead of piling up.
        const kind = (l: string) => l.replace(/\d+/g, "#");
        const last = lines()[lines().length - 1];
        useWarRoom.setState({ uploadLines: last && kind(last) === kind(s.line) ? [...lines().slice(0, -1), s.line] : [...lines(), s.line] });
      });
      await saveBatch({ ...stored, embeddings: r.embeddings.map((e) => (e ? Array.from(e) : null)) });
      let analysis = useWarRoom.getState().analysis!;
      for (const s of r.stories) analysis = upsertStory(analysis, s.story);
      const accounts = new Map(useWarRoom.getState().accounts);
      for (const a of r.accounts) accounts.set(a.id, a);
      useWarRoom.setState({ analysis, accounts, uploadBusy: false });
      const outcome: BatchOutcome = { name: file.name, rows: parsed.rows.length, accounts: new Set(parsed.rows.map((x) => x.account.toLowerCase())).size, skipped: parsed.skipped, noMeaning: r.noMeaning, stories: r.stories };
      set({ batch: outcome });
      return outcome;
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  },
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
  for (const b of await listBatches()) await forgetBatch(b.id);
  window.location.reload();
}

