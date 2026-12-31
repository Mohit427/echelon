# Licences and provenance

Every dataset, model, font and media file used by Echelon, with its licence. Nothing here depicts a real person, and every place, organisation, account and platform in the simulation is fictional.

## Photographs (CC0, Wikimedia Commons)

Downloaded as 1024 px thumbnails, checked by eye for people, real signage and real place names, and resized to 960 px by `scripts/build-media.ts`. Captions in the simulation (including the "archive" captions in the known-image index) are fictional and say nothing about where these photos were really taken.

| File | Source | Author | Licence | Use |
| --- | --- | --- | --- | --- |
| `data/cc0/flood.jpg` | [Flooded street and vehicles.JPG](https://commons.wikimedia.org/wiki/File:Flooded_street_and_vehicles.JPG) | MarkBuckawicki | CC0 | story photo |
| `data/cc0/boats.jpg` | [Some Boats in harbour.jpg](https://commons.wikimedia.org/wiki/File:Some_Boats_in_harbour.jpg) | Maneesh4242 | CC0 | story photo |
| `data/cc0/bridge.jpg` | [Broken suspension bridge.jpg](https://commons.wikimedia.org/wiki/File:Broken_suspension_bridge.jpg) | WYRRRR | CC0 | story photo |
| `data/cc0/landslide.jpg` | [Landslide on Kentucky Route 8.jpg](https://commons.wikimedia.org/wiki/File:Landslide_on_Kentucky_Route_8.jpg) | CaseGrillot | CC0 | story photo |
| `data/cc0/substation.jpg` | [Small electrical substation.jpg](https://commons.wikimedia.org/wiki/File:Small_electrical_substation.jpg) | Wikideas1 | CC0 | archive-only (known-image index) |
| `data/cc0/tower.jpg` | [Electric transmission power tower.jpg](https://commons.wikimedia.org/wiki/File:Electric_transmission_power_tower.jpg) | Foto3821 | CC0 | archive-only (known-image index) |

## Generated media (this repository)

All created by `scripts/build-media.ts` from the photos above or from scratch; covered by this repository's licence.

- Crops, overlays ("BREAKING · DAM BURST", "LIVE · 40 MISSING") and re-encodes of the CC0 photos above.
- Campaign and story title cards (SVG rendered with sharp).
- Reel videos: 4 s H.264 clips made with ffmpeg from the stills.
- **AI image slots (`ai-red-lake`, `ai-crocodile`) are labelled placeholders**, not AI-generated images. They are replaced by locally generated images in M5, and every place they appear in the UI says "Placeholder image".

## Models

| Model | Use | Licence |
| --- | --- | --- |
| [Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small) (ONNX port of intfloat/multilingual-e5-small) | Seed post embeddings, precomputed offline by `scripts/precompute.ts` | MIT |

## Fonts

| Font | Source | Licence |
| --- | --- | --- |
| Clash Display | Fontshare (Indian Type Foundry) | ITF Free Font License v2.0, `styles/fonts/ClashDisplay-LICENSE.txt` |
| Satoshi | Fontshare (Indian Type Foundry) | ITF Free Font License v2.0, `styles/fonts/Satoshi-LICENSE.txt` |
| JetBrains Mono | Google Fonts via `next/font` | SIL OFL 1.1 |
| Noto Sans Devanagari | Google Fonts via `next/font` | SIL OFL 1.1 |

## UI components

| Component | Source | Licence |
| --- | --- | --- |
| ShinyText | React Bits (reactbits.dev), installed via its shadcn registry | MIT + Commons Clause |
| shadcn/ui primitives | ui.shadcn.com | MIT |
| Icons | lucide-react | ISC |

## Datasets

None yet. The seed feed is fully synthetic (`simulator/`). The AI-image detector's training dataset is recorded here when it is chosen in M5.

## Added in M2

| Item | Source | Licence |
| --- | --- | --- |
| Community Forensics frontier detector, Aug 2026 (`models/ai-image`), the second AI-image check on uploads | Hugging Face `Thermostatic/community-forensics-frontier-detector-2026-08`, fine-tuned from `OwensLab/commfor-model-384` | MIT |
| onnxruntime-node (runs that model on the server) | npm `onnxruntime-node` | MIT |
| exifr (image metadata on uploads) | npm `exifr` | MIT |
| idb-keyval (uploads kept in IndexedDB) | npm `idb-keyval` | Apache-2.0 |
| Fact-check archive (12 articles, `simulator/factchecks.ts`) | Written for this project; the "Velmora Fact Desk" is fictional | Project's own |
| multilingual-e5-small, loaded in the browser for text uploads | Hugging Face `Xenova/multilingual-e5-small` (same model as the seed embeddings) | MIT |

## Added in M3

| Item | Source | Licence |
| --- | --- | --- |
| graphology (account graph) | npm `graphology` | MIT |
| graphology-communities-louvain (co-sharing communities) | npm `graphology-communities-louvain` | MIT |

## Added in M4

| Item | Source | Licence |
| --- | --- | --- |
| FaultyTerminal, LetterGlitch, DecryptedText, TargetCursor, ClickSpark, CountUp, SpotlightCard, ElectricBorder, GlitchText, ScrambledText | React Bits (reactbits.dev), vendored into `components/reactbits/` | MIT |
| gsap (ScrollTrigger for the pinned scroll story) | npm `gsap` | GSAP Standard "no charge" licence |
| lenis (smooth scrolling on the landing page) | npm `lenis` | MIT |

## Added for reading words in images

| Item | Source | Licence |
| --- | --- | --- |
| tesseract.js and tesseract.js-core (text reader, runs in the browser) | npm `tesseract.js`, `tesseract.js-core` | Apache-2.0 |
| English and Hindi reading data (`tessdata_best`, integer build), copied to `public/ocr` at build time | npm `@tesseract.js-data/eng`, `@tesseract.js-data/hin`; data from the Tesseract project | MIT package, Apache-2.0 data |
