import type { MutationLabel } from "../contracts";
import { hamming64 } from "../fingerprint/hamming";
import type { EnginePost, ImageFeature } from "../narratives/features";
import { dateTokens, tokenDistance } from "../util/text";

export interface ImageRelation {
  /** Full-frame pHash distance. */
  direct: number;
  /** Best distance against the parent's crop variants (or the child's). */
  viaCrop: number;
  sameBytes: boolean;
  aspectDelta: number;
}

export function relateImages(parent: ImageFeature, child: ImageFeature): ImageRelation {
  const direct = hamming64(parent.phash, child.phash);
  let viaCrop = direct;
  for (const v of parent.variants) viaCrop = Math.min(viaCrop, hamming64(child.phash, v));
  return {
    direct,
    viaCrop,
    sameBytes: parent.sha256 === child.sha256,
    aspectDelta: Math.abs(parent.aspect - child.aspect) / parent.aspect,
  };
}

/** Best-matching image pair between two posts, or null when either has none. */
export function bestImagePair(a: EnginePost, b: EnginePost): ImageRelation | null {
  let best: ImageRelation | null = null;
  for (const pa of a.f.images)
    for (const pb of b.f.images) {
      const r = relateImages(pa, pb);
      if (!best || Math.min(r.direct, r.viaCrop) < Math.min(best.direct, best.viaCrop)) best = r;
    }
  return best;
}

/** Closest any crop of one post's pictures comes to any crop of the other's. */
function cropToCrop(a: EnginePost, b: EnginePost): number {
  let best = 64;
  for (const pa of a.f.images) for (const pb of b.f.images) for (const x of pa.variants) for (const y of pb.variants) best = Math.min(best, hamming64(x, y));
  return best;
}
const CLIP_MATCH = 6;
/** In their opening frame, untouched clips of our photos sit 0 to 6 from the photo; a stamped boats clip sits at 10. */
const CLIP_DRIFT = 8;

/**
 * Label how `child` mutated from `parent`. Rules are deliberately simple and
 * explainable; each label corresponds to one observable difference.
 */
export function labelEdge(parent: EnginePost, child: EnginePost): MutationLabel[] {
  const labels: MutationLabel[] = [];
  const pp = parent.post;
  const cp = child.post;

  const img = bestImagePair(parent, child);
  if (img && !img.sameBytes) {
    // A clip made from a photo zooms, pans and adds bars, so its whole frame drifts though nobody changed the
    // picture. If a crop of one still matches a crop of the other, and the whole frame has drifted no further than
    // zooming takes it, it is a re-share. The price: a small banner added to a clip can go unnoticed.
    const clip = (pp.media[0]?.type === "video") !== (cp.media[0]?.type === "video");
    if (clip && img.direct <= CLIP_DRIFT && cropToCrop(parent, child) <= CLIP_MATCH) labels.push("reencode");
    else if (img.aspectDelta > 0.04 && img.viaCrop < img.direct) labels.push("crop");
    else if (img.direct >= 5) labels.push("overlay");
    else labels.push("reencode");
  }

  const pText = Boolean(pp.text.trim());
  const cText = Boolean(cp.text.trim());
  // A photo shared on its own, without words, changes no words: no translation, no new caption.
  // (A language is only read from words, so an empty post's language means nothing.)
  if (pText && cText && cp.lang !== pp.lang) {
    labels.push("translation");
  } else if (pText && cText) {
    const pd = dateTokens(pp.text).join("|");
    const cd = dateTokens(cp.text).join("|");
    const dist = tokenDistance(pp.text, cp.text);
    const stripped = tokenDistance(stripDates(pp.text), stripDates(cp.text));
    // A date that changed in otherwise similar text: not one dropped, added, or
    // swapped along with a full rewrite (two different posts that both say "today").
    if (pd !== cd && pd && cd && stripped <= 0.5) labels.push("date_edit");
    // A different caption beyond the date itself.
    if (stripped > 0.35 && dist > 0.35) labels.push("recaption");
  } else if (!pText && cText) {
    // A bare photo given a caption: the words are new.
    labels.push("recaption");
  }

  return labels.length ? labels : ["copy"];
}

function stripDates(t: string): string {
  let out = t;
  for (const d of dateTokens(t)) out = out.replace(new RegExp(escapeRe(d), "i"), " ");
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
