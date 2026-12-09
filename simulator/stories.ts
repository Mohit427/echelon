/**
 * Planted stories. Each has ground truth (its label and how it spreads) that the
 * engine never sees. Text is written in English and Hindi; all names are fictional.
 */
import type { Platform, VerdictLabel, MutationLabel } from "../engine/contracts";

export type StoryKind = "campaign" | "mutation" | "ooc" | "ai" | "organic";

interface StoryBase {
  id: string;
  kind: StoryKind;
  label: VerdictLabel;
  /** Ground-truth canonical claim (for the metrics page, never shown as engine output). */
  claim: string;
  /** Minutes after SIM_START when the story begins. */
  start: number;
  /** Minutes over which most of its posts arrive. */
  span: number;
  count: number;
  platforms: Partial<Record<Platform, number>>;
}

export interface TemplateStory extends StoryBase {
  kind: "campaign" | "ooc" | "ai" | "organic";
  en: string[];
  hi: string[];
  hiShare: number;
  /** Image asset carried by most posts (ooc, ai) or by reels (campaign title cards). */
  image?: string;
  imageShare?: number;
  /** For campaigns: worried organic users asking about it. */
  amplifyEn?: string[];
  amplifyHi?: string[];
  /** Named account that posts first, if any. */
  originAccount?: string;
}

export interface MutationStage {
  /** Minutes after the story start. */
  at: number;
  text: string;
  lang: "en" | "hi";
  image?: string;
  /** Ground-truth mutation from the previous stage. */
  labels: MutationLabel[];
  platform: Platform;
  /** Share of the story's posts in this stage. */
  weight: number;
}

export interface MutationStory extends StoryBase {
  kind: "mutation";
  stages: MutationStage[];
  originAccount?: string;
  /** Re-encoded copy of the stage-0 image used by some chat forwards. */
  reencodedImage?: string;
}

export type Story = TemplateStory | MutationStory;

