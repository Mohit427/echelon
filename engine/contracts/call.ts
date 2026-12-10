/**
 * The call: four answers a reviewer acts on, on top of the seven verdict kinds (which say why).
 *   Fake           made or edited to deceive: synthetic or manipulated media, a coordinated campaign,
 *                  or a claim published fact-checkers rated false
 *   Misleading     real material in a false frame: missing context, or a claim rated misleading
 *   Needs a human  the evidence does not settle it (unverified, or the judge abstained)
 *   Looks real     the checks found nothing wrong
 * The judge's probability and abstain band are unchanged; this is a mapping, not a second model.
 */
import type { VerdictLabel } from "./verdict";

export type Call = "fake" | "misleading" | "needs_human" | "looks_real";

export const CALL_EN: Record<Call, string> = {
  fake: "Fake",
  misleading: "Misleading",
  needs_human: "Needs a human",
  looks_real: "Looks real",
};

export const CALL_HI: Record<Call, string> = {
  fake: "फ़र्ज़ी",
  misleading: "भ्रामक",
  needs_human: "इंसान देखे",
  looks_real: "असली लगता है",
};

/** `rating` is the matching fact-check's rating, for false_claim, when it is known. */
export function callOf(label: VerdictLabel, abstained: boolean, rating?: "false" | "misleading"): Call {
  if (abstained || label === "unverified") return "needs_human";
  switch (label) {
    case "likely_authentic":
      return "looks_real";
    case "missing_context":
      return "misleading";
    case "false_claim":
      return rating === "misleading" ? "misleading" : "fake";
    case "synthetic_media":
    case "manipulated_media":
    case "coordinated_campaign":
      return "fake";
  }
}
