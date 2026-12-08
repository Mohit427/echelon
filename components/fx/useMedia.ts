"use client";
import { useSyncExternalStore } from "react";

/** A media query as a value. Server render assumes `serverValue`. */
export function useMedia(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** A mouse or trackpad: cursor effects only make sense here. */
export const useFinePointer = () => useMedia("(hover: hover) and (pointer: fine)");