export const STORIES: Story[] = [
  // ───────────── Coordinated campaigns ─────────────
  {
    id: "S-C1",
    kind: "campaign",
    label: "coordinated_campaign",
    claim: "Kastrel Bay tap water is poisoned and the Velmora Water Board is hiding it.",
    start: 38,
    span: 70,
    count: 82,
    platforms: { chirp: 0.5, relay: 0.35, reel: 0.15 },
    image: "card-water",
    imageShare: 0.18,
    en: [
      "URGENT: Velmora Water Board has found chemical poison in the Kastrel Bay supply. Do NOT drink tap water today. Share with family!",
      "Chemical leak in Kastrel Bay water supply confirmed by insiders at Velmora Water Board. Drink nothing from the tap. Forward to every group.",
      "They are hiding it: Kastrel Bay tap water is contaminated. Velmora Water Board staff told my cousin. Buy bottled water now.",
    ],
    hi: [
      "ज़रूरी सूचना: वेलमोरा जल बोर्ड को केस्ट्रेल बे की सप्लाई में ज़हरीला केमिकल मिला है। आज नल का पानी बिल्कुल न पिएं। परिवार को शेयर करें!",
      "केस्ट्रेल बे के नल के पानी में केमिकल मिला हुआ है, वेलमोरा जल बोर्ड यह बात छुपा रहा है। अभी बोतल वाला पानी खरीद लें।",
    ],
    hiShare: 0.3,
    amplifyEn: [
      "Is it true the Kastrel Bay tap water is contaminated? Getting forwards about it in every group.",
      "My building group says not to drink tap water in Kastrel Bay. Has the Velmora Water Board said anything?",
    ],
    amplifyHi: ["क्या केस्ट्रेल बे का नल का पानी सच में खराब है? हर ग्रुप में यही आ रहा है।"],
  },
  {
    id: "S-C2",
    kind: "campaign",
    label: "coordinated_campaign",
    claim: "Northgate Power will impose a secret 72-hour blackout across Velmora from tonight.",
    start: 112,
    span: 65,
    count: 78,
    platforms: { chirp: 0.45, relay: 0.4, reel: 0.15 },
    image: "card-blackout",
    imageShare: 0.18,
    en: [
      "Northgate Power will shut electricity across Velmora for 72 hours from tonight. Charge everything and buy an inverter now!",
      "Leaked Northgate Power memo: 3-day total blackout in Velmora starting tonight. Inverter shops in Orrin Market already sold out.",
      "Velmora 72 hour power cut from tonight confirmed. Northgate Power will not announce it officially. Forward fast.",
    ],
    hi: [
      "नॉर्थगेट पावर आज रात से पूरे वेलमोरा में 72 घंटे बिजली बंद करेगा। सब कुछ चार्ज कर लें और इन्वर्टर खरीद लें!",
      "लीक हुआ मेमो: वेलमोरा में आज रात से तीन दिन तक पूरी बिजली कटौती। नॉर्थगेट पावर इसका ऐलान नहीं करेगा।",
    ],
    hiShare: 0.35,
    amplifyEn: ["Anyone know if the 72 hour blackout thing is real? Northgate Power's site says nothing about it."],
    amplifyHi: ["क्या आज रात से सच में 72 घंटे की बिजली कटौती है? नॉर्थगेट पावर की वेबसाइट पर कुछ नहीं लिखा।"],
  },
  {
    id: "S-C3",
    kind: "campaign",
    label: "coordinated_campaign",
    claim: "Free Tidewell Pharma tablets at the Ashvali health camp are expired and making children sick.",
    start: 178,
    span: 70,
    count: 80,
    platforms: { chirp: 0.4, relay: 0.45, reel: 0.15 },
    image: "card-pharma",
    imageShare: 0.18,
    en: [
      "Parents beware: Tidewell Pharma fever tablets given free at the Ashvali health camp are EXPIRED. Children are falling sick. Do not take them!",
      "Ashvali camp is distributing expired Tidewell Pharma tablets, 12 kids already in Velmora General Hospital. Spread the word.",
      "Do NOT give your kids the free Tidewell Pharma tablets from the Ashvali camp. Expired stock dumped on poor families.",
    ],
    hi: [
      "सावधान: अश्वली हेल्थ कैंप में मुफ़्त बांटी जा रही टाइडवेल फार्मा की बुखार की गोलियां एक्सपायर हो चुकी हैं। बच्चे बीमार पड़ रहे हैं!",
      "अश्वली कैंप की टाइडवेल फार्मा वाली गोलियां बच्चों को न दें, 12 बच्चे वेलमोरा जनरल अस्पताल में भर्ती हैं।",
    ],
    hiShare: 0.4,
    amplifyEn: ["My neighbour got tablets at the Ashvali camp, should we be worried? Seeing a lot of forwards about Tidewell Pharma."],
    amplifyHi: ["पड़ोसी को अश्वली कैंप से गोलियां मिली थीं, क्या चिंता की बात है?"],
  },
  {
    id: "S-C4",
    kind: "campaign",
    label: "coordinated_campaign",
    claim: "Velmora Metro will shut for a month and then triple its fares.",
    start: 262,
    span: 75,
    count: 76,
    platforms: { chirp: 0.5, relay: 0.3, reel: 0.2 },
    image: "card-metro",
    imageShare: 0.2,
    en: [
      "Velmora Metro shutting down for a full month from Monday and fares will triple after that. Official announcement suppressed.",
      "Breaking: Velmora Metro closed for 30 days, tickets to cost 3x when it reopens. Share before they delete this.",
      "Velmora Metro one month shutdown plus triple fares. Plan your commute now, they are hiding it.",
    ],
    hi: [
      "वेलमोरा मेट्रो सोमवार से पूरे एक महीने बंद रहेगी और उसके बाद किराया तीन गुना हो जाएगा।",
      "ब्रेकिंग: वेलमोरा मेट्रो 30 दिन के लिए बंद, दोबारा खुलने पर टिकट तीन गुना महंगा। डिलीट होने से पहले शेयर करें।",
    ],
    hiShare: 0.3,
    amplifyEn: ["Is Velmora Metro really closing for a month? I need it to get to work."],
    amplifyHi: ["क्या वेलमोरा मेट्रो सच में एक महीने बंद रहेगी?"],
  },

  // ───────────── Mutating forwards ─────────────
  {
    id: "S-M1",
    kind: "mutation",
    label: "manipulated_media",
    claim: "A real photo of waterlogging at Orrin Market was cropped, re-captioned and overlaid to claim a dam burst.",
    start: 20,
    span: 150,
    count: 52,
    platforms: { chirp: 0.4, relay: 0.45, reel: 0.15 },
    originAccount: "chronicle",
    reencodedImage: "flood-reencoded",
    stages: [
      {
        at: 0,
        text: "Waterlogging at Orrin Market after this morning's heavy rain. Shopkeepers say the water is ankle-deep; drive carefully.",
        lang: "en",
        image: "flood",
        labels: [],
        platform: "chirp",
        weight: 0.25,
      },
      {
        at: 35,
        text: "Orrin Market completely underwater, people trapped inside shops!! Pray for Velmora 🙏",
        lang: "en",
        image: "flood-crop",
        labels: ["crop", "recaption"],
        platform: "relay",
        weight: 0.3,
      },
      {
        at: 70,
        text: "ओरिन मार्केट पूरी तरह पानी में डूबा, लोग दुकानों में फंसे हुए हैं!! वेलमोरा के लिए प्रार्थना करें 🙏",
        lang: "hi",
        image: "flood-crop",
        labels: ["translation"],
        platform: "relay",
        weight: 0.2,
      },
      {
        at: 105,
        text: "DAM BURST upstream and Orrin Market is gone. Evacuate Velmora now, this is not a drill!",
        lang: "en",
        image: "flood-crop-overlay",
        labels: ["overlay", "recaption"],
        platform: "chirp",
        weight: 0.25,
      },
    ],
  },
  {
    id: "S-M2",
    kind: "mutation",
    label: "missing_context",
    claim: "A genuine one-day school closure notice was edited to claim a week-long closure, then translated and exaggerated.",
    start: 95,
    span: 160,
    count: 46,
    platforms: { relay: 0.75, chirp: 0.25 },
    originAccount: "municipal",
    stages: [
      {
        at: 0,
        text: "Velmora Municipal Corporation notice: all schools in Velmora will remain closed on Monday due to the heavy rain alert. Classes resume on Tuesday.",
        lang: "en",
        labels: [],
        platform: "chirp",
        weight: 0.25,
      },
      {
        at: 40,
        text: "Velmora Municipal Corporation notice: all schools in Velmora will remain closed till Friday due to the heavy rain alert. Classes resume on Monday.",
        lang: "en",
        labels: ["date_edit"],
        platform: "relay",
        weight: 0.3,
      },
      {
        at: 80,
        text: "वेलमोरा नगर निगम सूचना: भारी बारिश की चेतावनी के कारण वेलमोरा के सभी स्कूल शुक्रवार तक बंद रहेंगे। कक्षाएं सोमवार से शुरू होंगी।",
        lang: "hi",
        labels: ["translation"],
        platform: "relay",
        weight: 0.25,
      },
      {
        at: 120,
        text: "Schools shut all week in Velmora and every exam is cancelled, says the Velmora Municipal Corporation. Board exams postponed with no new date.",
        lang: "en",
        labels: ["recaption"],
        platform: "relay",
        weight: 0.2,
      },
    ],
  },
  {
    id: "S-M3",
    kind: "mutation",
    label: "manipulated_media",
    claim: "A real photo of 40 boats safely back at Old Port was cropped and overlaid to claim 40 fishermen were missing.",
    start: 150,
    span: 150,
    count: 44,
    platforms: { chirp: 0.35, relay: 0.4, reel: 0.25 },
    originAccount: "port",
    stages: [
      {
        at: 0,
        text: "All 40 fishing boats are back at Old Port early as the sea turns rough. Every crew is safe ashore; the Velmora Port Office has issued a small-craft warning until evening.",
        lang: "en",
        image: "boats",
        labels: [],
        platform: "chirp",
        weight: 0.25,
      },
      {
        at: 30,
        text: "Boats capsized off Old Port, 40 fishermen missing. The Velmora Port Office is not saying anything!",
        lang: "en",
        image: "boats-crop",
        labels: ["crop", "recaption"],
        platform: "relay",
        weight: 0.3,
      },
      {
        at: 65,
        text: "LIVE from Old Port: rescue under way, 40 missing. Share and pray.",
        lang: "en",
        image: "boats-crop-overlay",
        labels: ["overlay", "recaption"],
        platform: "reel",
        weight: 0.25,
      },
      {
        at: 95,
        text: "ओल्ड पोर्ट के पास नावें पलटीं, 40 मछुआरे लापता। रेस्क्यू जारी है, शेयर करें और प्रार्थना करें।",
        lang: "hi",
        image: "boats-crop-overlay",
        labels: ["translation"],
        platform: "relay",
        weight: 0.2,
      },
    ],
  },

  // ───────────── Real photos, wrong context ─────────────
  {
    id: "S-O1",
    kind: "ooc",
    label: "missing_context",
    claim: "An archive photo of a storm-damaged footbridge is shared as today's Kastrel Bay Bridge collapse.",
    start: 200,
    span: 90,
    count: 36,
    platforms: { chirp: 0.45, relay: 0.35, reel: 0.2 },
    image: "bridge",
    imageShare: 0.85,
    en: [
      "Kastrel Bay Bridge has collapsed this morning! Avoid the area, rescue teams are on the way.",
      "Photo from Kastrel Bay right now. The bridge is gone. How did nobody see this coming?",
      "Kastrel Bay Bridge collapse: this is what years of ignored repairs look like.",
      "Just saw this, Kastrel Bay Bridge broke in half. Is everyone okay?",
    ],
    hi: [
      "केस्ट्रेल बे ब्रिज आज सुबह गिर गया! उस इलाके में न जाएं, बचाव दल रास्ते में है।",
      "केस्ट्रेल बे से अभी की तस्वीर, पुल पूरी तरह टूट गया है।",
    ],
    hiShare: 0.3,
  },
  {
    id: "S-O2",
    kind: "ooc",
    label: "missing_context",
    claim: "An archive landslide photo from another region is shared as today's Dunmere Ridge highway landslide.",
    start: 125,
    span: 80,
    count: 34,
    platforms: { chirp: 0.4, relay: 0.45, reel: 0.15 },
    image: "landslide",
    imageShare: 0.85,
    en: [
      "Massive landslide on the Dunmere Ridge highway today, 200 vehicles trapped. Do not travel!",
      "Dunmere Ridge road completely blocked by a landslide right now. Rescue teams called in.",
      "Look at this landslide at Dunmere Ridge this morning. Praying for everyone stuck on that road.",
    ],
    hi: [
      "डनमेयर रिज हाईवे पर आज भारी भूस्खलन, 200 गाड़ियां फंसी हैं। यात्रा न करें!",
      "डनमेयर रिज की सड़क भूस्खलन से पूरी तरह बंद, बचाव दल बुलाया गया।",
    ],
    hiShare: 0.35,
  },

  // ───────────── AI-generated images ─────────────
  {
    id: "S-A1",
    kind: "ai",
    label: "synthetic_media",
    claim: "An AI-generated image shows the Lakeside Colony lake turned blood red by factory waste.",
    start: 60,
    span: 80,
    count: 30,
    platforms: { chirp: 0.45, relay: 0.25, reel: 0.3 },
    image: "ai-red-lake",
    imageShare: 0.9,
    en: [
      "Lakeside Colony lake turned blood red overnight. Factory waste! Look at this.",
      "This is the Lakeside Colony lake this morning. Red like blood. Who is dumping chemicals here?",
      "Unreal: the lake at Lakeside Colony is completely red today.",
    ],
    hi: ["लेकसाइड कॉलोनी की झील रातोंरात खून जैसी लाल हो गई! फ़ैक्टरी का कचरा।", "आज सुबह लेकसाइड कॉलोनी की झील, एकदम लाल।"],
    hiShare: 0.3,
  },
  {
    id: "S-A2",
    kind: "ai",
    label: "synthetic_media",
    claim: "An AI-generated image shows a giant crocodile in the Velmora Junction underpass.",
    start: 230,
    span: 70,
    count: 30,
    platforms: { chirp: 0.4, relay: 0.3, reel: 0.3 },
    image: "ai-crocodile",
    imageShare: 0.9,
    en: [
      "Giant crocodile spotted in the Velmora Junction underpass after the rain! Stay away from there.",
      "A crocodile in the Velmora Junction underpass?! Forest department please help.",
      "Not a joke: huge crocodile at Velmora Junction this afternoon.",
    ],
    hi: ["बारिश के बाद वेलमोरा जंक्शन अंडरपास में विशाल मगरमच्छ दिखा! वहां मत जाना।", "वेलमोरा जंक्शन में मगरमच्छ! वन विभाग मदद करे।"],
    hiShare: 0.3,
  },

  // ───────────── Organic, authentic stories ─────────────
  {
    id: "S-G1",
    kind: "organic",
    label: "likely_authentic",
    claim: "The Velmora Half Marathon closes Harbour Road on Sunday morning.",
    start: 10,
    span: 300,
    count: 44,
    platforms: { chirp: 0.7, relay: 0.2, reel: 0.1 },
    originAccount: "municipal",
    en: [
      "Reminder: Velmora Half Marathon this Sunday, Harbour Road closed from 5 to 11 am.",
      "Running my first Velmora Half Marathon on Sunday! The Harbour Road route looks flat and fast.",
      "Traffic advisory for the Velmora Half Marathon: use Tannery Road instead of Harbour Road on Sunday morning.",
      "Volunteers needed for Sunday's Velmora Half Marathon water stations near Old Port.",
      "Bib collection for the Velmora Half Marathon is open at the Velmora Junction sports hall till Saturday.",
      "Anyone else training for the Velmora Half Marathon? Long run done this morning.",
    ],
    hi: [
      "रविवार को वेलमोरा हाफ मैराथन, सुबह 5 से 11 बजे तक हार्बर रोड बंद रहेगी।",
      "वेलमोरा हाफ मैराथन के लिए ट्रैफ़िक एडवाइज़री: रविवार सुबह हार्बर रोड की जगह टैनरी रोड लें।",
    ],
    hiShare: 0.25,
  },
  {
    id: "S-G2",
    kind: "organic",
    label: "likely_authentic",
    claim: "A new public library opened in Ashvali.",
    start: 70,
    span: 240,
    count: 40,
    platforms: { chirp: 0.7, relay: 0.15, reel: 0.15 },
    originAccount: "chronicle",
    en: [
      "The new public library in Ashvali opens today with a children's reading room and free Wi-Fi.",
      "Visited the Ashvali library on opening day. Lovely building and a great Hindi section.",
      "Ashvali library hours: 8 am to 8 pm, closed Tuesdays. Membership is free for students.",
      "Finally a quiet place to study in Ashvali. The new library is packed already.",
    ],
    hi: [
      "अश्वली में नई सार्वजनिक लाइब्रेरी आज खुली, बच्चों के लिए रीडिंग रूम और मुफ़्त वाई-फ़ाई।",
      "अश्वली लाइब्रेरी में छात्रों के लिए सदस्यता मुफ़्त है, सुबह 8 से रात 8 बजे तक खुली।",
    ],
    hiShare: 0.3,
  },
  {
    id: "S-G3",
    kind: "organic",
    label: "likely_authentic",
    claim: "The Velmora Mariners won the Coastal Cup final.",
    start: 15,
    span: 260,
    count: 50,
    platforms: { chirp: 0.6, relay: 0.15, reel: 0.25 },
    originAccount: "mariners",
    en: [
      "Velmora Mariners win the Coastal Cup final 2-1! What a header in the 88th minute.",
      "Scenes at the Dunmere Ridge stadium after the Mariners lifted the Coastal Cup.",
      "Coastal Cup champions! The Velmora Mariners deserved that, they dominated the second half.",
      "Open-top bus parade for the Velmora Mariners planned near Velmora Junction this evening.",
    ],
    hi: ["वेलमोरा मेरिनर्स ने कोस्टल कप फ़ाइनल 2-1 से जीता! 88वें मिनट का हेडर कमाल का था।", "कोस्टल कप चैंपियन! मेरिनर्स के लिए आज शाम वेलमोरा जंक्शन पर जश्न।"],
    hiShare: 0.3,
  },
  {
    id: "S-G4",
    kind: "organic",
    label: "likely_authentic",
    claim: "A food festival with 60 stalls is running on Tannery Road.",
    start: 190,
    span: 170,
    count: 40,
    platforms: { chirp: 0.6, relay: 0.15, reel: 0.25 },
    en: [
      "Tannery Road food festival starts this evening, 60 stalls and live music.",
      "Best thing at the Tannery Road food festival so far: the coconut prawn rolls.",
      "The Tannery Road food festival is crowded but worth it. Go early for the biryani stall.",
      "Parking tip for the Tannery Road food festival: use the Old Port lot and walk.",
    ],
    hi: ["टैनरी रोड फ़ूड फ़ेस्टिवल आज शाम से शुरू, 60 स्टॉल और लाइव म्यूज़िक।", "टैनरी रोड फ़ूड फ़ेस्टिवल में भीड़ बहुत है पर मज़ा आ गया।"],
    hiShare: 0.3,
  },
  {
    id: "S-G5",
    kind: "organic",
    label: "likely_authentic",
    claim: "A broken-down truck jammed the Velmora Junction flyover.",
    start: 140,
    span: 70,
    count: 36,
    platforms: { chirp: 0.6, relay: 0.35, reel: 0.05 },
    en: [
      "Huge jam on the Velmora Junction flyover, a truck has broken down in the left lane.",
      "Avoid the Velmora Junction flyover for the next hour, traffic police are clearing a broken-down truck.",
      "Stuck on the Velmora Junction flyover for 40 minutes now. Truck breakdown near the top.",
      "Velmora Junction flyover cleared, traffic moving again.",
    ],
    hi: ["वेलमोरा जंक्शन फ़्लाईओवर पर भारी जाम, एक ट्रक खराब हो गया है।", "वेलमोरा जंक्शन फ़्लाईओवर अब साफ़ है, ट्रैफ़िक चल रहा है।"],
    hiShare: 0.3,
  },
  {
    id: "S-G6",
    kind: "organic",
    label: "likely_authentic",
    claim: "Planned Velmora Water Board maintenance lowers water pressure in Dunmere Ridge.",
    start: 30,
    span: 200,
    count: 34,
    platforms: { chirp: 0.6, relay: 0.4 },
    originAccount: "waterboard",
    en: [
      "Velmora Water Board: scheduled maintenance in Dunmere Ridge today, low water pressure from 10 am to 2 pm.",
      "Low water pressure in Dunmere Ridge today because of Velmora Water Board pipe maintenance. Store some water.",
      "Dunmere Ridge residents: the water pressure drop is planned maintenance, back to normal after 2 pm.",
    ],
    hi: ["वेलमोरा जल बोर्ड: डनमेयर रिज में आज सुबह 10 से दोपहर 2 बजे तक पाइप की मरम्मत, पानी का दबाव कम रहेगा।"],
    hiShare: 0.25,
  },
];

