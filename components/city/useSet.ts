"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Call } from "@/engine/contracts/call";

export interface SetState {
  round: number;
  beat: number;
  /** Which phone is in use, from the left. */
  active: number;
  playing: boolean;
  call: Call | undefined;
}

/** Room for three phones between the two side panels, and nobody asking for less motion. */
const FITS = "(min-width: 1280px) and (min-height: 560px) and (prefers-reduced-motion: no-preference)";

/**
 * The 3D set behind the phones (scene.js). True while it is running; otherwise the phones stand in a
 * plain row, which holds everything the set does.
 */
export function useSet(host: RefObject<HTMLElement | null>, focus: RefObject<HTMLElement | null>, state: SetState, ready: boolean) {
  const [live, setLive] = useState(false);
  const show = useRef<((s: SetState) => void) | null>(null);
  const latest = useRef(state);
  const { round, beat, active, playing, call } = state;

  useEffect(() => {
    latest.current = { round, beat, active, playing, call };
    show.current?.(latest.current);
  }, [round, beat, active, playing, call]);

  useEffect(() => {
    if (!ready) return;
    const fits = window.matchMedia(FITS);
    let run = 0;
    let unmount: (() => void) | undefined;
    const stop = () => {
      run++;
      show.current = null;
      unmount?.();
      unmount = undefined;
      setLive(false);
    };
    const start = async () => {
      if (!fits.matches || !host.current || !focus.current) return;
      const mine = ++run;
      try {
        const { mountCity } = await import("./scene");
        if (mine !== run || !host.current || !focus.current) return;
        const set = mountCity({
          host: host.current,
          focus: focus.current,
          els: [...focus.current.children] as HTMLElement[],
          onReady: () => setLive(true),
          onFail: stop,
        });
        unmount = set.unmount;
        show.current = set.show;
        set.show(latest.current);
      } catch (error) {
        console.warn("The 3D set could not start; the phones stand in a row instead.", error);
        host.current?.querySelector(".city-canvas")?.remove();
        stop();
      }
    };
    const change = () => {
      stop();
      void start();
    };
    void start();
    fits.addEventListener("change", change);
    return () => {
      fits.removeEventListener("change", change);
      stop();
    };
  }, [host, focus, ready]);

  return live;
}
