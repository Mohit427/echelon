"use client";
import { useEffect, useRef } from "react";

/**
 * Hairlines that track the pointer across the whole page, with a live
 * coordinate readout at the crossing. They brighten over anything you can
 * act on. Pointer-only, never intercepts input, transforms only.
 */
export function Crosshair() {
  const h = useRef<HTMLDivElement>(null);
  const v = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let x = -100;
    let y = -100;
    let hot = false;
    const paint = () => {
      raf = 0;
      if (h.current) h.current.style.transform = `translate3d(0, ${y}px, 0)`;
      if (v.current) v.current.style.transform = `translate3d(${x}px, 0, 0)`;
      if (tag.current) {
        tag.current.style.transform = `translate3d(${x + 14}px, ${y + 14}px, 0)`;
        tag.current.textContent = `X ${String(Math.round(x)).padStart(4, "0")}  Y ${String(Math.round(y + window.scrollY)).padStart(5, "0")}`;
      }
      root.current?.setAttribute("data-hot", hot ? "1" : "0");
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      hot = !!(e.target as Element | null)?.closest?.(".cursor-target, a, button");
      root.current?.style.setProperty("opacity", "1");
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const onLeave = () => root.current?.style.setProperty("opacity", "0");
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={root} data-hot="0" className="crosshair pointer-events-none fixed inset-0 z-[60] opacity-0 transition-opacity duration-300" aria-hidden>
      <div ref={h} className="absolute inset-x-0 top-0 h-px bg-acid/15 will-change-transform" />
      <div ref={v} className="absolute inset-y-0 left-0 w-px bg-acid/15 will-change-transform" />
      <div ref={tag} className="absolute left-0 top-0 whitespace-pre font-mono text-[10px] tracking-[0.12em] text-acid/60 will-change-transform" />
    </div>
  );
}
