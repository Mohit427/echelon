import type { Platform } from "@/engine/contracts";
import { PLATFORM_NAME } from "@/lib/format";

/**
 * Original marks for the three fictional platforms. Each is a distinct geometric
 * shape so they read apart at 14px even in one colour:
 *  Chirp: a rising three-step signal inside a rounded square.
 *  Relay: two stacked, offset message panes with a forward notch.
 *  Reel: a tall frame with a cut corner and a play wedge.
 */
export function PlatformMark({ platform, size = 16, className }: { platform: Platform; size?: number; className?: string }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    role: "img" as const,
    "aria-label": PLATFORM_NAME[platform],
    className,
  };
  if (platform === "chirp")
    return (
      <svg {...common}>
        <rect x="1" y="1" width="14" height="14" rx="4" stroke="currentColor" strokeWidth="1.4" />
        <path d="M4.5 11V9.5M8 11V7M11.5 11V4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  if (platform === "relay")
    return (
      <svg {...common}>
        <path d="M2 3.5h8v5H5.5L3.5 10V8.5H2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M6 10.5v1.5h4.5l2 1.5V12H14V6.5h-2" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M4 1.5h6.5L13 4v10.5H4z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M7.25 6.25v4.5L10.75 8.5z" fill="currentColor" />
    </svg>
  );
}

export const PLATFORM_TEXT: Record<Platform, string> = {
  chirp: "text-chirp",
  relay: "text-relay",
  reel: "text-reel",
};
