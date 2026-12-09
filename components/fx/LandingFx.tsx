"use client";
import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import ClickSpark from "@/components/reactbits/ClickSpark";
import TargetCursor from "@/components/reactbits/TargetCursor";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { Crosshair } from "./Crosshair";
import { ScrollFx, useFxGovernor } from "./ScrollFx";
import { useFinePointer } from "./useMedia";

gsap.registerPlugin(ScrollTrigger);

/**
 * The landing page's physical layer: weighted scrolling (Lenis driving GSAP's
 * clock), a targeting reticle that locks onto anything marked `.cursor-target`,
 * and sparks on click. All of it stands down for reduced motion; the reticle
 * also stands down on touch screens. Hairlines and a coordinate readout track
 * the pointer; ScrollFx drives the scroll reveals; the governor drops the WebGL
 * backdrops on machines that cannot keep up.
 */
export function LandingFx({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  useFxGovernor(!reduced);

  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({ duration: 1.15, easing: (t) => 1 - Math.pow(2, -10 * t) });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    // In-page anchors go through Lenis so they glide instead of jumping.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
      if (!a) return;
      const el = document.querySelector(a.getAttribute("href")!);
      if (!el) return;
      e.preventDefault();
      lenis.scrollTo(el as HTMLElement, { offset: -64 });
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [reduced]);

  return (
    <ClickSpark sparkColor={["#b4ff39", "#eef4ec"]} sparkCount={10} sparkRadius={26} sparkSize={12} duration={520} disabled={reduced}>
      {fine && !reduced && <Crosshair />}
      <ScrollFx enabled={!reduced} />
      {fine && !reduced && <TargetCursor cursorColor="#b4ff39" spinDuration={3} hoverDuration={0.18} blendMode="normal" showLabel thickness={2} cornerSize={10} />}
      {children}
    </ClickSpark>
  );
}