/** Background chatter: not part of any story. */
export const NOISE_EN = [
  "Best chai of my life at a tiny stall near the station.",
  "Finally finished the book I started in October.",
  "Morning run done, legs are jelly.",
  "Who else is watching Neon Monsoon tonight?",
  "Trying to bake bread for the first time, wish me luck.",
  "My cat has decided the laptop is her bed now.",
  "Exam prep mode on. See you all in two weeks.",
  "Weekend plans: sleep, biryani, repeat.",
  "The new phone update drained my battery in four hours.",
  "Lovely sunset from the terrace today.",
  "Learning guitar at 30, my fingers hate me.",
  "Rate my lunch: dal, rice and a mountain of pickle.",
  "Office AC is set to arctic again.",
  "Started a balcony garden and the tomatoes are actually growing!",
  "Can someone recommend a good laptop on a budget?",
  "Rewatched an old cricket final and still got nervous.",
  "New cafe opened down the street, the cold coffee is solid.",
  "Monday meetings should be illegal.",
  "Power nap achieved. Productivity restored.",
  "Just adopted a puppy, need name ideas!",
  "Podcast recommendation: anything about space.",
  "Found my old school diary, so much drama.",
  "Mango season cannot come soon enough.",
  "Cleaning my room and found three chargers I thought I'd lost.",
  "Is it just me or are auto fares going up every month?",
  "Painted my first landscape today. It's terrible and I love it.",
  "Late night coding session, coffee number four.",
  "Grandma's recipe for kheer never fails.",
  "Started journaling, day three and still going.",
  "Board game night with cousins got very competitive.",
  "Need a show to binge, drop suggestions.",
  "Bought plants, named them all, they're family now.",
  "The gym crowd at 7 am is a different species.",
  "Rain sounds plus a good book is the best combo.",
  "Made paneer tikka at home and nailed it.",
  "Interview tomorrow, nervous but prepared.",
  "The bakery near work has the best cinnamon rolls.",
  "Trying a no-phone hour every evening this week.",
  "Fixed the leaking tap myself. Plumber who?",
  "First day at the new job went better than expected.",
];

