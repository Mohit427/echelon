# Eval: dev feed (marrowick)

Generated 2026-12-10T12:21:41.869Z by `npm run eval -- --feed dev`. Do not edit by hand.

Judge weights: trained on the seed feed (retraining on dev comes in R3). 702 items, 19 planted stories, 22 stories verified by the agents, 274 checks. Read 5 simulated minutes at a time.

## Items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All items | 702 | 282 | 92.5% | 39.4% | 2.1% | 25.4% |

### By media type

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| audio | 7 | 7 | n/a | 0.0% | n/a | 100.0% |
| forward | 100 | 80 | 100.0% | 40.0% | 0.0% | 35.0% |
| image | 83 | 62 | 100.0% | 17.7% | 0.0% | 25.3% |
| text | 484 | 115 | 88.3% | 59.1% | 2.4% | 18.0% |
| video | 28 | 18 | n/a | 0.0% | 0.0% | 100.0% |

### By platform

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| chirp | 335 | 108 | 88.7% | 43.5% | 2.6% | 23.0% |
| reel | 112 | 37 | 92.3% | 32.4% | 1.3% | 29.5% |
| relay | 255 | 137 | 96.3% | 38.0% | 1.7% | 26.7% |

### Recall by kind of fake

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ai_image | 17 | 17 | n/a | 0.0% | n/a | 100.0% |
| cloned_voice_note | 14 | 14 | n/a | 0.0% | n/a | 100.0% |
| coordinated_burst | 64 | 64 | 100.0% | 100.0% | n/a | 0.0% |
| cropped_overlaid_photo | 24 | 24 | n/a | 0.0% | n/a | 0.0% |
| date_edited_notice | 19 | 19 | n/a | 0.0% | n/a | 0.0% |
| edited_screenshot | 18 | 18 | n/a | 0.0% | n/a | 0.0% |
| fabricated_official_notice | 26 | 26 | n/a | 0.0% | n/a | 100.0% |
| face_swap_video | 15 | 15 | n/a | 0.0% | n/a | 100.0% |
| fake_expert_quote | 19 | 19 | n/a | 0.0% | n/a | 100.0% |
| lip_sync_video | 18 | 18 | n/a | 0.0% | n/a | 100.0% |
| manufactured_outrage | 27 | 27 | 100.0% | 100.0% | n/a | 0.0% |
| old_footage_new_caption | 21 | 21 | 100.0% | 95.2% | n/a | 0.0% |

### False alarms on hard real items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| blurry_real_photo | 17 | 0 | n/a | n/a | 0.0% | 0.0% |
| compressed_real_video | 16 | 0 | n/a | n/a | 0.0% | 93.8% |
| real_alarming_news | 27 | 0 | n/a | n/a | 0.0% | 0.0% |
| real_from_new_accounts | 14 | 0 | n/a | n/a | 0.0% | 0.0% |

### By augmentation

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| none | 673 | 253 | 92.1% | 41.5% | 2.1% | 25.3% |
| recompress | 11 | 11 | 100.0% | 9.1% | n/a | 45.5% |
| resize+recompress | 18 | 18 | 100.0% | 27.8% | n/a | 16.7% |

### Seen vs unseen templates and generators

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| no story | 260 | 0 | n/a | n/a | 0.0% | 13.8% |
| seen | 442 | 282 | 92.5% | 39.4% | 5.6% | 32.1% |

## Confusion (items)

| True \ called | Fake | Misleading | Needs a human | Looks real | Not in a verified story |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fake | 91 | 0 | 109 | 42 | 0 |
| Misleading | 0 | 20 | 0 | 16 | 4 |
| Real | 9 | 0 | 69 | 93 | 249 |

## Calibration

Expected calibration error over 448 items in verified stories: 20.4%.

| Probability | Items | Mean predicted | Actually fake or misleading |
| --- | ---: | ---: | ---: |
| 0.0–0.2 | 129 | 7.6% | 31.0% |
| 0.2–0.4 | 199 | 36.6% | 63.8% |
| 0.4–0.6 | 0 | n/a | n/a |
| 0.6–0.8 | 0 | n/a | n/a |
| 0.8–1.0 | 120 | 98.3% | 92.5% |

## Stories

