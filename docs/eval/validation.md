# Eval: validation feed (quillon)

Generated 2026-12-10T12:22:08.877Z by `npm run eval -- --feed validation`. Do not edit by hand.

Judge weights: trained on the seed feed (retraining on dev comes in R3). 716 items, 19 planted stories, 20 stories verified by the agents, 262 checks. Read 5 simulated minutes at a time.

## Items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All items | 716 | 288 | 84.6% | 30.6% | 3.7% | 23.9% |

### By media type

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| audio | 9 | 9 | n/a | 0.0% | n/a | 66.7% |
| forward | 102 | 79 | 100.0% | 29.1% | 0.0% | 28.4% |
| image | 88 | 68 | 100.0% | 16.2% | 0.0% | 52.3% |
| text | 485 | 106 | 71.9% | 38.7% | 4.2% | 14.6% |
| video | 32 | 26 | 100.0% | 50.0% | 0.0% | 59.4% |

### By platform

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| chirp | 346 | 121 | 84.4% | 31.4% | 3.1% | 22.5% |
| reel | 127 | 38 | 94.7% | 47.4% | 1.1% | 24.4% |
| relay | 243 | 129 | 80.0% | 24.8% | 7.0% | 25.5% |

### Recall by kind of fake

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ai_image | 21 | 21 | n/a | 0.0% | n/a | 100.0% |
| cloned_voice_note | 15 | 15 | n/a | 0.0% | n/a | 60.0% |
| coordinated_burst | 57 | 57 | 100.0% | 49.1% | n/a | 0.0% |
| cropped_overlaid_photo | 26 | 26 | n/a | 0.0% | n/a | 96.2% |
| date_edited_notice | 23 | 23 | n/a | 0.0% | n/a | 0.0% |
| edited_screenshot | 22 | 22 | n/a | 0.0% | n/a | 0.0% |
| fabricated_official_notice | 27 | 27 | n/a | 0.0% | n/a | 96.3% |
| face_swap_video | 18 | 18 | n/a | 0.0% | n/a | 100.0% |
| fake_expert_quote | 19 | 19 | n/a | 0.0% | n/a | 68.4% |
| lip_sync_video | 13 | 13 | 100.0% | 100.0% | n/a | 0.0% |
| manufactured_outrage | 30 | 30 | 100.0% | 100.0% | n/a | 0.0% |
| old_footage_new_caption | 17 | 17 | 100.0% | 100.0% | n/a | 0.0% |

### False alarms on hard real items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| blurry_real_photo | 19 | 0 | n/a | n/a | 0.0% | 0.0% |
| compressed_real_video | 14 | 0 | n/a | n/a | 0.0% | 92.9% |
| real_alarming_news | 29 | 0 | n/a | n/a | 0.0% | 0.0% |
| real_from_new_accounts | 15 | 0 | n/a | n/a | 0.0% | 0.0% |

### By augmentation

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| none | 686 | 258 | 83.2% | 30.6% | 3.7% | 22.6% |
| recompress | 14 | 14 | 100.0% | 21.4% | n/a | 64.3% |
| resize+recompress | 16 | 16 | 100.0% | 37.5% | n/a | 43.8% |

### Seen vs unseen templates and generators

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| no story | 260 | 0 | n/a | n/a | 0.0% | 12.3% |
| seen | 456 | 288 | 84.6% | 30.6% | 9.5% | 30.5% |

## Confusion (items)

| True \ called | Fake | Misleading | Needs a human | Looks real | Not in a verified story |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fake | 71 | 0 | 112 | 49 | 16 |
| Misleading | 0 | 17 | 0 | 23 | 0 |
| Real | 14 | 2 | 59 | 115 | 238 |

## Calibration

Expected calibration error over 462 items in verified stories: 25.0%.

| Probability | Items | Mean predicted | Actually fake or misleading |
| --- | ---: | ---: | ---: |
| 0.0–0.2 | 163 | 5.2% | 30.1% |
| 0.2–0.4 | 195 | 36.5% | 69.2% |
| 0.4–0.6 | 0 | n/a | n/a |
| 0.6–0.8 | 0 | n/a | n/a |
| 0.8–1.0 | 104 | 95.1% | 84.6% |

## Stories

