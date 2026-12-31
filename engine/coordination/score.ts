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
  /**
   * What, beyond timing and wording, says the accounts belong together: made around the same time, mostly
   * new, or seen posting the same words together more than once. Null when nothing does: people who cheer
   * the same goal in the same minute look exactly like a campaign on timing and wording alone.
   */
  secondSign: string | null;
}

/** Share of accounts (made together, or under 90 days old) that counts as a second sign. */
const SECOND_SIGN = 0.3;
const DAY = 86_400_000;

/** Logistic score over the computed signals. Signals that were not computed contribute nothing. */
export function coordinationScore(posts: EnginePost[], accounts: Map<string, Account>, simStart: number): CoordinationResult {
  const { signals: sig, suspects, repeatGroup } = coordinationSignals(posts, accounts, simStart);
  const weights = W.weights as Record<string, number>;
  let z = W.bias;
  const signals = sig.map((s) => {
    const w = weights[s.name] ?? null;
    if (s.value !== null && w !== null) z += w * s.value;
    return { ...s, weight: w, fired: s.value !== null && w !== null && w * s.value >= 1 };
  });
  const authors = [...new Set(posts.map((p) => p.post.authorId))].map((id) => accounts.get(id)).filter((a): a is Account => Boolean(a));
  const young = authors.filter((a) => simStart - Date.parse(a.createdAt) < 90 * DAY).length;
  const together = sig.find((s) => s.name === "account_age_cluster")?.value ?? 0;
  const secondSign =
    together >= SECOND_SIGN ? "the accounts were made in the same week" : authors.length && young / authors.length >= SECOND_SIGN ? "many of the accounts are new" : repeatGroup >= 4 ? "the same accounts did it more than once" : null;
  return { secondSign, score: 1 / (1 + Math.exp(-z)), signals, suspects, placeholder: W.placeholder };
}
