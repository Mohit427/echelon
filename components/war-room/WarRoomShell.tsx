"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { clockIST, nf } from "@/lib/format";
import { useBootWarRoom, useWarRoom } from "@/lib/warRoom";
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

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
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
        <Link href="/#how" className="ml-auto inline-flex items-center gap-1 text-[13px] text-dim hover:text-text">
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
          <div className="min-h-0">
            <StoryView />
          </div>
          <div className="min-h-0 border-t border-line bg-ink-900/40 lg:border-l lg:border-t-0">
            <StepDetail />
          </div>
        </main>
      )}
    </div>
  );
}
