"""
Trains the AI-image probe: a logistic head on frozen CLIP ViT-B/32 features (UnivFD style).

    services/tools/.venv/Scripts/python services/tools/train_ai_head.py

Data: the 400-image sample of TheKernel01/Tiny-GenImage cached by scripts/eval-ai-image.ts
(CC BY-NC-SA 4.0; real photos and 8 generators). Never deployed.

It reports two numbers, because they answer different questions:
  * mixed 5-fold: every generator is seen in training (how it does on known generators)
  * leave-one-generator-out: each generator is held out in turn (how it does on a generator it
    has never seen, the honest number for new fakes)
Platt calibration is fitted on the held-out scores, so p_ai means what it says. The head is then
fitted on everything and written to heads/ai_image_head.json, metrics to heads/ai_image_metrics.json.
"""
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from app import LOCK, clip_embed  # noqa: E402

ROOT = HERE.parents[1]
index = json.loads((ROOT / "data/.cache/genimage/index-400.json").read_text(encoding="utf-8"))
# Images used in the feeds (and kept for heldout) never train the head.
used = json.loads((HERE / "heads/feed_images.json").read_text(encoding="utf-8"))
excluded = set(used["dev"] + used["validation"] + used["reservedForHeldout"])
index = [it for i, it in enumerate(index) if i not in excluded]
X, y, g = [], [], []
for i, it in enumerate(index):
    f = Path(it["file"])
    f = f if f.is_absolute() else ROOT / f
    X.append(clip_embed(f))
    y.append(1 if it["fake"] else 0)
    g.append(it["generator"])
    if i % 50 == 0:
        print(f"features {i}/{len(index)}", flush=True)
X, y, g = np.array(X), np.array(y), np.array(g)
C = 2.0


def fit(Xa, ya):
    return LogisticRegression(C=C, max_iter=2000, class_weight="balanced").fit(Xa, ya)


def at_half(p, yy):
    pred = p >= 0.5
    real = yy == 0
    return {"accuracy": float((pred == yy).mean()), "falseAlarmsOnReal": float(pred[real].mean()) if real.any() else None, "recall": float(pred[~real].mean()) if (~real).any() else None}


# Mixed folds.
z_mixed = np.zeros(len(y))
for tr, te in StratifiedKFold(5, shuffle=True, random_state=7).split(X, y):
    z_mixed[te] = fit(X[tr], y[tr]).decision_function(X[te])

# Leave one generator out: train on real + the other generators, test on real held out + that generator.
z_logo = np.full(len(y), np.nan)
per_gen = {}
reals = np.where(y == 0)[0]
rng = np.random.default_rng(7)
real_folds = np.array_split(rng.permutation(reals), len(set(g)) - 1)
for k, gen in enumerate(sorted(set(g) - {"Real"})):
    te = np.concatenate([np.where(g == gen)[0], real_folds[k]])
    tr = np.setdiff1d(np.arange(len(y)), te)
    z = fit(X[tr], y[tr]).decision_function(X[te])
    z_logo[te] = z
    per_gen[gen] = {"n": int((g == gen).sum()), "recallAtHalf": float((1 / (1 + np.exp(-z[: (g == gen).sum()])) >= 0.5).mean())}

# Platt scaling on the held-out-generator scores.
cal = LogisticRegression(C=1e6).fit(z_logo[:, None], y)
a, c = float(cal.coef_[0][0]), float(cal.intercept_[0])
p_logo = 1 / (1 + np.exp(-(a * z_logo + c)))
p_mixed = 1 / (1 + np.exp(-(a * z_mixed + c)))

final = fit(X, y)
version = f"ai-image-head-clipb32-{len(y)}img"
(HERE / "heads").mkdir(exist_ok=True)
(HERE / "heads/ai_image_head.json").write_text(json.dumps({"version": version, "w": final.coef_[0].round(6).tolist(), "b": round(float(final.intercept_[0]), 6), "calibration": {"a": a, "c": c}, "clip": LOCK["clip"]}), encoding="utf-8")
metrics = {
    "version": version,
    "data": "TheKernel01/Tiny-GenImage validation sample, 400 images (CC BY-NC-SA 4.0)",
    "images": int(len(y)),
    "excludedFeedImages": sorted(excluded),
    "real": int((y == 0).sum()),
    "mixed5fold": {"auc": float(roc_auc_score(y, z_mixed)), **at_half(p_mixed, y)},
    "leaveOneGeneratorOut": {"auc": float(roc_auc_score(y, z_logo)), **at_half(p_logo, y), "perGenerator": per_gen},
}
(HERE / "heads/ai_image_metrics.json").write_text(json.dumps(metrics, indent=1), encoding="utf-8")
print(json.dumps(metrics, indent=1))