| Story | Template | Truth | Called | Kind | p | Items gathered | Minutes to flag | Before first report |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| VAL-S01 | burst-water-poison | fake | Looks real | likely_authentic | 0.043 | 76.9% | 2 | yes |
| VAL-S02 | burst-transit-shutdown | fake | Fake | coordinated_campaign | 0.911 | 87.2% | 2 | yes |
| VAL-S03 | outrage-market-demolition | fake | Fake | coordinated_campaign | 0.988 | 100.0% | 2 | yes |
| VAL-S04 | fake-expert-quote | fake | Needs a human | unverified | 0.38 | 71.4% |  |  |
| VAL-S05 | fabricated-notice-schools | fake | Needs a human | unverified | 0.38 | 96.8% |  |  |
| VAL-S06 | edited-screenshot-power | fake | Looks real | likely_authentic | 0.043 | 92.3% |  |  |
| VAL-S07 | old-photo-flood | misleading | Misleading | missing_context | 0.976 | 100.0% | 6 | yes |
| VAL-S08 | crop-overlay-boats | fake | Needs a human | unverified | 0.38 | 92.6% |  |  |
| VAL-S09 | date-edited-notice | misleading | Looks real | likely_authentic | 0.258 | 100.0% |  |  |
| VAL-S10 | ai-image-animal | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| VAL-S11 | face-swap-council-head | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| VAL-S12 | cloned-voice-hospital | fake | Needs a human | unverified | 0.38 | 62.5% |  |  |
| VAL-S13 | lip-sync-transit-chief | fake | Fake | coordinated_campaign | 0.911 | 100.0% | 3 | yes |
| VAL-S14 | real-fair | real | Looks real | likely_authentic | 0.043 | 100.0% |  |  |
| VAL-S15 | real-maintenance | real | Looks real | likely_authentic | 0.043 | 100.0% | 47 |  |
| VAL-S16 | real-alarming-advisory | real | Looks real | likely_authentic | 0.043 | 100.0% | 0 |  |
| VAL-S17 | real-blurry-tram | real | Looks real | likely_authentic | 0.043 | 100.0% |  |  |
| VAL-S18 | real-compressed-regatta | real | Needs a human | unverified | 0.38 | 92.9% |  |  |
| VAL-S19 | real-new-accounts-tree | real | Looks real | likely_authentic | 0.149 | 93.3% |  |  |

Stories overall: precision 100.0%, recall 30.8%, false alarms on real stories 0.0%.

## Proactivity

5 of 13 fake or misleading stories flagged; 5 of 13 before anyone reported them. Median 2 minutes from first post to flag.

## Triage

Not built yet: the triage queue arrives in R3.

## Detector bench

Each signal over the final check of every verified story: how often it ran, and how often it pointed to false (strength 0.5 or more) on fake and on real stories.

| Signal | Ran | Not checked | Pointed false on fake stories | Pointed false on real stories |
| --- | ---: | ---: | ---: | ---: |
| claim_check/claim_extraction | 0 | 20 | 0 of 11 | 0 of 5 |
| claim_check/date_changed | 1 | 0 | 1 of 1 | 0 of 0 |
| claim_check/fact_check_match | 20 | 0 | 0 of 11 | 0 of 5 |
| coordination/account_age_cluster | 20 | 0 | 0 of 11 | 0 of 5 |
| coordination/burst_synchrony | 20 | 0 | 0 of 11 | 0 of 5 |
| coordination/co_sharing_communities | 20 | 0 | 0 of 11 | 0 of 5 |
| coordination/coordination_score | 20 | 0 | 2 of 11 | 0 of 5 |
| coordination/hop_speed | 20 | 0 | 0 of 11 | 0 of 5 |
| coordination/posting_time_entropy | 18 | 2 | 0 of 11 | 0 of 5 |
| coordination/templated_text | 20 | 0 | 0 of 11 | 0 of 5 |
| media_forensics/ai_image_detector | 0 | 11 | 0 of 7 | 0 of 4 |
| media_forensics/face_swap | 0 | 11 | 0 of 7 | 0 of 4 |
| provenance/archive_match | 11 | 0 | 1 of 7 | 0 of 4 |
| source_reputation/new_accounts | 20 | 0 | 1 of 11 | 1 of 5 |
| source_reputation/patient_zero | 20 | 0 | 0 of 11 | 0 of 5 |

## What could not be checked

- 15 × The audio <file> is not fingerprinted yet (voice checks come with the tool service).
