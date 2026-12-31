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
        {/* On a phone the tabs get a row of their own, so none is cut off. */}
        <div className="flex flex-wrap items-stretch px-4 sm:h-14 sm:flex-nowrap sm:gap-6 sm:px-5">
          <Link href="/" className="flex h-11 items-center font-display sm:h-auto text-[18px] font-semibold tracking-[0.04em] text-text">
            ECHELON
          </Link>
          <TabBar className="order-last h-10 w-full justify-between sm:order-none sm:h-auto sm:w-auto sm:justify-start" />
          <Link href="/#agents" className="ml-auto flex items-center gap-1 text-[13px] text-dim hover:text-text">
            How Echelon works
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        {/* The city and a watched feed run on their own clocks, so the monitor's status line would show a second, different time. */}
        {path !== "/city" && path !== "/feed" && (
          <div className="flex min-h-8 items-center border-t border-line/60 bg-ink-900/50 px-4 py-1 sm:px-5">
            <StatusLine />
          </div>
        )}
      </header>
      {/* The feed watcher has an engine of its own and does not wait for the demo city to load. */}
      {phase !== "ready" && path !== "/feed" ? (
        <Boot />
      ) : (
        <ViewTransition key={path.split("/")[1]} enter="tab-in" exit="tab-out" default="none">
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </ViewTransition>
      )}
    </div>
  );
}
