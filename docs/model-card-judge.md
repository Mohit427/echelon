# Model card: the judge

| | |
| --- | --- |
| What | Logistic regression over evidence features, with sign constraints (evidence that a story is false can only raise the probability) |
| Feed weights | `engine/judge/weights.feed.json`, trained by `scripts/train-judge-feed.ts` on the **dev** feed only |
| Band | Chosen on the **validation** feed by `npm run eval -- --feed validation --choose-band`: flag only where false alarms on real items stay at 5% or less |
| Seed weights | `engine/judge/weights.json` (the in-browser seed demo), unchanged |
| Calibration | `data/judge-feed-calibration.json` (leave one story out on dev) and the calibration table in `docs/eval/` |
| Robustness | `docs/eval/robustness.md`: each kind of story held out of training and scored blind on validation |

## Rules on top of the weights
- Nothing found either way: always "Needs a human", whatever the base rate.
- Not-checked evidence carries no weight (enforced by the evidence contract).
- A detected edit cancels the credit of a reputable first poster (the poster vouched for the original, not the edit).
- A signal training never showed keeps a prior: the seed judge's weight for the closest kind of evidence.

## Known failure cases
- Trained on 19 stories: weights are coarse, and the band between "Looks real" and "flagged" is narrow.
- Inherits every miss of the checks it reads (see `docs/limits.md`).
