import { z } from "zod";
import { Lang, Platform } from "./post";
import { Verdict } from "./verdict";

export const MutationLabel = z.enum([
  "crop",
  "recaption",
  "translation",
  "date_edit",
  "overlay",
  "reencode",
  "copy",
]);
export type MutationLabel = z.infer<typeof MutationLabel>;

export const LineageEdge = z.object({
  parentId: z.string(),
  childId: z.string(),
  labels: z.array(MutationLabel),
  cost: z.number().nonnegative(),
  /** True when the platform exposed the parent (repost, quote); false when Echelon inferred it. */
  explicit: z.boolean(),
});
export type LineageEdge = z.infer<typeof LineageEdge>;

export const Lineage = z.object({
  rootId: z.string(),
  edges: z.array(LineageEdge),
});
export type Lineage = z.infer<typeof Lineage>;

export const Coordination = z.object({
  score: z.number().min(0).max(1),
  signals: z.array(z.object({ name: z.string(), value: z.number(), fired: z.boolean() })),
});
export type Coordination = z.infer<typeof Coordination>;

export const Narrative = z.object({
  id: z.string(),
  canonicalClaim: z.string(),
  memberIds: z.array(z.string()),
  platforms: z.array(Platform),
  languages: z.array(Lang),
  firstSeen: z.string().datetime(),
  lastSeen: z.string().datetime(),
  /** Posts per simulated hour over the trailing window. */
  velocity: z.number().nonnegative(),
  risk: z.number().min(0).max(1),
  /** Candidate narratives have not reached the minimum size yet. */
  status: z.enum(["candidate", "active", "merged"]),
  mergedInto: z.string().nullable(),
  lineage: Lineage.nullable(),
  coordination: Coordination.nullable(),
  verdict: Verdict.nullable(),
});
export type Narrative = z.infer<typeof Narrative>;
