"use client";
import dynamic from "next/dynamic";
import { useReducedMotion } from "@/lib/useReducedMotion";

const FaultyTerminal = dynamic(() => import("@/components/reactbits/FaultyTerminal"), { ssr: false });
const LetterGlitch = dynamic(() => import("@/components/reactbits/LetterGlitch"), { ssr: false });

/** A CRT terminal field in acid green. Frozen on its first frame for reduced motion. */
export function TerminalField({ className, brightness = 0.6 }: { className?: string; brightness?: number }) {
  const reduced = useReducedMotion();
  return (
    <div className={className} aria-hidden>
      <FaultyTerminal
        tint="#b4ff39"
        scale={1.6}
        gridMul={[2, 1]}
        digitSize={1.3}
        timeScale={0.45}
        scanlineIntensity={0.45}
        glitchAmount={0.8}
        flickerAmount={0.6}
        noiseAmp={0.9}
        curvature={0.12}
        mouseReact={!reduced}
        mouseStrength={0.25}
        brightness={brightness}
        pause={reduced}
        pageLoadAnimation={!reduced}
        vignette={0.6}
        className="size-full"
      />
    </div>
  );
}

/** Falling glyphs, for the boot screen. Calm and static for reduced motion. */
export function GlyphField({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  return (
    <div className={className} aria-hidden>
      <LetterGlitch
        glitchColors={["#1d2a20", "#7fbf1f", "#b4ff39"]}
        characters="01ECHELON<>/#%"
        speed={reduced ? 0 : 0.8}
        glitchAmount={reduced ? 0 : 0.5}
        edgeFade={0.7}
        centerFade={0.55}
        interactive={!reduced}
        intro={!reduced}
        backgroundColor="#040604"
      />
    </div>
  );
}
