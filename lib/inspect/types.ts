/**
 * What the upload inspector found, per check. Shared by the /api/inspect routes and the report UI.
 * A check that could not run says so (status "not_checked" with the reason); nothing is guessed.
 */

export type CheckStatus = "ok" | "not_checked";

/** A score from 0 to 1 that the content is synthetic or manipulated, read with the thresholds below. */
export interface Score {
  status: CheckStatus;
  /** 0 to 1; null when not checked. */
  score: number | null;
  note: string | null;
}

/** Thresholds the report reads scores with. AI image: measured on our test set (docs/eval/upload.md). */
export const THRESHOLDS = {
  /** At or above: "likely AI-generated". */
  aiLikely: 0.8,
  /** At or above (and below likely): "possibly AI-generated". */
  aiPossible: 0.5,
  /** Community Forensics, the second image detector: at or above, "possibly AI-made" on its own (4% of real test photos reach it). */
  ownAi: 0.65,
  /** Community Forensics, the second image detector: sure enough to confirm a Sightengine score at or above aiPossible (1% of real test photos). */
  ownAiSure: 0.95,
  /** Sightengine documents scores above 0.5 as typically a deepfake. */
  deepfake: 0.5,
  voice: 0.5,
} as const;

export interface ImageInspection {
  kind: "image";
  aiGenerated: Score;
  /** Community Forensics, run on this server; absent where its model is not installed (lib/server/localImage.ts). */
  own?: Score;
  /** Generator scores when the service names one, largest first. */
  generators: { name: string; score: number }[];
  deepfake: Score;
  provider: "sightengine" | null;
}

export interface FrameScore {
  /** Seconds into the video. */
  t: number;
  aiGenerated: number | null;
  deepfake: number | null;
}

export interface VideoInspection {
  kind: "video";
  frames: FrameScore[];
  aiGenerated: Score;
  deepfake: Score;
  voiceClone: Score & { segments: { start: number; end: number; score: number }[] };
  /** How the frames were read: the whole clip by the service, or our keyframes one by one. */
  mode: "clip" | "keyframes";
  provider: "sightengine" | null;
}

export type ClaimVerdict = "true" | "false" | "misleading" | "unverified";

export interface ClaimCheck {
  claim: string;
  verdict: ClaimVerdict;
  /** 0 to 1, as stated by the checker. */
  confidence: number;
  why: string;
  /** Indexes into TextInspection.sources. */
  sourceIds: number[];
}

export interface TextInspection {
  kind: "text";
  status: CheckStatus;
  note: string | null;
  lang: string | null;
  claims: ClaimCheck[];
  /** One line on the whole text, from the checker. */
  summary: string | null;
  /** Manipulation cues in the wording (urgency, "forward to all", no source), found by rules, not a model. */
  cues: string[];
  sources: { title: string; url: string }[];
  /** Published fact-checks found by Google Fact Check Tools; verdict: what each says about this text, null when it should not count. */
  factChecks: { claim: string; publisher: string; rating: string; url: string; verdict?: "true" | "false" | "misleading" | null }[];
  provider: "gemini" | "trusted" | null;
  /** Why the text is not called true although the facts in it were found, such as a link beside a true fact. */
  caution?: string | null;
  /** True when published fact-checks were searched and answered. */
  factCheckSearched?: boolean;
  /** The outside services this text was sent to. */
  sentTo?: string[];
}

export interface TranscriptInspection {
  status: CheckStatus;
  text: string | null;
  note: string | null;
}
