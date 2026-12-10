"use client";
import type { AnalyzeTextResult } from "@/app/api/analyze-text/route";
import { useEffect } from "react";
import { create } from "zustand";
import type { Account, Platform } from "@/engine/contracts";
import { getEngine, proxy } from "@/lib/engineClient";
import { listBatches, listUploads, saveUpload, type StoredBatch, type StoredUpload } from "@/lib/uploads";
import type { Analysis, BatchResult, LoadProgress, StoryDetail, StorySummary, UploadResult, UploadStage, VerificationRecord } from "@/workers/protocol";

export type StoryTab = "verdict" | "journey";

/** Readable pace for replaying a recorded agent run, per event type (ms). */
const PACE = { plan: 200, start: 260, log: 340, done: 320, meter: 120, step: 240, verdict: 500 } as const;

interface UploadDraft {
  text: string;
  platform: Platform;
  file: File | null;
}

interface WarRoomState {
  phase: "idle" | "loading" | "ready" | "error";
  error: string | null;
  progress: LoadProgress;
  /** Every distinct step the engine reported while booting, for the boot log. */
  bootLog: { line: string; at: number }[];
  analysis: Analysis | null;
  accounts: Map<string, Account>;
  placeholderSrcs: Set<string>;
  storyId: string | null;
  story: StoryDetail | null;
  stepId: string | null;
  /** Replay playhead in simulated time; null shows the whole story. */
  playhead: number | null;
  tab: StoryTab;
  /** The current story's agent run. */
  record: VerificationRecord | null;
  /** How many of the run's events are on screen; events.length when not replaying. */
  shown: number;
  replaying: boolean;
  /** The centre column shows the upload view instead of a story. */
  checking: boolean;
  draft: UploadDraft;
  uploadBusy: boolean;
  uploadLines: string[];
  modelProgress: number | null;
  uploadError: string | null;
  /** Your latest upload in each story, shown on the story it landed in. */
  uploadsByStory: Record<string, UploadResult>;
  /** What /api/analyze-text read in each text upload, by upload id. */
  readings: Record<string, AnalyzeTextResult>;
  restoredUploads: number;

  openStory(id: string, opts?: { tab?: StoryTab; replay?: boolean; record?: VerificationRecord }): Promise<void>;
  /** Back from a check of your version to the whole story's verdict. */
  showStoryVerdict(): Promise<void>;
  showUploadVerdict(r: UploadResult): void;
  selectStep(id: string): void;
  setPlayhead(t: number | null): void;
  setTab(t: StoryTab): void;
  replay(): void;
  skipReplay(): void;
  startChecking(file?: File | null): void;
  stopChecking(): void;
  setDraft(d: Partial<UploadDraft>): void;
  submitUpload(): Promise<void>;
}

let replayTimer: ReturnType<typeof setTimeout> | null = null;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function upsertStory(analysis: Analysis, s: StorySummary): Analysis {
  const has = analysis.stories.some((x) => x.id === s.id);
  return { ...analysis, stories: has ? analysis.stories.map((x) => (x.id === s.id ? s : x)) : [...analysis.stories, s] };
}

