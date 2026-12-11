# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router), TypeScript strict, Tailwind CSS, shadcn/ui (restyled), React Bits, React Three Fiber, GSAP + Lenis, Motion, Zustand, Comlink Web Worker engine, onnxruntime-web. Deployed on Vercel Hobby. npm as package manager. Local Git repo, no remote until the team adds one.

## Users

Primary: judges of the Shaastra 2027 x CyberPeace Foundation hackathon (Track 1: Agentic AI Tools). They open a single link at an unpredictable time, on an average laptop (often 13-inch), with no one from the team present. They have minutes, not hours, and they evaluate whether the system really works, whether it is agentic, and whether its claims are honest.

Secondary (the product's fictional end user): a trust-and-safety or fact-check analyst watching a multi-platform feed for deepfakes and coordinated disinformation.

## Product Purpose

Echelon monitors a simulated multi-platform feed (microblog posts, chat forwards, short videos, in English and Hindi), detects deepfakes and AI-driven disinformation by combining several verification agents, and gives explainable verdicts with calibrated confidence. Success: a judge can upload their own image, video or text, watch it join a narrative, watch agents verify it, and leave with a bilingual verdict card, all without the team's laptop running.

## Positioning

Other tools check posts. Echelon tracks stories. Every post belongs to a narrative that spans platforms and languages; a narrative is verified once and every repost, crop, re-caption or translation inherits its verdict and evidence. Echelon shows patient zero, the mutation family tree and whether the spread is coordinated.

## Operating Context

- A live "War Room" streaming a deterministic seed feed (~1,500 posts over a simulated 6 hours) across three fictional platforms: Chirp (microblog), Relay (chat forwards), Reel (short video).
- Judges' uploads and Red Team scores stay in their own browser (IndexedDB).
- Hosted LLMs (Gemini free tier, Groq free tier) are called only for new uploads.
- Upload inspector (user decision, 11 Dec 2026): an uploaded image or video is checked by Sightengine (AI-generated, face-swap deepfake, AI voice where the plan allows), and its text and speech by Gemini with Google Search grounding. Our rules turn those findings into the call and show every score; the report says what was sent where.

## Capabilities and Constraints

- Our own TypeScript engine does fingerprinting, narrative clustering, lineage, coordination scoring, agent routing and the judge. Hosted LLMs never decide a feed story's verdict; for an upload, the detectors' and the grounded claim check's findings are read by our rules (lib/inspect/verdict.ts).
- Never fake a result: a check that cannot run is recorded as `not_checked` and shown as "Not checked".
- The seed demo makes zero external calls and works with both hosted APIs down.
- Verdict labels: likely_authentic, unverified, missing_context, manipulated_media, synthetic_media, coordinated_campaign.
- Upload limits: image 10 MB; video 60 s and 50 MB; text 2,000 characters. Uploads over Vercel's ~4.5 MB body cap are shrunk (images) or sent as keyframes plus a sound track (videos).
- Seed embeddings are precomputed locally with multilingual-e5-small via a Node script (transformers.js); the Colab notebook mirrors it for the record.
- Performance: landing LCP under 2.5 s, 3D lazy-loaded with a static fallback on weak GPUs or mobile, engine work in a Web Worker.

## Brand Commitments

- Name: Echelon. Tagline: "Other tools check posts. Echelon tracks stories."
- No real brands, platforms, people, places or organisations. Platform look-alikes are fictional with their own names and marks.
- Red team fakes never depict real people and are watermarked "ECHELON TRAINING SAMPLE".
- Bilingual output (English and Hindi) for verdict cards, explanations and reply text.

## Evidence on Hand

- No real usage data, customers or testimonials exist; none may be invented.
- All metrics shown (clustering precision/recall, time to detect, calibration/ECE, detector accuracy) must be computed from our own simulator ground truth and trained models.
- Seed images: CC0/public-domain scene photos without people (licence recorded per file in data/LICENSES.md) plus locally generated images; AI-image placeholders are labelled as placeholders until the local generation step runs.

## Product Principles

1. Honesty over spectacle: every number is computed, every unchecked step says so.
2. Stories, not posts: the narrative is the unit of verification and of the interface.
3. Always on: the core demo never depends on a laptop, a key or a hosted API.
4. Explainable by construction: a verdict is only as strong as the evidence records it cites.
5. Data first, drama second: cinematic, but readable on a 13-inch screen.

## Accessibility & Inclusion

WCAG AA contrast for text. Full `prefers-reduced-motion` support with calm fallbacks for every animation. Hindi rendered with a proper Devanagari face. War Room readable on a 13-inch laptop.
