"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ImagePlus } from "lucide-react";
import { CheckView, fileProblem } from "@/components/upload/CheckView";
import { AgentTheatre } from "@/components/verdict/AgentTheatre";
import { clockIST, nf } from "@/lib/format";
import { useBootWarRoom, useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import { StepDetail } from "./StepDetail";
import { StoryList } from "./StoryList";
import { StoryView } from "./StoryView";

function Boot() {
  const progress = useWarRoom((s) => s.progress);
  const error = useWarRoom((s) => s.error);
  return (
    <div className="grid min-h-0 flex-1 place-items-center px-6">
      <div className="w-full max-w-sm">
        <p className="font-display text-[22px] font-medium text-text">Reading this morning&apos;s posts</p>
        <div
          className="mt-5 h-[3px] overflow-hidden rounded-full bg-ink-700"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.progress * 100)}
          aria-label="Loading the engine"
        >
          <div className="h-full bg-acid transition-[width] duration-200" style={{ width: `${progress.progress * 100}%` }} />
        </div>
        <p className="mt-3 text-[13px] text-dim" aria-live="polite">
          {error ? <span className="text-blood-text">Could not start the engine: {error}. Reload the page to try again.</span> : progress.line}
        </p>
      </div>
    </div>
  );
}

export function WarRoomShell() {
  useBootWarRoom();
  const phase = useWarRoom((s) => s.phase);
  const analysis = useWarRoom((s) => s.analysis);
  const checking = useWarRoom((s) => s.checking);
  const tab = useWarRoom((s) => s.tab);
  const startChecking = useWarRoom((s) => s.startChecking);
  const setDraft = useWarRoom((s) => s.setDraft);
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const ready = phase === "ready";

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden"
      onDragOver={(e) => {
        if (!ready || !e.dataTransfer.types.some((t) => t === "Files" || t === "text/plain")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDragging(false);
      }}
      onDrop={(e) => {
        if (!ready) return;
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files[0];
        const text = e.dataTransfer.getData("text/plain");
        if (f) {
          const p = fileProblem(f);
          setDropError(p);
          if (!p) startChecking(f);
        } else if (text) {
          startChecking();
          setDraft({ text: text.slice(0, 2000) });
        }
      }}
    >
      <header className="flex h-14 shrink-0 items-center gap-5 border-b border-line px-5">
        <Link href="/" className="font-display text-[18px] font-semibold tracking-[0.04em] text-text">
          ECHELON
        </Link>
        <span className="h-5 w-px bg-line" aria-hidden />
        <span className="text-[14px] font-medium text-text">War Room</span>
        {analysis && (
          <span className="hidden text-[13px] text-dim md:inline">
            Simulated morning, {clockIST(analysis.simStart)} to {clockIST(analysis.simEnd)} IST · {nf.format(analysis.totalPosts)} posts on three
            fictional apps
          </span>
        )}
        {phase === "ready" && (
          <button
            type="button"
            onClick={() => startChecking()}
            aria-pressed={checking}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium text-acid ring-1 ring-acid/50 hover:bg-acid/10"
          >
            <ImagePlus className="size-4" aria-hidden />
            Check evidence
          </button>
        )}
        <Link href="/#how" className={cn("inline-flex items-center gap-1 text-[13px] text-dim hover:text-text", !ready && "ml-auto")}>
          How Echelon works
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </header>

      {phase !== "ready" ? (
        <Boot />
      ) : (
        <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_380px]">
          <div className="hidden min-h-0 border-r border-line lg:block">
            <StoryList />
          </div>
          <div className="min-h-0">{checking ? <CheckView /> : <StoryView />}</div>
          <div className="min-h-0 border-t border-line bg-ink-900/40 lg:border-l lg:border-t-0">
            {tab === "journey" && !checking ? <StepDetail /> : <AgentTheatre />}
          </div>
        </main>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-50 grid place-items-center rounded-xl border-2 border-dashed border-acid bg-void/85">
          <p className="font-display text-[22px] font-medium text-text">Drop to check it</p>
        </div>
      )}
      {dropError && (
        <div role="alert" className="absolute bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-ink-800 px-4 py-3 text-[14px] text-text ring-1 ring-line-strong">
          {dropError}
          <button type="button" onClick={() => setDropError(null)} className="text-dim hover:text-text">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
