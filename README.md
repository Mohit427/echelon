# Echelon

**Other tools check posts. Echelon tracks stories.**

An agentic system for the Shaastra 2027 x CyberPeace Foundation hackathon (Track 1: Agentic AI Tools). It watches a simulated feed across three fictional platforms (Chirp, Relay and Reel) in English and Hindi. It groups posts into narratives, traces how each story mutated back to patient zero, and verifies the story once so every repost, crop, re-caption and translation inherits the result.

Everything in the feed is fictional: the platforms, places, organisations and accounts. See `data/LICENSES.md` for every asset's source and licence.

## Status: Milestone 4 visuals (in progress)

| Done | Not yet |
| --- | --- |
| Contracts (Zod), simulator, seed feed, fingerprints, narrative clustering, lineage, story journeys, engine worker, landing page, **five agents, router, judge (placeholder weights), bilingual explanations, Agent Theatre, Evidence Board, image and text uploads (IndexedDB), spread map, coordination panel (all six signals), timeline scrubber with spotted and first-flagged marks, video uploads, API routes with template fallbacks** | Landing experience, Action Layer, Red Team (M4), trained judge and AI-image model, Metrics page (M5) |

The judge runs on **hand-set placeholder weights**, labelled as such in the UI, until `notebooks/train_judge.ipynb` exists. The AI-image detector is not trained yet, so that check always reads **Not checked**.

## Run it

```bash
npm install
npm run dev            # http://localhost:3000/war-room
npm test               # engine unit + ground-truth integration tests
```

The seed data under `public/data` and `public/media/seed` is committed, so the app runs without regenerating anything. To rebuild it:

```bash
npm run data:all       # media → seed feed → embeddings and hashes (first run downloads ~120 MB e5-small)
npm run eval:clustering
npm run eval:lineage
```

## Engine numbers on the seed feed (M1)

Computed from the simulator's ground truth (`data/ground-truth.json`, never served to the browser):

- **Planted-narrative recovery:** pairwise precision 1.000, recall 0.988 (F1 0.994) over 17 planted stories and 667 noise posts. The seed is built from templates, so this is an upper bound, not a field estimate; M5 adds a paraphrased held-out set.
- **Time to flag:** all 4 coordinated campaigns become active narratives within 15 simulated minutes of starting (asserted in tests).
- **Lineage:** patient zero is correct for 3/3 mutation chains, and posts attach to the right mutation stage in 98–100% of cases.

Known limits, stated plainly:
- A re-encoded copy is pixel-identical under pHash, so which identical copy a forward came from is unknowable.
- A recaption that also crosses a language boundary is labelled only as a translation; catching it needs claim comparison (M3 API).
- An off-centre crop that also changes the aspect ratio can escape the crop-variant index; local features would fix it.

## Verdicts on the seed feed (M2)

`npm run eval:verdicts` runs every story through the five agents and the judge and compares with ground truth (written to `data/verdict-eval.json`):

- **13 of 17 correct, 4 abstentions, 0 wrong when the judge decides.** The abstentions are the 2 AI-image stories (no trained detector yet) and 2 organic stories where no check found anything either way.
- Agents: Media Forensics (edit lineage, error level analysis, EXIF on uploads), Provenance (pHash against a 4-photo archive), Claim Check (BM25 plus e5 meaning over 12 fictional fact-checks), Source Reputation, Coordination (4 of 6 signals computed; the other 2 read Not checked).
- An upload that copies a checked version inherits its verdict. An upload that changes a story is checked **on its own**, so a new claim cannot borrow a genuine story's credibility.
- Uploads: images (JPEG, PNG, WebP, up to 10 MB) and text (up to 2,000 characters) run in the browser. The first text upload downloads the 135 MB multilingual-e5-small model from Hugging Face, once; it is the same model the seed was embedded with, so uploads and stories share one meaning space.

## Depth (M3)

`npm run eval:timeline` replays every story through the agents and judge in 5-minute steps, seeing only the posts that existed at each moment (written to `data/timeline-eval.json`):

- **All 4 coordinated campaigns are flagged as campaigns by T+5 min.** Manipulated and out-of-context stories are flagged between T+5 and T+30. **No genuine story is ever flagged** at any step.
- Coordination now computes all six signals: posting-time regularity (entropy over 5-minute bins) and co-sharing communities (Louvain over accounts that post near-identical wording within minutes, via graphology). Weights are still placeholders.
- **Video:** the browser takes one keyframe a second (canvas) and decodes the sound track to 16 kHz mono WAV with the Web Audio API (lighter than ffmpeg.wasm, which the spec suggested). Keyframes are fingerprinted like images; only the audio goes to `/api/transcribe`.
- **API routes** (`/api/analyze-text`, `/api/explain`, `/api/transcribe`): Zod input, SHA-256 cache, per-IP and cookie rate limit, 8-second timeout, Gemini then Groq, then a template that says why. `/api/explain` recomputes the verdict with our judge and rejects any rewording that adds a number not in the evidence. Nothing in the seed demo calls them; they run only on an upload or a click. Keys go in `.env.local` (see `.env.example`); **this build was tested without keys**, so only the fallbacks have been exercised.

## Layout

```
engine/      contracts, fingerprint, narratives, lineage, runtime, eval (+ __tests__)
workers/     engine.worker.ts (Comlink) and the worker protocol
simulator/   fictional world, planted stories, deterministic generator, media recipes
scripts/     build-media, generate-seed, precompute, tune/eval/debug tools
components/  platform cards and marks, war-room, reactbits (vendored), ui (shadcn)
public/data  seed.json, features.json, embeddings.bin, hash-index.json, gazetteer.json, media-manifest.json
data/        ground truth, CC0 source photos, LICENSES.md
```
