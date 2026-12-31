import { Archive, CircleHelp, Crop, Cpu, FileSearch, FileX, History, Network, ScanSearch, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import type { AgentName, VerdictLabel } from "@/engine/contracts";
import { LABEL_EN, LABEL_HI } from "@/engine/judge/explain";
import type { Call } from "@/engine/contracts/call";

/** One colour per call. Red is only ever an alarm, so what looks real is warm white. */
export const CALL_COLOR: Record<Call, string> = {
  fake: "var(--blood-text)",
  misleading: "var(--signal-amber)",
  needs_human: "var(--v-unverified)",
  looks_real: "var(--real)",
};

/** One colour per verdict, used in chips, the meter, the board and the card. */
export const VERDICT: Record<VerdictLabel, { en: string; hi: string; color: string; Icon: LucideIcon }> = {
  likely_authentic: { en: LABEL_EN.likely_authentic, hi: LABEL_HI.likely_authentic, color: "var(--v-likely-authentic)", Icon: ShieldCheck },
  unverified: { en: LABEL_EN.unverified, hi: LABEL_HI.unverified, color: "var(--v-unverified)", Icon: CircleHelp },
  missing_context: { en: LABEL_EN.missing_context, hi: LABEL_HI.missing_context, color: "var(--v-missing-context)", Icon: History },
  manipulated_media: { en: LABEL_EN.manipulated_media, hi: LABEL_HI.manipulated_media, color: "var(--blood-text)", Icon: Crop },
  synthetic_media: { en: LABEL_EN.synthetic_media, hi: LABEL_HI.synthetic_media, color: "var(--blood-text)", Icon: Cpu },
  coordinated_campaign: { en: LABEL_EN.coordinated_campaign, hi: LABEL_HI.coordinated_campaign, color: "var(--v-coordinated-campaign)", Icon: Network },
  false_claim: { en: LABEL_EN.false_claim, hi: LABEL_HI.false_claim, color: "var(--v-false-claim)", Icon: FileX },
};

export const AGENT: Record<AgentName, { title: string; does: string; Icon: LucideIcon }> = {
  media_forensics: { title: "Media Forensics", does: "Looks for edits inside the images", Icon: ScanSearch },
  provenance: { title: "Provenance", does: "Searches the photo archive for earlier copies", Icon: Archive },
  claim_check: { title: "Claim Check", does: "Compares the wording with published fact-checks", Icon: FileSearch },
  source_reputation: { title: "Source Reputation", does: "Weighs who started it and who spread it", Icon: UserRound },
  coordination: { title: "Coordination", does: "Tests whether accounts acted together", Icon: Network },
};

/** A percentage that never claims certainty the model does not have. */
export const pct = (x: number) => (x >= 0.995 ? "over 99%" : x > 0 && x < 0.005 ? "under 1%" : `${Math.round(x * 100)}%`);

/**
 * How likely the story misleads. A verdict's probability is confidence in its own label, so for
 * "Likely authentic" the chance it misleads is what is left over. Never says 0%.
 */
export const chanceMisleads = (v: { label: VerdictLabel; probability: number }) => pct(Math.max(0.0001, v.label === "likely_authentic" ? 1 - v.probability : v.probability));
