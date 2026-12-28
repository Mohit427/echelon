"use client";
import { ViewTransition, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { Boot } from "@/components/war-room/Boot";
import { tickClock } from "@/lib/clock";
import { getEngine } from "@/lib/engineClient";
import { useBootWarRoom, useWarRoom } from "@/lib/warRoom";
import { StatusLine } from "./StatusLine";
import { TabBar } from "./TabBar";

/**
 * The frame around the four feature tabs. The engine boots once here and keeps
 * running in its worker whichever tab is open; the status line shows the
 * monitor's live state on every page.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  useBootWarRoom();
  const phase = useWarRoom((s) => s.phase);
  const simEnd = useWarRoom((s) => s.analysis?.simEnd ?? 0);
  const path = usePathname();

  // Warm the replayed verdicts the briefing and the Forwarder read, once, while the judge looks around.
  useEffect(() => {
    if (phase !== "ready" || !simEnd) return;
    const id = window.setTimeout(() => void getEngine().briefing(simEnd), 300);
    return () => window.clearTimeout(id);
  }, [phase, simEnd]);

  useEffect(() => {
    if (!simEnd) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      tickClock(now - last, simEnd);
      last = now;
    }, 250);
    return () => window.clearInterval(id);
  }, [simEnd]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="shrink-0 border-b border-line">
        <div className="flex h-14 items-stretch gap-6 px-5">
          <Link href="/" className="flex items-center font-display text-[18px] font-semibold tracking-[0.04em] text-text">
            ECHELON
          </Link>
          <TabBar />
          <Link href="/#agents" className="ml-auto flex items-center gap-1 text-[13px] text-dim hover:text-text">
            How Echelon works
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        {/* The city runs on its own clock, so the monitor's status line would show a second, different time. */}
        {path !== "/city" && (
          <div className="flex h-8 items-center border-t border-line/60 bg-ink-900/50 px-5">
            <StatusLine />
          </div>
        )}
      </header>
      {phase !== "ready" ? (
        <Boot />
      ) : (
        <ViewTransition key={path.split("/")[1]} enter="tab-in" exit="tab-out" default="none">
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </ViewTransition>
      )}
    </div>
  );
}
