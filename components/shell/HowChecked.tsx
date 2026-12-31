"use client";
import { useEffect, useRef, useState } from "react";
import { ScanSearch, X } from "lucide-react";
import { AgentTheatre } from "@/components/verdict/AgentTheatre";
import { EvidenceBoard } from "@/components/verdict/EvidenceBoard";
import { useWarRoom } from "@/lib/warRoom";

/**
 * "How Echelon checked this": one click from any feature to the five agents and
 * the evidence they gathered for a story, the same records the War Room shows.
 */
export function HowChecked({ storyId, className }: { storyId: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const openStory = useWarRoom((s) => s.openStory);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      void openStory(storyId);
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open, storyId, openStory]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-dim ring-1 ring-line hover:text-text"}
      >
        <ScanSearch className="size-4" aria-hidden />
        How Echelon checked this
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="how-h"
        className="ml-auto mr-0 h-dvh max-h-none w-[min(560px,100vw)] max-w-none bg-ink-900 p-0 text-text ring-1 ring-line-strong backdrop:bg-void/70"
      >
        <div className="flex h-full flex-col">
          <header className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 id="how-h" className="font-display text-[18px] font-medium">
              How Echelon checked this
            </h2>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-dim hover:bg-ink-800 hover:text-text">
              <X className="size-4" aria-hidden />
            </button>
          </header>
          <div data-testid="how-body" className="min-h-0 flex-1 overflow-y-auto">
            {open && (
              <>
                <div className="border-b border-line">
                  <AgentTheatre embedded />
                </div>
                <div className="p-5">
                  <EvidenceBoard />
                </div>
              </>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
