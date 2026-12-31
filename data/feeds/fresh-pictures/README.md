# Third feed, with pictures (Orrinvale)

39 invented posts, 23 stories (10 fake, 13 real), 14 pictures and 2 clips made from our CC0 photos or drawn here
(`make.ts`). An AI assistant wrote it, knowing the watcher's rules, so it is not a blind test. It was frozen
(`FROZEN.sha256`) and committed before scoring, and read once on the /feed screen on 2026-12-31. One check was changed
afterwards, because a unit test (not this feed) showed the clip rule missing a stamped clip: see the note at the end.

The first printout said 0 of everything: the feed's id column is called `post`, which the watcher does not
recognise, so posts were numbered by row and the scoring script matched none of them. Only the script was
fixed; the score below is from the results saved by that one run.

| | Round 1 (e201f28), words only | Round 2 (f528859), on the screen |
|---|---|---|
| Fake stories flagged | 2 of 10 | 4 of 10 |
| Fake stories called "Looks real" | 1 | 0 |
| Fake stories sent to a human | 1 | 1 |
| Fake stories with no call | 6 | 5 |
| Real posts carrying a flag | 2 of 20 | 2 of 20 |

Fake posts flagged in round 2: 8 of 19. Posts not checked: 17 of 39, and the screen says so.

The two real posts wrongly flagged are the hospital's own change of date and somebody passing it on.

Missed, and why:

- Exam date edited in the notice: the four posts did group, but name nobody and make no claim the risk words know, so they were not checked.
- Parcel phishing picture: checked on its own, and the scam wording was not recognised.
- Invented mayor quote on a card: not checked, because the claim is only in the picture.
- Old slope photo as today's disaster: sent to a human, not flagged.
- Banner added to a clip: checked, and the banner went unnoticed (the known price of `CLIP_MATCH`).
- Hindi kidnapping rumour: not checked, the risk words do not cover that phrase.

    npx next start -p 3220
    npx tsx scripts/score-screen.ts data/feeds/fresh-pictures data/feeds/fresh-pictures/key.csv http://localhost:3220

Note: after the score, `edgeLabel.ts` got a tighter limit for clips and the screen reads a clip's opening frame. The table is
for the code before that. Read again with the final code, as a regression check only, the feed gave the same totals.
