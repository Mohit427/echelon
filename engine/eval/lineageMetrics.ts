/**
 * Lineage quality against simulator ground truth for mutation stories:
 *  - patient zero: is the tree's root the story's true first post?
 *  - parent stage: does each post's inferred parent sit in the right stage
 *    (same stage for copies, previous stage for a mutation)? Copies within a
 *    stage are interchangeable, so stage-level accuracy is the fair measure.
 *  - labels: for the true mutation posts, does the edge carry every true label?
 */
import type { Lineage, MutationLabel } from "../contracts";

export interface LineageTruth {
  stageOf: Record<string, { story: string; stage: number }>;
  edges: { childId: string; parentId: string; labels: MutationLabel[] }[];
}

export interface LineageMetrics {
  rootCorrect: boolean;
  parentStageAccuracy: number;
  mutationLabelRecall: number;
  mutations: { childId: string; truth: MutationLabel[]; got: MutationLabel[] }[];
}

export function lineageMetrics(lineage: Lineage, story: string, truth: LineageTruth): LineageMetrics {
  const stageOf = (id: string) => (truth.stageOf[id]?.story === story ? truth.stageOf[id].stage : undefined);
  const storyPosts = Object.keys(truth.stageOf).filter((id) => truth.stageOf[id].story === story);
  const trueRoot = storyPosts.find((id) => stageOf(id) === 0 && !truth.edges.some((e) => e.childId === id));

  let stageHits = 0;
  let stageTotal = 0;
  for (const e of lineage.edges) {
    const cs = stageOf(e.childId);
    const ps = stageOf(e.parentId);
    if (cs === undefined) continue;
    stageTotal++;
    const gt = truth.edges.find((x) => x.childId === e.childId);
    const isMutation = gt && !gt.labels.every((l) => l === "copy" || l === "reencode");
    const expected = isMutation ? cs - 1 : cs;
    if (ps === expected) stageHits++;
  }

  const mutations: LineageMetrics["mutations"] = [];
  for (const gt of truth.edges) {
    if (stageOf(gt.childId) === undefined) continue;
    if (gt.labels.every((l) => l === "copy")) continue;
    const got = lineage.edges.find((e) => e.childId === gt.childId)?.labels ?? [];
    mutations.push({ childId: gt.childId, truth: gt.labels, got });
  }
  const labelHits = mutations.filter((m) => m.truth.every((l) => m.got.includes(l))).length;

  return {
    rootCorrect: lineage.rootId === trueRoot,
    parentStageAccuracy: stageTotal ? stageHits / stageTotal : 1,
    mutationLabelRecall: mutations.length ? labelHits / mutations.length : 1,
    mutations,
  };
}