| Story | Template | Truth | Called | Kind | p | Items gathered | Minutes to flag | Before first report |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| DEV-S01 | burst-water-poison | fake | Fake | coordinated_campaign | 0.988 | 72.2% | 5 | yes |
| DEV-S02 | burst-transit-shutdown | fake | Fake | coordinated_campaign | 0.987 | 85.0% | 5 | yes |
| DEV-S03 | outrage-market-demolition | fake | Fake | coordinated_campaign | 0.98 | 100.0% | 6 | yes |
| DEV-S04 | fake-expert-quote | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| DEV-S05 | fabricated-notice-schools | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| DEV-S06 | edited-screenshot-power | fake | Looks real | likely_authentic | 0.248 | 100.0% |  |  |
| DEV-S07 | old-photo-flood | misleading | Misleading | missing_context | 0.976 | 90.9% | 26 | yes |
| DEV-S08 | crop-overlay-boats | fake | Looks real | likely_authentic | 0.155 | 100.0% |  |  |
| DEV-S09 | date-edited-notice | misleading | Looks real | likely_authentic | 0.043 | 85.0% |  |  |
| DEV-S10 | ai-image-animal | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| DEV-S11 | face-swap-council-head | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| DEV-S12 | cloned-voice-hospital | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| DEV-S13 | lip-sync-transit-chief | fake | Needs a human | unverified | 0.38 | 100.0% |  |  |
| DEV-S14 | real-fair | real | Looks real | likely_authentic | 0.043 | 100.0% |  |  |
| DEV-S15 | real-maintenance | real | Looks real | likely_authentic | 0.043 | 68.2% |  |  |
| DEV-S16 | real-alarming-advisory | real | Looks real | likely_authentic | 0.043 | 59.3% |  |  |
| DEV-S17 | real-blurry-tram | real | Looks real | likely_authentic | 0.043 | 100.0% |  |  |
| DEV-S18 | real-compressed-regatta | real | Needs a human | unverified | 0.38 | 93.8% |  |  |
| DEV-S19 | real-new-accounts-tree | real | Looks real | likely_authentic | 0.149 | 100.0% |  |  |

Stories overall: precision 100.0%, recall 30.8%, false alarms on real stories 0.0%.

## Proactivity

4 of 13 fake or misleading stories flagged; 4 of 13 before anyone reported them. Median 5.5 minutes from first post to flag.

## Triage

Not built yet: the triage queue arrives in R3.

## Detector bench

Each signal over the final check of every verified story: how often it ran, and how often it pointed to false (strength 0.5 or more) on fake and on real stories.

| Signal | Ran | Not checked | Pointed false on fake stories | Pointed false on real stories |
| --- | ---: | ---: | ---: | ---: |
| claim_check/claim_extraction | 0 | 22 | 0 of 13 | 0 of 6 |
| claim_check/fact_check_match | 22 | 0 | 0 of 13 | 0 of 6 |
| coordination/account_age_cluster | 22 | 0 | 0 of 13 | 0 of 6 |
| coordination/burst_synchrony | 22 | 0 | 0 of 13 | 0 of 6 |
| coordination/co_sharing_communities | 22 | 0 | 0 of 13 | 0 of 6 |
| coordination/coordination_score | 22 | 0 | 3 of 13 | 0 of 6 |
| coordination/hop_speed | 22 | 0 | 0 of 13 | 0 of 6 |
| coordination/posting_time_entropy | 21 | 1 | 0 of 13 | 0 of 6 |
| coordination/templated_text | 22 | 0 | 0 of 13 | 0 of 6 |
| media_forensics/ai_image_detector | 0 | 11 | 0 of 7 | 0 of 4 |
| media_forensics/face_swap | 0 | 11 | 0 of 7 | 0 of 4 |
| media_forensics/image_edit_lineage | 2 | 0 | 2 of 2 | 0 of 0 |
| provenance/archive_match | 11 | 0 | 1 of 7 | 0 of 4 |
| source_reputation/new_accounts | 22 | 0 | 3 of 13 | 1 of 6 |
| source_reputation/patient_zero | 22 | 0 | 0 of 13 | 0 of 6 |

## What could not be checked

- 12 × The audio <file> is not fingerprinted yet (voice checks come with the tool service).
