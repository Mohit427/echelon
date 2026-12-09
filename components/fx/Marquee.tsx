"use client";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * Two bands of text running in opposite directions. Scrolling speeds them up
 * and leans them in the direction of travel; scrolling back reverses them.
 */
export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tracks = Array.from(el.querySelectorAll<HTMLElement>(".marquee-track"));
    const skew = gsap.quickTo(tracks, "skewX", { duration: 0.4, ease: "power3" });
    let settle: gsap.core.Tween | null = null;
    const st = ScrollTrigger.create({
      trigger: el,
      start: "top bottom",
      end: "bottom top",
      onUpdate: (self) => {
        const v = self.getVelocity();
        const speed = gsap.utils.clamp(-6, 6, v / 400);
        skew(gsap.utils.clamp(-12, 12, -v / 250));
        const rate = { r: (self.direction < 0 ? -1 : 1) * (1 + Math.abs(speed)) };
        tracks.forEach((t) => t.getAnimations().forEach((a) => (a.playbackRate = rate.r)));
        settle?.kill();
        settle = gsap.to(rate, {
          r: self.direction < 0 ? -1 : 1,
          duration: 1.2,
          delay: 0.1,
          onUpdate: () => tracks.forEach((t) => t.getAnimations().forEach((a) => (a.playbackRate = rate.r))),
          onComplete: () => skew(0),
        });
      },
    });
    return () => {
      st.kill();
      settle?.kill();
    };
  }, []);

  const row = items.join("  ✕  ") + "  ✕  ";
  return (
    <div ref={root} className={`overflow-hidden py-6 ${className ?? ""}`} aria-hidden>
      {[0, 1].map((k) => (
        <div key={k} className="flex whitespace-nowrap">
          <div
            className={`marquee-track flex shrink-0 font-display text-[clamp(2.5rem,6vw,5.5rem)] font-semibold uppercase leading-[1.05] tracking-[-0.02em] ${
              k === 0 ? "text-acid" : "text-transparent [-webkit-text-stroke:1px_var(--line-strong)]"
            }`}
            style={{ ["--marquee-d" as string]: k === 0 ? "38s" : "46s", animationDirection: k === 0 ? "normal" : "reverse" }}
          >
            <span className="pr-[0.5em]">{row}</span>
            <span className="pr-[0.5em]">{row}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
