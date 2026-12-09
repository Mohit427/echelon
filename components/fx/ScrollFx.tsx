"use client";
import { useEffect, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * The landing page's scroll layer, wired to data attributes so the page itself
 * stays a server component:
 *   [data-reveal]   heading words light up one by one as it crosses the screen
 *   [data-rise]     cards rise into place in a stagger as they arrive
 *   [data-parallax] drifts against the scroll by the given factor
 *   [data-hud]      names the section shown in the corner readout
 * Plus a progress rail along the top. Nothing here runs for reduced motion.
 */
export function ScrollFx({ enabled }: { enabled: boolean }) {
  const [hud, setHud] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.to("[data-progress]", {
        scaleX: 1,
        ease: "none",
        scrollTrigger: { trigger: document.documentElement, start: "top top", end: "bottom bottom", scrub: 0.3 },
      });

      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
        gsap.fromTo(
          el.querySelectorAll(".rw"),
          { opacity: 0.1, yPercent: 30 },
          { opacity: 1, yPercent: 0, stagger: 0.12, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 88%", end: "top 45%", scrub: 0.6 } },
        );
      });

      const rise = gsap.utils.toArray<HTMLElement>("[data-rise]");
      gsap.set(rise, { opacity: 0, y: 64, rotateX: -10, transformPerspective: 900, transformOrigin: "50% 100%" });
      ScrollTrigger.batch(rise, {
        start: "top 90%",
        once: true,
        onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, rotateX: 0, duration: 1, ease: "expo.out", stagger: 0.09, clearProps: "transform" }),
      });

      gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((el) => {
        const f = Number(el.dataset.parallax) || 0.1;
        gsap.fromTo(el, { yPercent: -f * 100 }, { yPercent: f * 100, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
      });

      gsap.utils.toArray<HTMLElement>("[data-hud]").forEach((el) => {
        ScrollTrigger.create({
          trigger: el,
          start: "top 50%",
          end: "bottom 50%",
          onToggle: (self) => self.isActive && setHud(el.dataset.hud ?? null),
        });
      });
      ScrollTrigger.refresh();
    });
    return () => mm.revert();
  }, [enabled]);

  if (!enabled) return null;
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-16 z-50 h-px bg-line/60" aria-hidden>
        <div data-progress className="h-full origin-left scale-x-0 bg-acid shadow-[0_0_12px_var(--acid)]" />
      </div>
      <p
        className="pointer-events-none fixed bottom-5 left-6 z-40 hidden font-mono text-[11px] tracking-[0.18em] text-faint transition-opacity duration-300 lg:block"
        style={{ opacity: hud ? 1 : 0 }}
        aria-hidden
      >
        <span className="text-acid">■</span> {hud}
      </p>
    </>
  );
}

/**
 * Watches the frame rate for the first seconds and while scrolling; if this
 * machine cannot hold about 20 fps, it switches the page to lite mode
 * (html.fx-lite), which removes the WebGL backdrops so scrolling stays smooth.
 */
export function useFxGovernor(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    if (sessionStorage.getItem("echelon-fx-lite") === "1") {
      document.documentElement.classList.add("fx-lite");
      return;
    }
    let raf = 0;
    let last = performance.now();
    const slow: number[] = [];
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      if (!document.hidden && dt < 5000) {
        slow.push(dt > 50 ? 1 : 0);
        if (slow.length > 45) slow.shift();
        if (slow.length === 45 && slow.reduce((a, b) => a + b, 0) > 30) {
          document.documentElement.classList.add("fx-lite");
          sessionStorage.setItem("echelon-fx-lite", "1");
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);
}
