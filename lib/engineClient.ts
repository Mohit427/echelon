"use client";
import * as Comlink from "comlink";
import type { EngineApi } from "@/workers/protocol";

let remote: Comlink.Remote<EngineApi> | null = null;

/** One engine worker per tab, created on first use (never during SSR). */
export function getEngine(): Comlink.Remote<EngineApi> {
  if (remote) return remote;
  const worker = new Worker(new URL("../workers/engine.worker.ts", import.meta.url), {
    type: "module",
    name: "echelon-engine",
  });
  remote = Comlink.wrap<EngineApi>(worker);
  return remote;
}

export const proxy = Comlink.proxy;
