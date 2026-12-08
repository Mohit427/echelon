import { z } from "zod";

export const VerdictLabel = z.enum([
  "likely_authentic",
  "unverified",
  "missing_context",
  "manipulated_media",
  "synthetic_media",
  "coordinated_campaign",
]);
export type VerdictLabel = z.infer<typeof VerdictLabel>;

export const Verdict = z.object({
  label: VerdictLabel,
  probability: z.number().min(0).max(1),
  abstained: z.boolean(),
  topEvidenceIds: z.array(z.string()),
  explanationEn: z.string(),
  explanationHi: z.string(),
  modelVersion: z.string(),
});
export type Verdict = z.infer<typeof Verdict>;
