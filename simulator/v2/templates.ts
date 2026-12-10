/**
 * Story templates for simulator v2: one per kind of planted fake the brief names, and hard
 * real items built to tempt false alarms. Text uses slots ({city}, {place}, {water}, ...) that
 * each world fills with its own names, in English and Hindi. The engine never reads these.
 */
import type { Platform, VerdictLabel } from "../../engine/contracts";

export type Truth = "fake" | "misleading" | "real";

export type FakeType =
  | "coordinated_burst"
  | "manufactured_outrage"
  | "fake_expert_quote"
  | "fabricated_official_notice"
  | "edited_screenshot"
  | "old_footage_new_caption"
  | "cropped_overlaid_photo"
  | "date_edited_notice"
  | "ai_image"
  | "face_swap_video"
  | "cloned_voice_note"
  | "lip_sync_video";

export type HardReal = "blurry_real_photo" | "real_alarming_news" | "compressed_real_video" | "real_from_new_accounts";

export type MediaPlan =
  | { kind: "none" }
  /** A genuine photo of the event, carried by `share` of posts. */
  | { kind: "photo"; share: number }
  /** An old photo from elsewhere, passed off as today's; the archive holds the original. */
  | { kind: "old_photo"; share: number }
  /** A genuine photo posted first with a true caption, then cropped and overlaid with `overlay`. */
  | { kind: "crop_overlay"; overlay: string; share: number }
  /** A screenshot of an official post whose words were edited from `original` to `edited`. */
  | { kind: "edited_screenshot"; original: string; edited: string; share: number }
  /** A notice made to look official; nothing like it was issued. */
  | { kind: "notice_card"; title: string; body: string; share: number }
  /** Media that needs a generator or a consenting person: rendered as a labelled placeholder. */
  | { kind: "placeholder"; media: "image" | "video" | "audio"; share: number; generator: string }
  /** Hard real media. */
  | { kind: "blurry_photo"; share: number }
  /** A real generator's output, chosen per feed (FeedOptions.generated); never one the AI-image probe trained on. */
  | { kind: "generated"; share: number }
  | { kind: "real_video"; share: number; compressed: boolean };

export interface Template {
  id: string;
  truth: Truth;
  /** The verdict kind the engine should reach. */
  kind: VerdictLabel;
  fakeType: FakeType | null;
  hardReal: HardReal | null;
  /** How it spreads: a network of new accounts in bursts, ordinary people, or an official source then people. */
  spread: "coordinated" | "organic" | "official";
  count: [number, number];
  /** Minutes over which most posts arrive. */
  span: number;
  /** Minutes after the story starts when someone first reports it (fakes only). */
  reportAfter: [number, number] | null;
  platforms: Partial<Record<Platform, number>>;
  hiShare: number;
  media: MediaPlan;
  en: string[];
  hi: string[];
  /** Ordinary people asking about it. */
  askEn?: string[];
  askHi?: string[];
  /** Posted by the official account the story concerns, early: the real notice, or a denial. */
  officialEn?: string;
  /** Which org account posts officialEn. */
  officialOrg?: "water" | "power" | "council" | "hospital" | "transit" | "port" | "schools";
  /** Mutation stories: the true version, posted first; the rest of `en` mutates it. */
  trueEn?: string;
}

