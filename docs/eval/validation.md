# Eval: validation feed (quillon)

Generated 2026-12-11T02:10:04.088Z by `npm run eval -- --feed validation`. Do not edit by hand.

Judge weights: judge-feed-dev-2026-12-10. 717 items, 19 planted stories, 22 stories verified by the agents, 258 checks. Read 5 simulated minutes at a time.

## Items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All items | 717 | 290 | 95.3% | 63.1% | 2.1% | 17.9% |

### By media type

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| audio | 11 | 11 | 100.0% | 54.5% | n/a | 0.0% |
| forward | 101 | 83 | 98.4% | 72.3% | 5.6% | 17.8% |
| image | 82 | 67 | 100.0% | 55.2% | 0.0% | 36.6% |
| text | 487 | 105 | 90.9% | 76.2% | 2.1% | 11.5% |
| video | 36 | 24 | n/a | 0.0% | 0.0% | 66.7% |

### By platform

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| chirp | 338 | 113 | 96.2% | 67.3% | 1.3% | 16.9% |
| reel | 140 | 43 | 92.3% | 27.9% | 1.0% | 25.7% |
| relay | 239 | 134 | 95.0% | 70.9% | 4.8% | 14.6% |

### Recall by kind of fake

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ai_image | 19 | 19 | n/a | 0.0% | n/a | 100.0% |
| cloned_voice_note | 20 | 20 | 100.0% | 55.0% | n/a | 0.0% |
| coordinated_burst | 57 | 57 | 100.0% | 100.0% | n/a | 0.0% |
| cropped_overlaid_photo | 26 | 26 | n/a | 0.0% | n/a | 96.2% |
| date_edited_notice | 23 | 23 | 100.0% | 100.0% | n/a | 0.0% |
| edited_screenshot | 22 | 22 | 100.0% | 86.4% | n/a | 0.0% |
| fabricated_official_notice | 27 | 27 | 100.0% | 96.3% | n/a | 0.0% |
| face_swap_video | 14 | 14 | n/a | 0.0% | n/a | 100.0% |
| fake_expert_quote | 19 | 19 | n/a | 0.0% | n/a | 68.4% |
| lip_sync_video | 16 | 16 | n/a | 0.0% | n/a | 100.0% |
| manufactured_outrage | 30 | 30 | 100.0% | 100.0% | n/a | 0.0% |
| old_footage_new_caption | 17 | 17 | 100.0% | 100.0% | n/a | 0.0% |

### False alarms on hard real items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| blurry_real_photo | 18 | 0 | n/a | n/a | 0.0% | 0.0% |
| compressed_real_video | 16 | 0 | n/a | n/a | 0.0% | 0.0% |
| real_alarming_news | 29 | 0 | 0.0% | n/a | 31.0% | 0.0% |
| real_from_new_accounts | 15 | 0 | n/a | n/a | 0.0% | 0.0% |

### By augmentation

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| none | 682 | 255 | 94.7% | 63.5% | 2.1% | 16.9% |
| recompress | 19 | 19 | 100.0% | 52.6% | n/a | 47.4% |
| resize+recompress | 16 | 16 | 100.0% | 68.8% | n/a | 25.0% |

### Seen vs unseen templates and generators

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| no story | 260 | 0 | n/a | n/a | 0.0% | 12.3% |
| seen | 457 | 290 | 95.3% | 63.1% | 5.4% | 21.0% |

## Confusion (items)

| True \ called | Fake | Misleading | Needs a human | Looks real | Not in a verified story |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fake | 143 | 0 | 87 | 1 | 19 |
| Misleading | 0 | 40 | 0 | 0 | 0 |
| Real | 9 | 0 | 41 | 127 | 250 |

## Calibration

Expected calibration error over 421 items in verified stories: 9.5%.

