import { z } from "zod";

export const AgentName = z.enum([
  "media_forensics",
  "provenance",
  "claim_check",
  "source_reputation",
  "coordination",
]);
export type AgentName = z.infer<typeof AgentName>;

export const EvidenceStatus = z.enum(["ok", "not_checked", "error"]);
export type EvidenceStatus = z.infer<typeof EvidenceStatus>;

export const Direction = z.enum(["supports_true", "supports_false", "neutral"]);
export type Direction = z.infer<typeof Direction>;

export const Evidence = z
  .object({
    id: z.string(),
    agent: AgentName,
    signal: z.string(),
    value: z.union([z.number(), z.string(), z.boolean(), z.null()]),
    direction: Direction,
    strength: z.number().min(0).max(1),
    status: EvidenceStatus,
    reason: z.string(),
    artifacts: z
      .object({
        heatmap: z.string().optional(),
        matchedItemId: z.string().optional(),
        graphNodeIds: z.array(z.string()).optional(),
        /** For a fact-check match: whether the matched post repeats, disputes or only asks about the claim. */
        stance: z.enum(["repeats", "refutes", "discusses"]).optional(),
        /** For a live fact-check: the published review it rests on. */
        source: z
          .object({ publisher: z.string(), url: z.string(), rating: z.string(), claim: z.string(), reviewDate: z.string().nullable(), site: z.string().nullable() })
          .optional(),
      })
      .partial()
      .default({}),
    postIds: z.array(z.string()),
  })
  .superRefine((e, ctx) => {
    // An unchecked or failed signal must never carry weight. This is how "never fake a result" is enforced.
    if (e.status !== "ok" && (e.strength !== 0 || e.direction !== "neutral")) {
      ctx.addIssue({
        code: "custom",
        message: "Evidence that was not checked must be neutral with strength 0",
      });
    }
  });
export type Evidence = z.infer<typeof Evidence>;
