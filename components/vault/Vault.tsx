"use client";
import { useEffect, useRef, useState } from "react";
import { Stills } from "./Stills";

/**
 * The picture behind the landing page's text: the live 3D scene, or still images
 * under reduced motion, without WebGL, or when the scene cannot keep up.
 * It adds no meaning; everything it shows is also said in the page's HTML.
 */
export function Vault({ results, sure }: { results: boolean[]; sure: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [stills, setStills] = useState(false);

  useEffect(() => {
    if (stills) return;
    const el = host.current!;
    const root = el.closest<HTMLElement>(".vault")!;
    // ?still=9.4 holds one place on the timeline with no text (scripts/capture-vault-stills.ts).
    const param = new URLSearchParams(window.location.search).get("still");
    const still = param === null || Number.isNaN(Number(param)) ? null : Number(param);
    root.toggleAttribute("data-capture", still !== null);

    let gone = false;
    let unmount: (() => void) | undefined;
    const fail = () => {
      if (!gone) setStills(true);
    };
    // Wait a frame so the headline paints before the scene's code loads.
    const raf = requestAnimationFrame(async () => {
      if (still === null && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return fail();
      try {
        const { mountVault } = await import("./scene");
        if (gone) return;
        const css = getComputedStyle(root);
        unmount = mountVault({
          root,
          host: el,
          results,
          sure,
          face: css.getPropertyValue("--font-vault").trim(),
          hindi: css.getPropertyValue("--font-vault-hindi").trim(),
          still,
          onReady: () => el.setAttribute("data-ready", ""),
          onFail: fail,
        });
      } catch (error) {
        console.warn("The 3D scene could not start; showing still images.", error);
        el.replaceChildren();
        fail();
      }
    });
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      unmount?.();
      el.removeAttribute("data-ready");
    };
  }, [stills, results, sure]);

  return (
    <div className="vault-scene" aria-hidden="true">
      <div ref={host} />
      {stills && <Stills />}
      {stills && <div className="vault-shade vault-shade-still" />}
    </div>
  );
}