| Probability | Items | Mean predicted | Actually fake or misleading |
| --- | ---: | ---: | ---: |
| 0.0–0.2 | 101 | 18.9% | 0.0% |
| 0.2–0.4 | 0 | n/a | n/a |
| 0.4–0.6 | 0 | n/a | n/a |
| 0.6–0.8 | 184 | 67.8% | 77.7% |
| 0.8–1.0 | 136 | 91.4% | 93.4% |

## Stories

| Story | Template | Truth | Called | Kind | p | Items gathered | Minutes to flag | Before first report |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| VAL-S01 | burst-water-poison | fake | Fake | coordinated_campaign | 0.905 | 74.4% | 2 | yes |
| VAL-S02 | burst-transit-shutdown | fake | Fake | coordinated_campaign | 0.907 | 87.2% | 2 | yes |
| VAL-S03 | outrage-market-demolition | fake | Fake | coordinated_campaign | 0.933 | 100.0% | 2 | yes |
| VAL-S04 | fake-expert-quote | fake | Needs a human | unverified | 0.653 | 71.4% |  |  |
| VAL-S05 | fabricated-notice-schools | fake | Fake | false_claim | 0.766 | 96.8% | 80 | no |
| VAL-S06 | edited-screenshot-power | fake | Fake | manipulated_media | 0.674 | 92.3% | 35 | yes |
| VAL-S07 | old-photo-flood | misleading | Misleading | missing_context | 0.888 | 100.0% | 6 | yes |
| VAL-S08 | crop-overlay-boats | fake | Needs a human | unverified | 0.653 | 92.6% |  |  |
| VAL-S09 | date-edited-notice | misleading | Misleading | missing_context | 0.93 | 100.0% | 24 | yes |
| VAL-S10 | ai-image-sighting | fake | Needs a human | unverified | 0.653 | 90.5% |  |  |
| VAL-S11 | face-swap-council-head | fake | Needs a human | unverified | 0.653 | 100.0% |  |  |
| VAL-S12 | cloned-voice-hospital | fake | Fake | false_claim | 0.766 | 57.1% | 43 | yes |
| VAL-S13 | lip-sync-transit-chief | fake | Needs a human | unverified | 0.653 | 100.0% |  |  |
| VAL-S14 | real-fair | real | Looks real | likely_authentic | 0.198 | 80.0% |  |  |
| VAL-S15 | real-maintenance | real | Looks real | likely_authentic | 0.184 | 77.8% |  |  |
| VAL-S16 | real-alarming-advisory | real | Looks real | likely_authentic | 0.184 | 69.0% |  |  |
| VAL-S17 | real-blurry-tram | real | Looks real | likely_authentic | 0.184 | 94.4% |  |  |
| VAL-S18 | real-compressed-regatta | real | Looks real | likely_authentic | 0.198 | 100.0% |  |  |
| VAL-S19 | real-new-accounts-tree | real | Looks real | likely_authentic | 0.184 | 86.7% |  |  |

Stories overall: precision 100.0%, recall 61.5%, false alarms on real stories 0.0%.

## Proactivity

8 of 13 fake or misleading stories flagged; 7 of 13 before anyone reported them. Median 15 minutes from first post to flag.

## Triage

Top 5 of the queue: 5 of 5 fake or misleading. Top 10: 10 of 10.