export const useWarRoom = create<WarRoomState>((set, get) => ({
  phase: "idle",
  error: null,
  progress: { progress: 0, line: "Starting the engine" },
  bootLog: [{ line: "Starting the engine", at: 0 }],
  analysis: null,
  accounts: new Map(),
  placeholderSrcs: new Set(),
  storyId: null,
  story: null,
  stepId: null,
  playhead: null,
  tab: "verdict",
  record: null,
  shown: 0,
  replaying: false,
  checking: false,
  draft: { text: "", platform: "relay", file: null },
  uploadBusy: false,
  uploadLines: [],
  modelProgress: null,
  uploadError: null,
  uploadsByStory: {},
  readings: {},
  restoredUploads: 0,

  async openStory(id, opts = {}) {
    const same = get().storyId === id && get().story;
    set({ checking: false, ...(opts.tab ? { tab: opts.tab } : {}) });
    if (same && !opts.replay) return;
    get().skipReplay();
    set({ storyId: id, playhead: null });
    const engine = getEngine();
    const [story, stored] = await Promise.all([engine.story(id), opts.record ? null : engine.verification(id)]);
    const record = opts.record ?? stored;
    if (get().storyId !== id) return;
    // Patient zero's step is the natural first thing to read.
    set({ story, record, stepId: story?.journey.steps[0]?.id ?? null, shown: record?.events.length ?? 0 });
    if (opts.replay) get().replay();
  },
  async showStoryVerdict() {
    const id = get().storyId;
    if (!id) return;
    get().skipReplay();
    const record = await getEngine().verification(id);
    set({ record, shown: record?.events.length ?? 0 });
  },
  showUploadVerdict(r) {
    get().skipReplay();
    set({ record: r.verification, shown: r.verification.events.length, tab: "verdict" });
  },
  selectStep: (stepId) => set({ stepId }),
  setPlayhead: (playhead) => set({ playhead }),
  setTab: (tab) => set({ tab }),

  replay() {
    const rec = get().record;
    if (!rec) return;
    if (replayTimer) clearTimeout(replayTimer);
    if (reducedMotion()) return set({ shown: rec.events.length, replaying: false });
    set({ shown: 0, replaying: true });
    const tick = () => {
      const { shown, record } = get();
      if (!record || record !== rec || shown >= rec.events.length) return set({ replaying: false });
      set({ shown: shown + 1 });
      replayTimer = setTimeout(tick, PACE[rec.events[shown].type]);
    };
    tick();
  },
  skipReplay() {
    if (replayTimer) clearTimeout(replayTimer);
    replayTimer = null;
    set({ shown: get().record?.events.length ?? 0, replaying: false });
  },

  startChecking(file) {
    get().skipReplay();
    set({ checking: true, uploadError: null, ...(get().uploadBusy ? {} : { uploadLines: [], modelProgress: null }), ...(file ? { draft: { ...get().draft, file } } : {}) });
  },
  stopChecking: () => set({ checking: false }),
  setDraft: (d) => set({ draft: { ...get().draft, ...d }, uploadError: null }),

  async submitUpload() {
    const { draft, analysis } = get();
    if (!analysis || get().uploadBusy) return;
    const id = `U-${Date.now().toString(36)}`;
    const isVideo = !!draft.file?.type.startsWith("video/");
    const stored: StoredUpload = {
      id,
      text: draft.text,
      platform: draft.platform,
      createdAt: new Date().toISOString(),
      image: draft.file && !isVideo ? { blob: draft.file, name: draft.file.name, type: draft.file.type, size: draft.file.size } : undefined,
      embedding: null,
    };
    set({ uploadBusy: true, uploadLines: [], modelProgress: null, uploadError: null });
    const line = (l: string) => set({ uploadLines: [...get().uploadLines, l] });
    try {
      if (isVideo && draft.file) stored.video = await prepareVideo(draft.file, line, (l) => set({ uploadLines: [...get().uploadLines.filter((x) => !x.startsWith("Reading keyframes")), l] }));
      const r = await runUpload(stored, (s) => {
        if (s.stage === "agent") return;
        if (s.stage === "model") return set({ modelProgress: s.progress, uploadLines: [...get().uploadLines.filter((l) => !l.startsWith("Downloading") && !l.startsWith("Loading the meaning")), s.line] });
        set({ uploadLines: [...get().uploadLines, s.line] });
      });
      await saveUpload({ ...stored, embedding: r.embedding ? Array.from(r.embedding) : null });
      if (stored.text.trim()) void readText(stored.id, stored.text);
      set({
        analysis: upsertStory(get().analysis!, r.story),
        uploadsByStory: { ...get().uploadsByStory, [r.storyId]: r },
        uploadBusy: false,
        draft: { text: "", platform: draft.platform, file: null },
      });
      // Opening the story is the result: the theatre replays what the agents just did.
      set({ storyId: null });
      await get().openStory(r.storyId, { tab: "verdict", replay: r.outcome !== "inherited", record: r.verification });
    } catch (e) {
      set({ uploadBusy: false, uploadError: e instanceof Error ? e.message : String(e) });
    }
  },
}));

/** Keyframes and speech from a video, made here in the browser. Only the audio goes to our transcribe route. */
async function prepareVideo(file: File, line: (l: string) => void, progress: (l: string) => void): Promise<NonNullable<StoredUpload["video"]>> {
  const { readVideo, videoDuration, VIDEO_LIMITS } = await import("@/lib/forensics/video");
  const seconds = await videoDuration(file);
  if (seconds > VIDEO_LIMITS.seconds) throw new Error(`the video is ${Math.round(seconds)} seconds long; the limit is 60`);
  line(`Reading a ${Math.round(seconds)}-second video`);
  const v = await readVideo(file, (d, n) => progress(`Reading keyframes: ${d} of ${n}`));
  let transcript: string | null = null;
  let transcriptNote: string | null = v.audio ? null : "The video has no sound track this browser could read, so there was no speech to transcribe.";
  if (v.audio) {
    line("Sending the sound track to be transcribed");
    try {
      const form = new FormData();
      form.append("audio", v.audio, "clip.wav");
      const res = await fetch("/api/transcribe", { method: "POST", body: form, signal: AbortSignal.timeout(15_000) });
      const r = (await res.json()) as { text?: string | null; note?: string | null; error?: string };
      transcript = r.text ?? null;
      transcriptNote = r.note ?? r.error ?? null;
    } catch (e) {
      transcriptNote = `Transcription could not be reached (${(e as Error).message}).`;
    }
    line(transcript ? "Transcribed the speech" : "Speech not transcribed");
  }
  return { name: file.name, size: file.size, type: file.type, duration: v.duration, frames: v.frames, transcript, transcriptNote };
}

