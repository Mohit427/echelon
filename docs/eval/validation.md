# Eval: validation feed (quillon)

Generated 2026-12-10T13:08:42.358Z by `npm run eval -- --feed validation`. Do not edit by hand.

Judge weights: judge-feed-dev-2026-12-10. 717 items, 19 planted stories, 22 stories verified by the agents, 258 checks. Read 5 simulated minutes at a time.

## Items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All items | 717 | 290 | 92.9% | 63.4% | 3.3% | 17.9% |

### By media type

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| audio | 11 | 11 | 100.0% | 54.5% | n/a | 0.0% |
| forward | 101 | 83 | 98.4% | 73.5% | 5.6% | 17.8% |
| image | 82 | 67 | 97.4% | 55.2% | 6.7% | 36.6% |
| text | 487 | 105 | 87.0% | 76.2% | 3.1% | 11.5% |
| video | 36 | 24 | n/a | 0.0% | 0.0% | 66.7% |

### By platform

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| chirp | 338 | 113 | 90.5% | 67.3% | 3.6% | 16.9% |
| reel | 140 | 43 | 92.3% | 27.9% | 1.0% | 25.7% |
| relay | 239 | 134 | 95.0% | 71.6% | 4.8% | 14.6% |

### Recall by kind of fake

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ai_image | 19 | 19 | n/a | 0.0% | n/a | 100.0% |
| cloned_voice_note | 20 | 20 | 100.0% | 55.0% | n/a | 0.0% |
| coordinated_burst | 57 | 57 | 100.0% | 100.0% | n/a | 0.0% |
| cropped_overlaid_photo | 26 | 26 | n/a | 0.0% | n/a | 96.2% |
| date_edited_notice | 23 | 23 | 100.0% | 100.0% | n/a | 0.0% |
| edited_screenshot | 22 | 22 | 100.0% | 90.9% | n/a | 0.0% |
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
| none | 682 | 255 | 92.0% | 63.5% | 3.3% | 16.9% |
| recompress | 19 | 19 | 100.0% | 52.6% | n/a | 47.4% |
| resize+recompress | 16 | 16 | 100.0% | 75.0% | n/a | 25.0% |

### Seen vs unseen templates and generators

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| no story | 260 | 0 | n/a | n/a | 0.0% | 12.3% |
| seen | 457 | 290 | 92.9% | 63.4% | 8.4% | 21.0% |

## Confusion (items)

| True \ called | Fake | Misleading | Needs a human | Looks real | Not in a verified story |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fake | 144 | 0 | 87 | 0 | 19 |
| Misleading | 0 | 40 | 0 | 0 | 0 |
| Real | 13 | 1 | 41 | 122 | 250 |

## Calibration

Expected calibration error over 427 items in verified stories: 8.6%.

| Probability | Items | Mean predicted | Actually fake or misleading |
| --- | ---: | ---: | ---: |
| 0.0–0.2 | 101 | 18.9% | 0.0% |
| 0.2–0.4 | 0 | n/a | n/a |
| 0.4–0.6 | 0 | n/a | n/a |
| 0.6–0.8 | 189 | 67.7% | 76.2% |
| 0.8–1.0 | 137 | 91.4% | 92.7% |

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

Not built yet: the triage queue arrives in R3.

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
| media_forensics/ai_image_detector | 21 | 10 | 0 of 24 | 0 of 7 |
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
