# What Echelon cannot do (yet)

Read this before trusting a verdict. Every number referred to here is generated: see `docs/eval/`.

## It flags and explains; a person decides
Echelon never removes, reports or replies to content. Every flag goes to a human reviewer with its evidence,
the steps the agent took (agent trace), what it could not check, and what would change the call.
"Needs a human" is a real answer, not a failure: it is what Echelon says when the checks disagree or find nothing.

## Checks that do not count yet
- **AI-generated images.** The probe (CLIP features with a trained head) runs and its score is shown, but it is not
  counted as evidence: on held-out generators it calls about one real photo in four AI-made, and it scored
  several real camera photos high. See `docs/model-card-ai-image.md`. AI images are therefore left to a person.
- **Synthetic voice, face swap, lip sync** in a watched feed are not built: these items are marked not checked. On an upload,
  face swaps are scored by Sightengine (a hosted service). Cloned voices are not something Echelon claims to detect.
- **The second AI-image detector** on uploads and feed pictures is Community Forensics, an open model run on our server, not one we built.
- **Video** is looked at through one keyframe and its transcript only.

## Where it is weak
- **A fake with no official denial, no edit trail and no coordinated push** (for example a fake quote from a made-up
  expert) leaves nothing to find. Echelon says "Needs a human".
- **Contradiction with officials** needs a verified account in the same feed to have posted about the claim, and
  reads denials from explicit wording in English. Hindi denials are read only through general cue words.
- **Clustering**: two different stories about the same place and agency can be merged (a real boil-water advisory
  merged into a fake water-poison story in validation), and the real posts in it can then share the flag.
- **New generators with no artefacts and no provenance** are not caught by any check here.
- **Languages**: English and Hindi only.

## How it was measured, and how far to trust that
- Dev (train) and validation (thresholds) feeds share the same 19 story templates in different cities, so they
  measure fakes of a kind the builders saw. `docs/eval/robustness.md` retrains the judge without each kind and scores
  that kind blind; the hand-written rules (denial wording, question cues, tool thresholds) are not tested by that.
- The heldout feed, written by someone outside the build, is the only test of the whole system on unseen fakes.
  This version has not been scored on it. An earlier version was, once, on 27 Dec 2026 (branch `main`, `docs/eval/heldout.md`):
  49% of fake posts caught and 28% of real posts wrongly flagged, mostly real pictures that had been blurred or recompressed.
