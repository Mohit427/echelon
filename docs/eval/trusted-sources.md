# Claims compared with Wikipedia, measured

`lib/server/trusted.ts` lets the text check say that a claim holds, and catch false ones no fact-checker has reviewed.
It reads Wikipedia, quotes the sentence that settles the claim, links the article version it read, and links the page
Wikipedia cites for it. Published fact-checks still run beside it.

## What stops a wrong "The claims check out"

1. The quoted words must be in the article word for word.
2. They must also be in the version from two days ago, so a fresh prank edit decides nothing.
3. Every number in the claim must be in the quoted passage.
4. A second, different model looks for anything the quote does not establish. If it finds something, or does not answer, there is no call.
5. Every claim in the post must be confirmed, not just one.
6. A link, a phone number, a request to act or a request to forward means Echelon does not vouch for the message, even when its facts are right.

News of the last hours is never called false only because an article has not heard of it.

## Scored on 31 Dec 2026 (`scripts/eval-claims.ts data/claims-eval/dev.json`)

These claims were seen while building, so read this table as optimistic.

| Claims | Number | Called true | Called false | Unproven |
| --- | ---: | ---: | ---: | ---: |
| True | 37 | 34 | 0 | 3 |
| Fake | 25 | 0 | 18 | 7 |
| A true event with one detail changed | 8 | 0 | 8 | 0 |
| A true fact used in a scam, or told as new | 2 | 0 | 1 | 1 |

Before this change none of the 37 true claims was confirmed and 16 of the 25 fakes were caught. Three changes came after
this run: the fact-check matcher tries again when its quota is short, breaking news is no longer called false (the one
in the last row was), and one scam phrase was narrowed.

On 1 Jan 2027, with those changes, 11 of these claims were run again: the misses and the claims the changes touch, not
the full table. Fakes: 3 of 6 caught (the blackout, the note with a GPS chip, the sharks). The Hindi version of the GPS
chip claim, caught on 31 Dec, was unproven this time, so a result can change between runs. True: 1 of 3 confirmed (UPI).
Both bait posts were unproven. Nothing was called true that should not be.

## Scored once on claims not seen before, 1 Jan 2027 (`data/claims-eval/fresh.json`)

Written before any result was seen, and used for no fix before this run. This is the table to quote.

| Claims | Number | Called true | Called false or misleading | Unproven |
| --- | ---: | ---: | ---: | ---: |
| True | 17 | 15 | 1 | 1 |
| Fake | 15 | 0 | 14 | 1 |
| A true event with one detail changed | 10 | 0 | 9 | 1 |
| A true fact used in a scam, or told as new | 3 | 0 | 1 | 2 |

- None of the 28 claims that are not plainly true was called true. With a set this small that does not show it can never happen.
- The mistake: "Manmohan Singh died in December 2024" was called misleading, because a fact-check of an old hospital
  photo of him matched. After this run a "misleading" rating on a claim that mentions a picture stopped counting
  for a post that mentions none. The table above is from before that fix, and the set is no longer unseen for it.
- Unproven: the Wayanad landslides (true), papaya leaf juice for dengue (fake), Atal Setu placed in Kolkata (altered).
- These are famous events and hoaxes. A local rumour or a new hoax will more often come back unproven.

## Limits

- English Wikipedia is the only source read. PIB, RBI and newspapers appear as the pages it cites, and are not searched or read.
- News younger than two days cannot be confirmed.
- A claim about who holds an office can be out of date for up to two days after a change.
- The free Gemini key allows 500 requests a day and 15 a minute on the main model. One check uses two of them, so about
  250 checks a day and 7 a minute. When it runs out the report says the comparison could not finish.