/** Claims and a translation for your text, from /api/analyze-text: context for you, never input to the verdict. */
async function readText(uploadId: string, text: string) {
  try {
    const res = await fetch("/api/analyze-text", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return;
    const r = (await res.json()) as AnalyzeTextResult;
    useWarRoom.setState({ readings: { ...useWarRoom.getState().readings, [uploadId]: r } });
  } catch {
    /* Reading is optional context; the check stands without it. */
  }
}

/** Runs a saved batch through the engine: every post placed, every story it touched checked again. */
export function runBatch(b: StoredBatch, onStage: (s: UploadStage) => void): Promise<BatchResult> {
  return getEngine().uploadBatch({ id: b.id, rows: b.rows, embeddings: b.embeddings }, proxy(onStage));
}

function runUpload(u: StoredUpload, onStage: (s: UploadStage) => void): Promise<UploadResult> {
  const src = u.image ? URL.createObjectURL(u.image.blob) : u.video ? URL.createObjectURL(u.video.frames[0]) : "";
  return getEngine().upload(
    {
      id: u.id,
      text: u.text,
      platform: u.platform,
      createdAt: u.createdAt,
      image: u.image ? { ...u.image, src } : undefined,
      video: u.video ? { frames: u.video.frames, name: u.video.name, size: u.video.size, duration: u.video.duration, src, transcript: u.video.transcript, transcriptNote: u.video.transcriptNote } : undefined,
      embedding: u.embedding ? Float32Array.from(u.embedding) : null,
    },
    proxy(onStage),
  );
}

/** Progress from the engine. A new kind of step opens a log line; counting within a step updates it. */
const bootStart = typeof performance !== "undefined" ? performance.now() : 0;
function reportBoot(progress: LoadProgress) {
  const log = useWarRoom.getState().bootLog;
  const kind = (l: string) => l.replace(/[\d,.]+/g, "#");
  const last = log[log.length - 1];
  const entry = { line: progress.line, at: Math.round(performance.now() - bootStart) };
  const bootLog = last && kind(last.line) === kind(progress.line) ? [...log.slice(0, -1), { ...entry, at: last.at }] : [...log, entry];
  useWarRoom.setState({ progress, bootLog });
}

/** Boots the engine once per tab, restores your earlier uploads, and opens the requested (or top) story. */
export function useBootWarRoom() {
  useEffect(() => {
    const initialStory = new URLSearchParams(window.location.search).get("story");
    const s = useWarRoom.getState();
    if (s.phase !== "idle") return;
    useWarRoom.setState({ phase: "loading" });
    getEngine()
      .analyse(proxy((progress: LoadProgress) => reportBoot(progress)))
      .then(async (analysis) => {
        // Earlier uploads go back through the same pipeline, quietly, before the room opens.
        const saved = await listUploads();
        const uploadsByStory: Record<string, UploadResult> = {};
        for (const u of saved) {
          reportBoot({ progress: 1, line: `Restoring your uploads: ${saved.indexOf(u) + 1} of ${saved.length}` });
          try {
            const r = await runUpload(u, () => {});
            analysis = upsertStory(analysis, r.story);
            uploadsByStory[r.storyId] = r;
          } catch {
            /* A broken saved upload is skipped, not fatal. */
          }
        }
        // Then saved batches, in the order they were made.
        const batches = await listBatches();
        const batchAccounts: Account[] = [];
        for (const b of batches) {
          reportBoot({ progress: 1, line: `Restoring your batches: ${batches.indexOf(b) + 1} of ${batches.length}` });
          try {
            const r = await runBatch(b, () => {});
            for (const s of r.stories) analysis = upsertStory(analysis, s.story);
            batchAccounts.push(...r.accounts);
          } catch {
            /* A broken saved batch is skipped, not fatal. */
          }
        }
        useWarRoom.setState({
          analysis,
          phase: "ready",
          restoredUploads: saved.length + batches.length,
          uploadsByStory,
          accounts: new Map([...analysis.accounts, ...batchAccounts].map((a) => [a.id, a])),
          placeholderSrcs: new Set(analysis.placeholderSrcs),
        });
        const wanted = initialStory && analysis.stories.find((x) => x.id === initialStory);
        const first = wanted || analysis.stories.find((x) => !x.fromUpload);
        if (first) await useWarRoom.getState().openStory(first.id);
      })
      .catch((e: unknown) => useWarRoom.setState({ phase: "error", error: e instanceof Error ? e.message : String(e) }));
  }, []);
}