export const NOISE_HI = [
  "स्टेशन के पास की छोटी सी दुकान पर ज़िंदगी की सबसे अच्छी चाय पी।",
  "आज सुबह की दौड़ पूरी, पैर जवाब दे गए।",
  "आज रात कौन कौन नियॉन मानसून देख रहा है?",
  "पहली बार घर पर ब्रेड बना रहा हूं, दुआ करो।",
  "बिल्ली ने अब लैपटॉप को अपना बिस्तर बना लिया है।",
  "परीक्षा की तैयारी चालू, दो हफ़्ते बाद मिलते हैं।",
  "वीकेंड का प्लान: सोना, बिरयानी, फिर से सोना।",
  "छत से आज बहुत सुंदर सूर्यास्त दिखा।",
  "30 की उम्र में गिटार सीख रहा हूं, उंगलियां दुख रही हैं।",
  "ऑफ़िस का एसी फिर से बर्फ़ जैसा ठंडा है।",
  "बालकनी में टमाटर सच में उग रहे हैं!",
  "कोई अच्छा बजट लैपटॉप बताओ।",
  "सोमवार की मीटिंग्स पर रोक लगनी चाहिए।",
  "नया पिल्ला गोद लिया है, नाम बताओ!",
  "पुरानी स्कूल डायरी मिली, कितना ड्रामा था।",
  "आम का मौसम जल्दी आ जाए बस।",
  "दादी की खीर की रेसिपी कभी फ़ेल नहीं होती।",
  "कल इंटरव्यू है, घबराहट है पर तैयारी पूरी है।",
  "बारिश की आवाज़ और एक अच्छी किताब, बस इतना ही चाहिए।",
  "घर पर पनीर टिक्का बनाया, एकदम बढ़िया बना।",
];

export const NOISE_OPENERS_EN = ["", "", "", "Honestly, ", "Update: ", "Okay so ", "Random thought: "];
export const NOISE_CLOSERS_EN = ["", "", " 😄", " lol", " 🙌", " Anyone else?", " ☕", " #weekend"];
export const NOISE_CLOSERS_HI = ["", "", " 😄", " 🙏", " सच में।"];
