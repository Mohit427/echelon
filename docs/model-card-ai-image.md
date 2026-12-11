# Model card: AI-image probe

**Status: runs, shown, not counted as evidence** (`engine/agent/planner.ts`, `AI_PROBE.counted = false`).

| | |
| --- | --- |
| What | A logistic head on frozen CLIP ViT-B/32 image features (UnivFD style), with Platt calibration |
| Code | `services/tools/train_ai_head.py`, served by `services/tools/app.py` (`/ai_image`) |
| Weights | `services/tools/heads/ai_image_head.json` (trained on CC BY-NC-SA 4.0 data, same terms) |
| Data | 394 images from the Tiny-GenImage validation sample: real photos and 7 generators (ADM, BigGAN, GLIDE, Midjourney, SD 1.5, VQDM, Wukong). Images used in the feeds are excluded (`heads/feed_images.json`). |
| Metrics | `services/tools/heads/ai_image_metrics.json`: mixed 5-fold, and leave one generator out (the honest number for a new generator) |
| Revision | CLIP pinned in `services/tools/models.lock.json` |

## Why it is not counted
Counting it needs false alarms on real photos at 5% or less. It calls about one real photo in four AI-made
on held-out generators, and scored four of six real CC0 camera photos between 0.63 and 0.96 (measured
2026-12-10). A second, off-the-shelf detector (SMOGY) was worse (`data/ai-image-eval.json`).

## Known failure cases
- Real photos resized or re-encoded differently from its training images.
- Small training set (394 images); generators it never saw.

## Next (finale, F2)
More generators and real photos from many cameras, augmentation (recompression, crops, screenshots),
then counted only if it meets the 5% bar on a held-out generator.
