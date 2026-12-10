# The heldout feed

The heldout feed is the one number in Echelon nobody who built the detectors has seen.
It is written by a teammate who did not work on `engine/`, `simulator/v2/` or the eval harness,
and it stays encrypted in the repo until the night it is scored.

## Rules

1. **Different world.** New city, places, organisations, handles and outlets. Reuse nothing from
   `simulator/v2/worlds.ts`.
2. **At least a third unseen.** At least a third of the fake stories use a template, an edit type
   or a generator that is not in `simulator/v2/templates.ts`. Mark those stories `"seen": false`
   in the answer key; the report splits every number by seen and unseen.
3. **Hard real items too.** Include real posts that look alarming, blurry or heavily compressed
   photos, and real news first shared by new accounts.
4. **Fictional only.** No real people, faces or voices without written consent from that person,
   no real brands, no media of real events.
5. **Nobody on the build side opens it** until scoring. Scoring runs once; the result is reported
   as it comes out, good or bad, next to dev and validation.

## Format

Same as the dev and validation feeds (see `scripts/build-feed.ts`):

```
data/feeds/heldout/feed.jsonl          one FeedItem per line (engine/feed/schema.ts)
data/feeds/heldout/media/...           media the items point to (relative paths)
data/feeds/heldout/archive.json        optional: old photos for the archive check
simulator/answer-keys/heldout.json     AnswerKey (simulator/v2/generate.ts)
```

Any feed shape works for `feed.jsonl` if it goes through the adapter first:
`npm run watch -- --feed <file> --save-mapping m.json` shows the guessed mapping.

## Sealing it (the teammate)

```sh
tar -czf heldout.tgz data/feeds/heldout simulator/answer-keys/heldout.json
openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in heldout.tgz -out simulator/heldout/heldout.tgz.enc
sha256sum heldout.tgz > simulator/heldout/heldout.sha256
rm -rf heldout.tgz data/feeds/heldout simulator/answer-keys/heldout.json
```

Commit only `heldout.tgz.enc` and `heldout.sha256`. Share the passphrase out of band, not in the repo.

## Scoring it (once)

```sh
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in simulator/heldout/heldout.tgz.enc -out heldout.tgz
sha256sum -c simulator/heldout/heldout.sha256
tar -xzf heldout.tgz && rm heldout.tgz
npm run eval -- --feed heldout
```

The decrypted files are git-ignored, so they cannot be committed by accident.
