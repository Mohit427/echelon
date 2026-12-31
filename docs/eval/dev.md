# Eval: dev feed (marrowick)

Generated 2026-12-25T06:44:08.204Z by `npm run eval -- --feed dev`. Do not edit by hand.

Judge weights: judge-feed-dev-2026-12-10. 700 items, 19 planted stories, 21 stories verified by the agents, 268 checks. Read 5 simulated minutes at a time.

## Items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All items | 700 | 282 | 100.0% | 68.4% | 0.0% | 16.6% |

### By media type

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| audio | 7 | 7 | 100.0% | 100.0% | n/a | 0.0% |
| forward | 94 | 73 | 100.0% | 79.5% | 0.0% | 9.6% |
| image | 85 | 64 | 100.0% | 78.1% | 0.0% | 16.5% |
| text | 478 | 112 | 100.0% | 69.6% | 0.0% | 14.0% |
| video | 36 | 26 | n/a | 0.0% | 0.0% | 72.2% |

### By platform

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| chirp | 331 | 108 | 100.0% | 67.6% | 0.0% | 17.8% |
| reel | 120 | 45 | 100.0% | 48.9% | 0.0% | 24.2% |
| relay | 249 | 129 | 100.0% | 76.0% | 0.0% | 11.2% |

### Recall by kind of fake

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ai_image | 17 | 17 | n/a | 0.0% | n/a | 100.0% |
| cloned_voice_note | 14 | 14 | 100.0% | 100.0% | n/a | 0.0% |
| coordinated_burst | 64 | 64 | 100.0% | 100.0% | n/a | 0.0% |
| cropped_overlaid_photo | 24 | 24 | 100.0% | 100.0% | n/a | 0.0% |
| date_edited_notice | 19 | 19 | n/a | 0.0% | n/a | 0.0% |
| edited_screenshot | 18 | 18 | 100.0% | 100.0% | n/a | 0.0% |
| fabricated_official_notice | 26 | 26 | 100.0% | 100.0% | n/a | 0.0% |
| face_swap_video | 17 | 17 | n/a | 0.0% | n/a | 100.0% |
| fake_expert_quote | 19 | 19 | n/a | 0.0% | n/a | 100.0% |
| lip_sync_video | 16 | 16 | n/a | 0.0% | n/a | 93.8% |
| manufactured_outrage | 27 | 27 | 100.0% | 100.0% | n/a | 0.0% |
| old_footage_new_caption | 21 | 21 | 100.0% | 95.2% | n/a | 0.0% |

### False alarms on hard real items

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| blurry_real_photo | 17 | 0 | n/a | n/a | 0.0% | 0.0% |
| compressed_real_video | 16 | 0 | n/a | n/a | 0.0% | 0.0% |
| real_alarming_news | 27 | 0 | n/a | n/a | 0.0% | 0.0% |
| real_from_new_accounts | 14 | 0 | n/a | n/a | 0.0% | 0.0% |

### By augmentation

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| none | 664 | 246 | 100.0% | 66.7% | 0.0% | 16.4% |
| recompress | 14 | 14 | 100.0% | 78.6% | n/a | 21.4% |
| resize+recompress | 22 | 22 | 100.0% | 81.8% | n/a | 18.2% |

### Seen vs unseen templates and generators

| Group | Items | Fake or misleading | Precision | Recall | False alarms on real | Abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| no story | 260 | 0 | n/a | n/a | 0.0% | 13.8% |
| seen | 440 | 282 | 100.0% | 68.4% | 0.0% | 18.2% |

## Confusion (items)

| True \ called | Fake | Misleading | Needs a human | Looks real | Not in a verified story |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fake | 173 | 0 | 68 | 0 | 1 |
| Misleading | 0 | 20 | 0 | 16 | 4 |
| Real | 0 | 0 | 48 | 127 | 243 |

## Calibration

Expected calibration error over 432 items in verified stories: 5.7%.

| Probability | Items | Mean predicted | Actually fake or misleading |
| --- | ---: | ---: | ---: |
| 0.0–0.2 | 123 | 18.8% | 13.0% |
| 0.2–0.4 | 0 | n/a | n/a |
| 0.4–0.6 | 0 | n/a | n/a |
| 0.6–0.8 | 156 | 69.3% | 69.2% |
| 0.8–1.0 | 153 | 88.6% | 100.0% |

## Stories

| Story | Template | Truth | Called | Kind | p | Items gathered | Minutes to flag | Before first report |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| DEV-S01 | burst-water-poison | fake | Fake | coordinated_campaign | 0.935 | 72.2% | 5 | yes |
| DEV-S02 | burst-transit-shutdown | fake | Fake | coordinated_campaign | 0.893 | 85.0% | 5 | yes |
| DEV-S03 | outrage-market-demolition | fake | Fake | coordinated_campaign | 0.92 | 100.0% | 6 | yes |
| DEV-S04 | fake-expert-quote | fake | Needs a human | unverified | 0.653 | 100.0% |  |  |
| DEV-S05 | fabricated-notice-schools | fake | Fake | false_claim | 0.766 | 100.0% | 84 | no |
| DEV-S06 | edited-screenshot-power | fake | Fake | manipulated_media | 0.867 | 100.0% | 27 | yes |
| DEV-S07 | old-photo-flood | misleading | Misleading | missing_context | 0.888 | 90.9% | 26 | yes |
| DEV-S08 | crop-overlay-boats | fake | Fake | manipulated_media | 0.809 | 100.0% | 34 | yes |
| DEV-S09 | date-edited-notice | misleading | Looks real | likely_authentic | 0.184 | 85.0% |  |  |
| DEV-S10 | ai-image-sighting | fake | Needs a human | unverified | 0.653 | 100.0% |  |  |
| DEV-S11 | face-swap-council-head | fake | Needs a human | unverified | 0.653 | 100.0% |  |  |
| DEV-S12 | cloned-voice-hospital | fake | Fake | false_claim | 0.766 | 100.0% | 57 | yes |
| DEV-S13 | lip-sync-transit-chief | fake | Needs a human | unverified | 0.742 | 93.8% |  |  |
| DEV-S14 | real-fair | real | Looks real | likely_authentic | 0.198 | 96.0% |  |  |
| DEV-S15 | real-maintenance | real | Looks real | likely_authentic | 0.184 | 100.0% |  |  |
| DEV-S16 | real-alarming-advisory | real | Looks real | likely_authentic | 0.184 | 59.3% |  |  |
| DEV-S17 | real-blurry-tram | real | Looks real | likely_authentic | 0.184 | 100.0% |  |  |
| DEV-S18 | real-compressed-regatta | real | Looks real | likely_authentic | 0.198 | 93.8% |  |  |
| DEV-S19 | real-new-accounts-tree | real | Looks real | likely_authentic | 0.184 | 100.0% |  |  |

