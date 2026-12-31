# Second text feed (Tarnwick)

77 invented posts, 15 stories (9 fake, 6 real), written by an AI assistant, not by a teammate, after the watcher's
new checks were designed. So it is not a blind held-out feed. It was frozen (`FROZEN.sha256`) and scored once, on 2026-12-31,
with no engine change afterwards.

| | Before the changes (851703e) | After (903001f) |
|---|---|---|
| Fakes flagged | 2 of 9 | 3 of 9 |
| Fakes called "Looks real" | 2 | 0 |
| Fakes sent to a human | 3 | 4 |
| Fakes that formed no story | 2 | 2 |
| Real stories flagged | 0 of 6 | 0 of 6 |

Missed: a moved dam-release time, a Hindi rumour, electricity phishing, snakebite advice, an invented quote, a lookalike account.

    npx tsx scripts/score-feed.ts data/feeds/fresh-text/feed.csv data/feeds/fresh-text/key.csv
