# Echelon

**Other tools check posts. Echelon tracks stories.**

Built for the Shaastra 2027 x CyberPeace Foundation hackathon (Track 1: Agentic AI Tools). Echelon watches a feed across three fictional platforms (Chirp, Relay and Reel) in English and Hindi. It groups posts into stories, traces how each story changed back to its first post, and checks the story once, so every repost, crop, new caption and translation inherits the result. It flags and explains; a person decides.

Live: https://echelon-watch.vercel.app

Every platform, place, organisation and account in the simulated feeds is fictional. `data/LICENSES.md` lists the source and licence of the photos, models and fonts.

## What is in it

| Page | What it does |
| --- | --- |
| Watch a feed | Reads a CSV, JSON or JSON Lines file, or a web address, as posts arrive. Stories form and the queue ranks them by harm and reach |
| Briefing | One simulated morning: 1,500 posts, 17 stories |
| Case File | Checks a message, image or video you drop in, and shows each story's family tree, spread and evidence |
| Attack the city | Write a lie, pick who spreads it, and the same agents and judge answer it, misses included |
| Live city | The simulated morning arriving on three phones |

Five agents gather evidence (Media Forensics, Provenance, Claim Check, Source Reputation, Coordination). A judge, a logistic regression trained on our simulated feeds, weighs it or says "Needs a human".

**Not ours:** the meaning model is multilingual-e5-small, the second AI-image detector is Community Forensics, face swaps and the first AI-image score come from Sightengine, words in images are read by Tesseract, and claims are read by Google Gemini and compared with Google Fact Check Tools and Wikipedia.

## Measured results

| Test | Result |
| --- | --- |
| Simulated morning, 17 stories | 13 right, 4 left to a person, 0 wrong |
| Second simulated city, 717 posts | 94.8% of flagged posts were fake or misleading; 56.6% of fake or misleading posts caught; 9 of 427 real posts wrongly flagged |

Our own simulator made both feeds, so these are not field results. An earlier version did worse on a feed written by someone outside the build. Read [docs/limits.md](docs/limits.md) before trusting a number.

More: [validation](docs/eval/validation.md), [robustness](docs/eval/robustness.md), [claim checks](docs/eval/trusted-sources.md), [second image detector](docs/eval/ai-image-second-detector.md), [judge model card](docs/model-card-judge.md), [feeds](data/feeds/README.md).

## Run it

```bash
npm install
npm run build
npm run demo           # production build on http://localhost:3230
npm run dev            # or the development server on http://localhost:3000
```

The simulated data is in the repository, so the app runs as it is. Copy `.env.example` to `.env.local` and add keys to turn on the outside checks; without them those checks say that they did not run.

With no internet, the simulated morning, the feed watcher, Attack the city and the local AI-image detector still work. Claim checks and face swaps need a connection. The feed watcher's meaning model (about 120 MB) downloads in the browser the first time; `npx tsx scripts/bundle-model.ts` puts a copy inside the app instead.

```bash
npm test               # engine, server and ground-truth tests
npm run e2e            # browser tests, after a build (uses installed Chrome)
npm run eval -- --feed validation --tools replay
npm run watch          # the feed watcher in a terminal
```

## Layout

```
app/         pages and API routes
components/  the screens
engine/      contracts, fingerprints, stories, lineage, judge, tests
lib/         server checks, upload inspector, feed watcher
workers/     the browser engine and the meaning model
simulator/   the fictional world and its stories
services/    optional local tool service
scripts/     data building, training, scoring, the demo starter
docs/        results, limits, model cards
```

Code: [Apache 2.0](LICENSE). Third-party data and models keep their own licences, see [NOTICE](NOTICE).
