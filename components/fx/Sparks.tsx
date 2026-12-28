"use client";
import ClickSpark from "@/components/reactbits/ClickSpark";
import { useReducedMotion } from "@/lib/useReducedMotion";

/** Red sparks where you click. Only ever answers a click; off for reduced motion. */
export function Sparks({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <ClickSpark sparkColor={["#f5293d", "#f8efed"]} sparkCount={8} sparkRadius={20} sparkSize={9} duration={420} disabled={reduced} className="flex min-h-0 flex-1 flex-col">
      {children}
    </ClickSpark>
  );
}
