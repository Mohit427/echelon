# The second AI-image detector, measured

`Thermostatic/community-forensics-frontier-detector-2026-08` (MIT, 44 MB ONNX, in `models/ai-image`), run by
`lib/server/localImage.ts` on the app's own server. Scored on 29 Dec 2026 on 407 held-out images: OpenFake's test split
(generators released up to 2026) with real photos from ImageNet and DOCCI.

| Copy | Real photos flagged at 0.65 | AI caught at 0.65 | Real photos flagged at 0.95 | AI caught at 0.95 |
| --- | ---: | ---: | ---: | ---: |
| Clean | 4.3% | 89.0% | 1.0% | 81.5% |
| Cropped | 1.9% | 75.0% | 0.0% | 67.5% |
| Shrunk | 1.9% | 74.5% | 0.5% | 69.0% |
| Recompressed | 2.4% | 82.5% | 0.5% | 76.0% |
| Screenshot | 2.9% | 86.0% | 0.5% | 80.5% |

0.65 is the model card's own line; 0.95 was picked after seeing this table, so read that column as optimistic. The
model's authors trained on ImageNet and OpenFake pictures, so some overlap with this test cannot be ruled out. It also
gives 99% to one of our six real CC0 photos (`flood.jpg`).

**How it counts:** on its own it only says "Possibly AI-made". It makes the call "Likely AI-generated" when it scores
0.95 or more and Sightengine scores 0.5 or more. It does not run on video or on the watched stories.
