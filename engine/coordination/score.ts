import type { Account } from "../contracts";
import type { EnginePost } from "../narratives/features";
import { coordinationSignals, type CoordinationSignal } from "./signals";
import W from "./weights.placeholder.json";

export const COORDINATION_WEIGHTS = W;

export interface CoordinationResult {
  score: number;
  signals: (CoordinationSignal & { weight: number | null; fired: boolean })[];
  /** Accounts that look like part of the coordinated group. */
  suspects: string[];
  placeholder: boolean;
}

/** Logistic score over the computed signals. Signals that were not computed contribute nothing. */
export function coordinationScore(posts: EnginePost[], accounts: Map<string, Account>, simStart: number): CoordinationResult {
  const { signals: sig, suspects } = coordinationSignals(posts, accounts, simStart);
  const weights = W.weights as Record<string, number>;
  let z = W.bias;
  const signals = sig.map((s) => {
    const w = weights[s.name] ?? null;
    if (s.value !== null && w !== null) z += w * s.value;
    return { ...s, weight: w, fired: s.value !== null && w !== null && w * s.value >= 1 };
  });
  return { score: 1 / (1 + Math.exp(-z)), signals, suspects, placeholder: W.placeholder };
}
