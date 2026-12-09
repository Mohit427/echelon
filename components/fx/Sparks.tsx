"use client";
import ClickSpark from "@/components/reactbits/ClickSpark";
import { useReducedMotion } from "@/lib/useReducedMotion";

/** Acid sparks where you click. Only ever answers a click; off for reduced motion. */
export function Sparks({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <ClickSpark sparkColor={["#b4ff39", "#eef4ec"]} sparkCount={8} sparkRadius={20} sparkSize={9} duration={420} disabled={reduced} className="flex min-h-0 flex-1 flex-col">
      {children}
    </ClickSpark>
  );
}