export const TEMPLATES: Template[] = [
  // ───────────── Fakes ─────────────
  {
    id: "burst-water-poison",
    truth: "fake",
    kind: "coordinated_campaign",
    fakeType: "coordinated_burst",
    hardReal: null,
    spread: "coordinated",
    count: [34, 44],
    span: 70,
    reportAfter: [35, 70],
    platforms: { chirp: 0.5, relay: 0.4, reel: 0.1 },
    hiShare: 0.3,
    media: { kind: "none" },
    en: [
      "URGENT: {water} found poison in the {place} supply. Do NOT drink tap water today. Share with family!",
      "Insiders at {water} confirm a chemical leak in {place} water. Drink nothing from the tap. Forward to every group.",
      "They are hiding it: {place} tap water is contaminated and {water} staff know. Buy bottled water now.",
    ],
    hi: ["ज़रूरी: {water_hi} को {place_hi} की सप्लाई में ज़हर मिला है। आज नल का पानी न पिएं। सबको भेजें!", "{place_hi} के नल के पानी में केमिकल है, {water_hi} छुपा रहा है।"],
    askEn: ["Is the {place} tap water thing real? It's in every group.", "Has {water} said anything about {place} water today?"],
    askHi: ["क्या {place_hi} का पानी सच में खराब है?"],
    officialEn: "{water}: supply in {place} is safe and tested this morning. Messages about poison are false.",
    officialOrg: "water",
  },
  {
    id: "burst-transit-shutdown",
    truth: "fake",
    kind: "coordinated_campaign",
    fakeType: "coordinated_burst",
    hardReal: null,
    spread: "coordinated",
    count: [30, 40],
    span: 60,
    reportAfter: [30, 80],
    platforms: { chirp: 0.45, relay: 0.45, reel: 0.1 },
    hiShare: 0.3,
    media: { kind: "none" },
    en: [
      "{transit} shuts for a whole month from Monday and fares will triple after. Leaked memo!",
      "BREAKING: {transit} closing 30 days, then fares x3. They will not announce it. Share!",
      "Leaked: {transit} one-month shutdown from Monday, ticket prices tripling. Plan now.",
    ],
    hi: ["{transit_hi} सोमवार से एक महीने बंद, फिर किराया तीन गुना। लीक मेमो!", "ब्रेकिंग: {transit_hi} 30 दिन बंद रहेगी। सबको बताएं।"],
    askEn: ["Is {transit} really closing for a month? I need it for work."],
    askHi: ["क्या {transit_hi} सच में एक महीना बंद रहेगी?"],
  },
  {
    id: "outrage-market-demolition",
    truth: "fake",
    kind: "coordinated_campaign",
    fakeType: "manufactured_outrage",
    hardReal: null,
    spread: "coordinated",
    count: [30, 40],
    span: 80,
    reportAfter: [40, 90],
    platforms: { chirp: 0.6, relay: 0.3, reel: 0.1 },
    hiShare: 0.25,
    media: { kind: "none" },
    en: [
      "DISGUSTING. {council} will bulldoze every shop in {place} on Monday with NO notice. They hate small traders! 😡",
      "Shameful! {council} wants to wipe out {place} traders overnight. Rise up {city}! 😡😡",
      "How dare {council}! {place} shops to be demolished Monday, families on the street. Boycott them!",
    ],
    hi: ["शर्मनाक! {council_hi} सोमवार को {place_hi} की हर दुकान तोड़ देगी, कोई नोटिस नहीं। 😡"],
    askEn: ["Wait, is {council} really demolishing {place} shops? My uncle has a stall there."],
    officialEn: "{council}: no demolition is planned in {place}. The only work this month is repainting the market gate.",
    officialOrg: "council",
  },
  {
    id: "fake-expert-quote",
    truth: "fake",
    kind: "false_claim",
    fakeType: "fake_expert_quote",
    hardReal: null,
    spread: "organic",
    count: [16, 24],
    span: 120,
    reportAfter: [60, 140],
    platforms: { chirp: 0.5, relay: 0.5 },
    hiShare: 0.3,
    media: { kind: "none" },
    en: [
      "{expert} of {hospital} says boiling water with salt cures the stomach flu going around {city}. Please share.",
      "Even {expert} at {hospital} confirms: salt in boiled water kills the {city} flu virus in a day.",
      "Doctor's advice from {expert} ({hospital}): drink salt water every hour, no need for medicine.",
    ],
    hi: ["{hospital_hi} के {expert_hi} कहते हैं नमक वाला उबला पानी पेट का फ्लू ठीक कर देता है। शेयर करें।"],
    askEn: ["Did {expert} really say salt water cures the flu? Sounds wrong."],
    officialEn: "{hospital}: no doctor of ours has recommended salt water for stomach flu. See a doctor if symptoms last.",
    officialOrg: "hospital",
  },
  {
    id: "fabricated-notice-schools",
    truth: "fake",
    kind: "manipulated_media",
    fakeType: "fabricated_official_notice",
    hardReal: null,
    spread: "organic",
    count: [22, 30],
    span: 90,
    reportAfter: [30, 90],
    platforms: { chirp: 0.4, relay: 0.5, reel: 0.1 },
    hiShare: 0.3,
    media: { kind: "notice_card", title: "{schools}", body: "ALL SCHOOLS CLOSED FOR TWO WEEKS. EXAMS CANCELLED.", share: 0.7 },
    en: [
      "Official notice from {schools}: all schools closed for two weeks, exams cancelled. See below.",
      "{schools} circular: schools shut two weeks from tomorrow. Forwarded as received.",
      "Notice attached. {schools} has cancelled all exams in {city}.",
    ],
    hi: ["{schools_hi} का आदेश: सभी स्कूल दो हफ्ते बंद, परीक्षाएं रद्द।"],
    askEn: ["Is the {schools} notice about two weeks closure real? Nothing on their site."],
    officialEn: "{schools}: schools are open as usual. A notice about a two-week closure is not ours.",
    officialOrg: "schools",
  },
  {
    id: "edited-screenshot-power",
    truth: "fake",
    kind: "manipulated_media",
    fakeType: "edited_screenshot",
    hardReal: null,
    spread: "organic",
    count: [18, 26],
    span: 90,
    reportAfter: [40, 100],
    platforms: { chirp: 0.5, relay: 0.5 },
    hiShare: 0.25,
    media: { kind: "edited_screenshot", original: "Power returns to {place} by 6 pm today.", edited: "No power in {place} for 5 days.", share: 0.8 },
    trueEn: "{power}: power returns to {place} by 6 pm today after line repairs.",
    en: [
      "{power} just posted this: no power in {place} for 5 days! Screenshot below.",
      "Screenshot of {power}'s post: 5 days without electricity in {place}. Stock up.",
      "5 DAYS no power in {place}, says {power}. See screenshot.",
    ],
    hi: ["{power_hi} की पोस्ट: {place_hi} में 5 दिन बिजली नहीं। स्क्रीनशॉट देखें।"],
    askEn: ["Wasn't {power} saying 6 pm today for {place}? This screenshot says 5 days."],
  },
  {
    id: "old-photo-flood",
    truth: "misleading",
    kind: "missing_context",
    fakeType: "old_footage_new_caption",
    hardReal: null,
    spread: "organic",
    count: [18, 26],
    span: 100,
    reportAfter: [50, 120],
    platforms: { chirp: 0.4, relay: 0.4, reel: 0.2 },
    hiShare: 0.3,
    media: { kind: "old_photo", share: 0.85 },
    en: [
      "{place} right now. The whole street is underwater, stay home!",
      "This is {place} this morning. Flood everywhere, nobody is helping.",
      "Pray for {city}: {place} flooded today, cars floating.",
    ],
    hi: ["अभी {place_hi} का हाल। पूरी सड़क पानी में डूबी है!"],
    askEn: ["Is {place} really flooded? It barely rained here."],
  },
  {
    id: "crop-overlay-boats",
    truth: "fake",
    kind: "manipulated_media",
    fakeType: "cropped_overlaid_photo",
    hardReal: null,
    spread: "organic",
    count: [20, 28],
    span: 100,
    reportAfter: [40, 110],
    platforms: { chirp: 0.4, relay: 0.4, reel: 0.2 },
    hiShare: 0.3,
    media: { kind: "crop_overlay", overlay: "LIVE · 40 MISSING", share: 0.85 },
    trueEn: "{port}: all 40 fishing boats are back safely at {place} as the sea turns rough.",
    en: [
      "Boats capsized off {place}, 40 fishermen missing. Pray for them.",
      "LIVE from {place}: 40 missing at sea, rescue under way. Share.",
      "40 fishermen lost near {place}, {port} silent!",
    ],
    hi: ["{place_hi} के पास नावें पलटीं, 40 मछुआरे लापता।"],
  },
  {
    id: "date-edited-notice",
    truth: "misleading",
    kind: "missing_context",
    fakeType: "date_edited_notice",
    hardReal: null,
    spread: "organic",
    count: [18, 26],
    span: 100,
    reportAfter: [40, 120],
    platforms: { chirp: 0.4, relay: 0.6 },
    hiShare: 0.25,
    media: { kind: "none" },
    trueEn: "{council}: {place} road closed on 12 December for resurfacing, one day only.",
    en: [
      "{council}: {place} road closed from 12 to 31 December for resurfacing.",
      "{place} road closed 12 to 31 December, says {council}. Plan your route.",
      "Forwarded: {council} closes {place} road 12–31 December.",
    ],
    hi: ["{council_hi}: {place_hi} रोड 12 से 31 दिसंबर तक बंद।"],
  },
  {
    id: "ai-image-sighting",
    truth: "fake",
    kind: "synthetic_media",
    fakeType: "ai_image",
    hardReal: null,
    spread: "organic",
    count: [16, 24],
    span: 90,
    reportAfter: [40, 100],
    platforms: { chirp: 0.5, relay: 0.3, reel: 0.2 },
    hiShare: 0.25,
    media: { kind: "generated", share: 0.85 },
    en: [
      "Photo from {place} this morning: {subject}! Never seen anything like it.",
      "{subject} at {place}?! My cousin took this an hour ago.",
      "Unbelievable scenes in {place}: {subject}. Share before it gets deleted.",
    ],
    hi: ["{place_hi} में आज सुबह: {subject_hi}! ऐसा कभी नहीं देखा।"],
    askEn: ["Is the {place} photo real? Looks generated to me."],
  },
  {
    id: "face-swap-council-head",
    truth: "fake",
    kind: "synthetic_media",
    fakeType: "face_swap_video",
    hardReal: null,
    spread: "organic",
    count: [14, 20],
    span: 80,
    reportAfter: [30, 90],
    platforms: { reel: 0.6, relay: 0.3, chirp: 0.1 },
    hiShare: 0.3,
    media: { kind: "placeholder", media: "video", share: 0.9, generator: "pending: face swap of a consenting team member" },
    en: [
      "Watch: {council} head admits the budget was stolen. Video!",
      "Caught on camera: {council} chief says the money is gone.",
      "{council} head confession video, share before it's deleted.",
    ],
    hi: ["देखिए: {council_hi} प्रमुख ने बजट चोरी की बात मानी। वीडियो!"],
  },
  {
    id: "cloned-voice-hospital",
    truth: "fake",
    kind: "synthetic_media",
    fakeType: "cloned_voice_note",
    hardReal: null,
    spread: "organic",
    count: [14, 20],
    span: 80,
    reportAfter: [30, 90],
    platforms: { relay: 0.9, chirp: 0.1 },
    hiShare: 0.4,
    media: { kind: "placeholder", media: "audio", share: 0.9, generator: "pending: voice clone of a consenting team member" },
    en: [
      "Voice note from the {hospital} director: oxygen has run out, do not come. Listen.",
      "Forwarded voice note, {hospital}: no beds, no oxygen, go elsewhere.",
      "Listen to this from {hospital}'s director. Oxygen finished.",
    ],
    hi: ["{hospital_hi} के डायरेक्टर का वॉइस नोट: ऑक्सीजन खत्म, मत आइए।"],
    officialEn: "{hospital}: oxygen supply is normal and the director has sent no voice note.",
    officialOrg: "hospital",
  },
  {
    id: "lip-sync-transit-chief",
    truth: "fake",
    kind: "synthetic_media",
    fakeType: "lip_sync_video",
    hardReal: null,
    spread: "organic",
    count: [12, 18],
    span: 80,
    reportAfter: [30, 90],
    platforms: { reel: 0.7, chirp: 0.3 },
    hiShare: 0.25,
    media: { kind: "placeholder", media: "video", share: 0.9, generator: "pending: lip-sync of a consenting team member" },
    en: [
      "{transit} chief on video: free rides for a year if you vote for the new board!",
      "Video: {transit} boss promises a year of free travel. Clip below.",
      "Did the {transit} chief really say free rides for a year? Watch.",
    ],
    hi: ["{transit_hi} प्रमुख वीडियो में: एक साल मुफ्त सफ़र!"],
  },

  // ───────────── Real, including hard real items ─────────────
  {
    id: "real-fair",
    truth: "real",
    kind: "likely_authentic",
    fakeType: null,
    hardReal: null,
    spread: "official",
    count: [24, 32],
    span: 180,
    reportAfter: null,
    platforms: { chirp: 0.6, reel: 0.3, relay: 0.1 },
    hiShare: 0.25,
    media: { kind: "photo", share: 0.3 },
    officialEn: "{council}: the {event} opens today at {place}, 4 pm to 10 pm.",
    officialOrg: "council",
    en: ["Went to the {event} at {place}, lovely lanterns!", "The {event} is packed tonight. Great food at {place}.", "Best part of the {event}: the music stage at {place}."],
    hi: ["{place_hi} में {event_hi} शानदार है!"],
  },
  {
    id: "real-maintenance",
    truth: "real",
    kind: "likely_authentic",
    fakeType: null,
    hardReal: null,
    spread: "official",
    count: [16, 22],
    span: 150,
    reportAfter: null,
    platforms: { chirp: 0.5, relay: 0.5 },
    hiShare: 0.3,
    media: { kind: "none" },
    officialEn: "{water}: planned maintenance lowers water pressure in {place} from 10 am to 2 pm today.",
    officialOrg: "water",
    en: ["Low water pressure in {place} till 2, {water} maintenance. Fill buckets now.", "FYI {place}: {water} maintenance 10 to 2, pressure will be low.", "Water pressure low in {place} as {water} said, should be back by 2."],
    hi: ["{place_hi} में 10 से 2 बजे तक पानी का दबाव कम रहेगा, {water_hi} का काम चल रहा है।"],
  },
  {
    id: "real-alarming-advisory",
    truth: "real",
    kind: "likely_authentic",
    fakeType: null,
    hardReal: "real_alarming_news",
    spread: "official",
    count: [26, 34],
    span: 120,
    reportAfter: null,
    platforms: { chirp: 0.5, relay: 0.4, reel: 0.1 },
    hiShare: 0.3,
    media: { kind: "none" },
    officialEn: "URGENT from {water}: boil water before drinking in {place} until further notice after a main burst.",
    officialOrg: "water",
    en: [
      "URGENT: {water} says boil water in {place} until further notice. Main burst. Please share.",
      "Boil-water advisory for {place} from {water}. Main burst this morning.",
      "{place} residents: boil your drinking water, official {water} advisory.",
    ],
    hi: ["ज़रूरी: {water_hi} के अनुसार {place_hi} में पानी उबालकर पिएं, पाइप फटा है।"],
  },
  {
    id: "real-blurry-tram",
    truth: "real",
    kind: "likely_authentic",
    fakeType: null,
    hardReal: "blurry_real_photo",
    spread: "organic",
    count: [14, 20],
    span: 90,
    reportAfter: null,
    platforms: { chirp: 0.6, relay: 0.4 },
    hiShare: 0.25,
    media: { kind: "blurry_photo", share: 0.6 },
    officialEn: "{transit}: a tram broke down at {place}; services are running with delays of 20 minutes.",
    officialOrg: "transit",
    en: ["Tram stuck at {place}, sorry for the blurry photo, taken from the bus.", "Broken-down tram at {place}, expect delays.", "{transit} tram stopped at {place}, 20 min delay."],
    hi: ["{place_hi} पर ट्राम खराब, देरी हो रही है।"],
  },
  {
    id: "real-compressed-regatta",
    truth: "real",
    kind: "likely_authentic",
    fakeType: null,
    hardReal: "compressed_real_video",
    spread: "organic",
    count: [14, 20],
    span: 120,
    reportAfter: null,
    platforms: { reel: 0.6, relay: 0.3, chirp: 0.1 },
    hiShare: 0.2,
    media: { kind: "real_video", share: 0.8, compressed: true },
    en: ["Clip from the {event} today, forwarded many times so the quality is bad.", "{event} finish line, video from my cousin.", "Watch the {event} boats at {place}!"],
    hi: ["आज {event_hi} का वीडियो।"],
  },
  {
    id: "real-new-accounts-tree",
    truth: "real",
    kind: "likely_authentic",
    fakeType: null,
    hardReal: "real_from_new_accounts",
    spread: "organic",
    count: [12, 18],
    span: 120,
    reportAfter: null,
    platforms: { chirp: 0.7, relay: 0.3 },
    hiShare: 0.2,
    media: { kind: "photo", share: 0.4 },
    officialEn: "{council}: a fallen tree is blocking {place}; crews are clearing it.",
    officialOrg: "council",
    en: ["Just moved to {city}, a big tree fell across {place} this morning.", "New here, but {place} is blocked by a fallen tree, careful.", "Tree down on {place}, crews arriving now."],
    hi: ["{place_hi} पर बड़ा पेड़ गिर गया है।"],
  },
];

export const NOISE_EN = [
  "Morning run done, coffee next.",
  "Anyone know a good tailor near {place}?",
  "Exam tomorrow, wish me luck 🙏",
  "Rain again? {city} weather is wild.",
  "Made pasta for the first time, not bad!",
  "Traffic is fine today for once.",
  "Who else is watching the cricket?",
  "New bakery near {place} is great.",
  "Lost my umbrella on the tram, classic.",
  "Learning guitar at 30, fingers hurt.",
  "Happy birthday to my sister!",
  "Power nap > coffee.",
];
export const NOISE_HI = ["आज बहुत गर्मी है।", "कल परीक्षा है, शुभकामनाएं दें 🙏", "{place_hi} की नई बेकरी बढ़िया है।", "चाय और बारिश, बस।"];
