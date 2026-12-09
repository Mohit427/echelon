"use client";
import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { CheckView, fileProblem } from "@/components/upload/CheckView";
import { AgentTheatre } from "@/components/verdict/AgentTheatre";
import { clockIST, nf } from "@/lib/format";
import { useBootWarRoom, useWarRoom } from "@/lib/warRoom";
import { StepDetail } from "./StepDetail";
import { StoryList } from "./StoryList";
import { StoryView } from "./StoryView";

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
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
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
      <header className="flex h-12 shrink-0 items-center gap-5 border-b border-line px-5">
        <h1 className="text-[14px] font-medium text-text">Briefing</h1>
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
      </header>

      {phase !== "ready" ? null : (
        <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)_380px]">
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
