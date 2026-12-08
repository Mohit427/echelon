# Echelon

**Other tools check posts. Echelon tracks stories.**

An agentic system for the Shaastra 2027 x CyberPeace Foundation hackathon (Track 1: Agentic AI Tools). It watches a simulated feed across three fictional platforms (Chirp, Relay and Reel) in English and Hindi. It groups posts into narratives, traces how each story mutated back to patient zero, and verifies the story once so every repost, crop, re-caption and translation inherits the result.

Everything in the feed is fictional: the platforms, places, organisations and accounts. See `data/LICENSES.md` for every asset's source and licence.

## Status: Milestone 1 (foundations)

| Done | Not yet |
| --- | --- |
| Contracts (Zod), simulator, seed feed, fingerprints, narrative clustering, lineage, story journeys, engine worker, War Room (guided investigation), landing page | Agents, judge and verdicts (M2), uploads (M2), spread map, coordination and timeline (M3), landing experience (M4), trained models and Metrics page (M5) |

Until the judge exists, the UI shows **"Verdict not checked yet"** rather than any verdict colour.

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
