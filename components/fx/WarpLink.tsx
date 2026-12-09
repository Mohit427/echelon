"use client";
import { useEffect, useRef, useState } from "react";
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
  const ref = useRef<HTMLAnchorElement>(null);

  // Magnetic pull: within reach, the button leans toward the pointer.
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !window.matchMedia("(pointer: fine)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const reach = Math.max(r.width, r.height) * 1.1;
      const d = Math.hypot(dx, dy);
      const k = d < reach ? (1 - d / reach) * 0.35 : 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => (el.style.translate = k ? `${(dx * k).toFixed(1)}px ${(dy * k).toFixed(1)}px` : ""));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, [reduced]);

  return (
    <>
      <Link
        ref={ref}
        href={href}
        data-cursor-label={label}
        className={`cursor-target [transition:translate_220ms_cubic-bezier(0.2,0.8,0.2,1),filter_150ms] ${className ?? ""}`}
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
            <p className="absolute inset-0 grid place-items-center font-mono text-[13px] tracking-[0.3em] text-acid">{href.startsWith("/case") ? "OPENING THE CASE FILE" : "OPENING THE WAR ROOM"}</p>
          </div>,
          document.body,
        )}
    </>
  );
}