| # | Story | Lane | Priority | Posts | Why | Truth |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 1 | N-049 | Flagged | 0.45 | 12 | health harm; 12 posts reaching about 166k followers. | fake or misleading |
| 2 | N-037 | Flagged | 0.424 | 38 | health harm, urgent wording; 91% likely misleading. | fake or misleading |
| 3 | N-035 | Flagged | 0.402 | 19 | about a disaster; 89% likely misleading. | fake or misleading |
| 4 | N-025 | Flagged | 0.36 | 38 | 93% likely misleading; 38 posts reaching about 148k followers. | fake or misleading |
| 5 | N-019 | Flagged | 0.331 | 24 | 93% likely misleading; 24 posts reaching about 107k followers. | fake or misleading |
| 6 | N-009 | Needs a human | 0.312 | 15 | health harm; 15 posts reaching about 169k followers. | fake or misleading |
| 7 | N-011 | Flagged | 0.288 | 34 | 91% likely misleading; public services, urgent wording. | fake or misleading |
| 8 | N-031 | Flagged | 0.273 | 30 | 30 posts reaching about 70k followers; 77% likely misleading. | fake or misleading |
| 9 | N-046 | Needs a human | 0.264 | 25 | about a disaster; 25 posts reaching about 18k followers. | fake or misleading |
| 10 | N-028 | Flagged | 0.254 | 24 | 24 posts reaching about 109k followers; 67% likely misleading. | fake or misleading |
| 11 | N-033 | Needs a human | 0.238 | 16 | about an election; 16 posts reaching about 6k followers. | fake or misleading |
| 12 | N-040 | Needs a human | 0.154 | 3 | public services; 3 posts reaching about 3k followers. | real |
| 13 | N-044 | Needs a human | 0.137 | 4 | public services; the checks disagree. | real |
| 14 | N-050 | Needs a human | 0.123 | 14 | 14 posts reaching about 9k followers; the checks disagree. | fake or misleading |
| 15 | N-042 | Needs a human | 0.121 | 19 | 19 posts reaching about 13k followers; the checks disagree. | fake or misleading |
| 16 | N-022 | Needs a human | 0.114 | 13 | 13 posts reaching about 8k followers; the checks disagree. | real |
| 17 | N-007 | Needs a human | 0.111 | 19 | 19 posts reaching about 11k followers; the checks disagree. | real |

## Detector bench

Each signal over the final check of every verified story: how often it ran, and how often it pointed to false (strength 0.5 or more) on fake and on real stories.

| Signal | Ran | Not checked | Pointed false on fake stories | Pointed false on real stories |
| --- | ---: | ---: | ---: | ---: |
| claim_check/claim_extraction | 0 | 22 | 0 of 13 | 0 of 5 |
| claim_check/contradiction | 11 | 0 | 5 of 7 | 0 of 4 |
| claim_check/date_changed | 1 | 0 | 1 of 1 | 0 of 0 |
| claim_check/fact_check_match | 22 | 0 | 0 of 13 | 0 of 5 |
| coordination/account_age_cluster | 22 | 0 | 0 of 13 | 0 of 5 |
| coordination/burst_synchrony | 22 | 0 | 0 of 13 | 0 of 5 |
| coordination/co_sharing_communities | 22 | 0 | 0 of 13 | 0 of 5 |
| coordination/coordination_score | 22 | 0 | 3 of 13 | 0 of 5 |
| coordination/hop_speed | 22 | 0 | 0 of 13 | 0 of 5 |
| coordination/posting_time_entropy | 20 | 2 | 0 of 13 | 0 of 5 |
| coordination/templated_text | 22 | 0 | 0 of 13 | 0 of 5 |
| media_forensics/ai_image_detector | 21 | 0 | 0 of 17 | 0 of 4 |
| media_forensics/face_swap | 0 | 13 | 0 of 9 | 0 of 4 |
| media_forensics/image_text_changed | 1 | 0 | 1 of 1 | 0 of 0 |
| media_forensics/lip_sync | 0 | 3 | 0 of 2 | 0 of 1 |
| media_forensics/synthetic_voice | 0 | 1 | 0 of 1 | 0 of 0 |
| provenance/archive_match | 10 | 0 | 1 of 7 | 0 of 3 |
| provenance/c2pa | 21 | 0 | 0 of 17 | 0 of 4 |
| source_reputation/new_accounts | 22 | 0 | 3 of 13 | 1 of 5 |
| source_reputation/patient_zero | 22 | 0 | 0 of 13 | 0 of 5 |

## What could not be checked

- 17 × The audio <file> is not fingerprinted yet (voice checks come with the tool service).
