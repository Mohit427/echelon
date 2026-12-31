"use client";
import { ViewTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export const TABS = [
  { href: "/feed", label: "Watch a feed" },
  { href: "/war-room", label: "Briefing" },
  { href: "/case", label: "Case File" },
  { href: "/attack", label: "Attack the city" },
  { href: "/city", label: "Live city" },
  // Parked, so not in the tabs, but still working: Play the Forwarder (/forwarder), and Try to fool it (/mutate),
  // which each story's case file opens.
] as const;

/** The feature tabs. The active mark slides between tabs as one element. */
export function TabBar({ className }: { className?: string }) {
  const path = usePathname();
  return (
    <nav aria-label="Echelon" className={cn("flex items-stretch sm:gap-1", className)}>
      {TABS.map((t) => {
        const active = path === t.href || path.startsWith(t.href + "/");
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn("relative flex items-center whitespace-nowrap px-1.5 text-[13px] sm:px-3 sm:text-[14px] transition-colors", active ? "text-text" : "text-dim hover:text-text")}
          >
            {t.label}
            {active && (
              <ViewTransition name="tab-mark" share="tab-mark" default="none">
                <span className="absolute inset-x-1.5 -bottom-px sm:inset-x-3 h-[2px] rounded-full bg-acid shadow-[0_0_10px_var(--acid)]" aria-hidden />
              </ViewTransition>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
