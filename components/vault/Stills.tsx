"use client";
/*
 * The Vault as still images, for reduced motion, no WebGL, or a machine that cannot
 * keep up. The picture for the block being read fades in; nothing else moves.
 */
import { useEffect, useState } from "react";
import { STILLS, stillSrc } from "./stillFrames";

export function Stills() {
  const [at, setAt] = useState(0);
  useEffect(() => {
    const blocks = [...document.querySelectorAll<HTMLElement>(".vault [data-s]")];
    let raf = 0;
    const pick = () => {
      raf = 0;
      const mid = window.innerHeight / 2;
      const current = blocks.findLast((b) => b.getBoundingClientRect().top < mid) ?? blocks[0];
      // The still sits a little after a question's place, once its puzzle is solved.
      const s = Number(current.dataset.s) + (current.classList.contains("v-lock") ? 0.3 : 0);
      setAt(STILLS.reduce((best, _, i) => (Math.abs(STILLS[i] - s) < Math.abs(STILLS[best] - s) ? i : best), 0));
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(pick);
    };
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, []);

  // The current still, plus the next one already loading underneath.
  return (
    <div className="vault-stills">
      {[at, at + 1]
        .filter((i) => i < STILLS.length)
        .map((i) => (
          <picture key={i} data-on={i === at}>
            <source media="(max-aspect-ratio: 1/1)" srcSet={stillSrc(STILLS[i], "port")} />
            <img src={stillSrc(STILLS[i], "land")} alt="" decoding="async" />
          </picture>
        ))}
    </div>
  );
}
