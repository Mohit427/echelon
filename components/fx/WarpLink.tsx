"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "@/lib/useReducedMotion";

/**
 * A link into the War Room that hands over with a scan wipe: the page is
 * swept away by a line of light, then the War Room's own boot screen takes over.
 * Modified clicks (new tab) and reduced motion behave like a plain link.
 */
export function WarpLink({ href, className, children, label = "OPEN" }: { href: string; className?: string; children: React.ReactNode; label?: string }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [going, setGoing] = useState(false);
  return (
    <>
      <Link
        href={href}
        data-cursor-label={label}
        className={`cursor-target ${className ?? ""}`}
        onMouseEnter={() => router.prefetch(href)}
        onClick={(e) => {
          if (reduced || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          setGoing(true);
          window.setTimeout(() => router.push(href), 620);
        }}
      >
        {children}
      </Link>
      {going &&
        createPortal(
          <div className="warp fixed inset-0 z-[200] bg-void" role="status" aria-live="assertive">
            <span className="warp-line absolute inset-x-0 h-[2px] bg-acid" aria-hidden />
            <p className="absolute inset-0 grid place-items-center font-mono text-[13px] tracking-[0.3em] text-acid">OPENING THE WAR ROOM</p>
          </div>,
          document.body,
        )}
    </>
  );
}
