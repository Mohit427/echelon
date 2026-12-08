"use client";
import DecryptedText from "@/components/reactbits/DecryptedText";
import { useReducedMotion } from "@/lib/useReducedMotion";

const GLYPHS = "01ABCDEFX#%&/<>[]{}=+*";

/** Text that resolves out of noise once, when it scrolls into view. Plain text for reduced motion. */
export function Decrypt({ text, className, speed = 32, sequential = true }: { text: string; className?: string; speed?: number; sequential?: boolean }) {
  const reduced = useReducedMotion();
  if (reduced) return <span className={className}>{text}</span>;
  return (
    <DecryptedText
      text={text}
      animateOn="view"
      sequential={sequential}
      revealDirection="start"
      speed={speed}
      maxIterations={14}
      characters={GLYPHS}
      parentClassName={className}
      encryptedClassName="text-acid/70"
    />
  );
}
