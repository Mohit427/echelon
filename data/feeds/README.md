# Simulated feeds

Built by `npx tsx scripts/build-feed.ts` from `simulator/v2` (worlds and templates). Everything here is
simulated: fictional cities (Marrowick for dev, Quillon for validation), fictional organisations and
handles, made-up posts. No real platform was scraped and no real person's data or likeness is used.

| Feed | City | Use | Items | Planted stories |
| --- | --- | --- | ---: | ---: |
| dev | Marrowick | build and train on | 700 | 19 (13 fake or misleading, 6 real) |
| validation | Quillon | choose thresholds | 717 | 19 (13 fake or misleading, 6 real) |
| heldout | written by a teammate | score once | see simulator/heldout/README.md | |

Answer keys (`simulator/answer-keys/`) are read only by `npm run eval`.

## Media and their sources

- Real stories show CC0 camera photos from Wikimedia Commons (data/cc0/sources.json), checked to show no people.
- Edited fakes (crop and overlay, changed screenshot words, fake notices) are made by the build script
  from those photos or from drawn cards.
- The AI-image story shows real generator output from Tiny-GenImage (CC BY-NC-SA 4.0): ADM in dev,
  VQDM in validation, chosen to show no people, and never used to train the AI-image probe
  (services/tools/heads/feed_images.json).
- Face swap, voice clone and lip sync are labelled placeholders until the team makes them with a
  consenting member (finale build). They are marked `placeholder: true` in the answer key.

## Known limits

Dev and validation share the same 19 templates in different cities, so both measure fakes of a kind the
builders have seen. Robustness to unseen fakes is measured only on heldout.
