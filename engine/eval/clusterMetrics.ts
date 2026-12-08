/**
 * Planted-narrative recovery metrics, computed against simulator ground truth.
 *
 * Pairwise precision/recall over pairs that involve at least one planted-story
 * post. Noise-noise pairs are ignored (chatter clustering with chatter is not an
 * error), but noise pulled into a story narrative counts against precision.
 */
export interface ClusterMetrics {
  precision: number;
  recall: number;
  f1: number;
  /** Per story: share of its posts in its single best narrative (purity of recovery). */
  perStory: Record<string, { recovered: number; narrative: string | null; size: number }>;
}

export function clusterMetrics(
  predicted: Map<string, string>,
  storyOf: Record<string, string | null>,
  /** Narratives below this size count as unclustered (candidates). */
  activeIds?: Set<string>,
): ClusterMetrics {
  const clusterOf = (pid: string) => {
    const n = predicted.get(pid);
    if (!n || (activeIds && !activeIds.has(n))) return `solo:${pid}`;
    return n;
  };

  // Contingency counts: narrative -> story -> n (noise posts as their own story key "noise").
  const table = new Map<string, Map<string, number>>();
  const storySize = new Map<string, number>();
  for (const pid of predicted.keys()) {
    const c = clusterOf(pid);
    const s = storyOf[pid] ?? "noise";
    if (!table.has(c)) table.set(c, new Map());
    table.get(c)!.set(s, (table.get(c)!.get(s) ?? 0) + 1);
    if (s !== "noise") storySize.set(s, (storySize.get(s) ?? 0) + 1);
  }
  const pairs = (n: number) => (n * (n - 1)) / 2;

  let tp = 0;
  let predPairs = 0;
  for (const row of table.values()) {
    const noise = row.get("noise") ?? 0;
    let total = 0;
    for (const [s, n] of row) {
      total += n;
      if (s !== "noise") tp += pairs(n);
    }
    // Pairs with at least one story post = all pairs minus noise-noise pairs.
    predPairs += pairs(total) - pairs(noise);
  }
  let truePairs = 0;
  for (const n of storySize.values()) truePairs += pairs(n);

  const precision = predPairs ? tp / predPairs : 1;
  const recall = truePairs ? tp / truePairs : 1;
  const perStory: ClusterMetrics["perStory"] = {};
  for (const [s, size] of storySize) {
    let best = 0;
    let bestN: string | null = null;
    for (const [c, row] of table) {
      const n = row.get(s) ?? 0;
      if (n > best && !c.startsWith("solo:")) {
        best = n;
        bestN = c;
      }
    }
    perStory[s] = { recovered: best / size, narrative: bestN, size };
  }
  return { precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0, perStory };
}