Stories overall: precision 100.0%, recall 61.5%, false alarms on real stories 0.0%.

## Proactivity

8 of 13 fake or misleading stories flagged; 7 of 13 before anyone reported them. Median 26.5 minutes from first post to flag.

## Triage

Top 5 of the queue: 5 of 5 fake or misleading. Top 10: 10 of 10.

| # | Story | Lane | Priority | Posts | Why | Truth |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 1 | N-028 | Flagged | 0.542 | 26 | health harm, urgent wording; 94% likely misleading. | fake or misleading |
| 2 | N-046 | Flagged | 0.443 | 15 | health harm; 15 posts reaching about 136k followers. | fake or misleading |
| 3 | N-014 | Flagged | 0.402 | 20 | about a disaster, urgent wording; 89% likely misleading. | fake or misleading |
| 4 | N-029 | Flagged | 0.379 | 25 | about a disaster; 81% likely misleading. | fake or misleading |
| 5 | N-039 | Flagged | 0.337 | 35 | 92% likely misleading; 35 posts reaching about 114k followers. | fake or misleading |
| 6 | N-042 | Needs a human | 0.309 | 24 | health harm; 24 posts reaching about 149k followers. | fake or misleading |
| 7 | N-045 | Flagged | 0.294 | 21 | 87% likely misleading; 21 posts reaching about 31k followers. | fake or misleading |
| 8 | N-043 | Flagged | 0.277 | 34 | 89% likely misleading; public services, urgent wording. | fake or misleading |
| 9 | N-023 | Flagged | 0.266 | 31 | 31 posts reaching about 49k followers; 77% likely misleading. | fake or misleading |
| 10 | N-035 | Needs a human | 0.255 | 20 | about an election; 20 posts reaching about 12k followers. | fake or misleading |
| 11 | N-003 | Needs a human | 0.191 | 19 | 19 posts reaching about 11k followers; public services. | real |
| 12 | N-030 | Flagged | 0.188 | 6 | 87% likely misleading; public services. | fake or misleading |
| 13 | N-009 | Needs a human | 0.178 | 17 | 17 posts reaching about 6k followers; public services. | real |
| 14 | N-036 | Needs a human | 0.123 | 17 | 17 posts reaching about 11k followers; the checks disagree. | fake or misleading |
| 15 | N-017 | Needs a human | 0.115 | 19 | 19 posts reaching about 11k followers; the checks disagree. | fake or misleading |

## Detector bench

Each signal over the final check of every verified story: how often it ran, and how often it pointed to false (strength 0.5 or more) on fake and on real stories.

| Signal | Ran | Not checked | Pointed false on fake stories | Pointed false on real stories |
| --- | ---: | ---: | ---: | ---: |
| claim_check/claim_extraction | 0 | 21 | 0 of 13 | 0 of 5 |
| claim_check/contradiction | 11 | 0 | 5 of 7 | 0 of 4 |
| claim_check/fact_check_match | 21 | 0 | 0 of 13 | 0 of 5 |
| coordination/account_age_cluster | 21 | 0 | 0 of 13 | 0 of 5 |
| coordination/burst_synchrony | 21 | 0 | 0 of 13 | 0 of 5 |
| coordination/co_sharing_communities | 21 | 0 | 0 of 13 | 0 of 5 |
| coordination/coordination_score | 21 | 0 | 3 of 13 | 0 of 5 |
| coordination/hop_speed | 21 | 0 | 0 of 13 | 0 of 5 |
| coordination/posting_time_entropy | 20 | 1 | 0 of 13 | 0 of 5 |
| coordination/templated_text | 21 | 0 | 0 of 13 | 0 of 5 |
| media_forensics/ai_image_detector | 23 | 0 | 0 of 19 | 0 of 4 |
| media_forensics/face_swap | 0 | 13 | 0 of 9 | 0 of 4 |
| media_forensics/image_edit_lineage | 2 | 0 | 2 of 2 | 0 of 0 |
| media_forensics/image_text_changed | 1 | 0 | 1 of 1 | 0 of 0 |
| media_forensics/lip_sync | 0 | 3 | 0 of 2 | 0 of 1 |
| media_forensics/synthetic_voice | 0 | 1 | 0 of 1 | 0 of 0 |
| provenance/archive_match | 10 | 0 | 1 of 7 | 0 of 3 |
| provenance/c2pa | 23 | 0 | 0 of 19 | 0 of 4 |
| source_reputation/new_accounts | 21 | 0 | 3 of 13 | 1 of 5 |
| source_reputation/patient_zero | 21 | 0 | 0 of 13 | 0 of 5 |

## What could not be checked

- 13 × The audio <file> is not fingerprinted yet (voice checks come with the tool service).
