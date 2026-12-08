/**
 * The fictional world of the seed feed. Every place, organisation, event and
 * account here is invented. Nothing refers to a real city, company or person.
 */
import type { GazetteerEntry } from "../engine/narratives/entities";

export const SIM_START = Date.parse("2026-12-07T00:30:00Z"); // 06:00 IST
export const SIM_HOURS = 6;
export const MIN = 60_000;

export const GAZETTEER: GazetteerEntry[] = [
  { id: "place:velmora", kind: "place", forms: ["Velmora", "वेलमोरा"] },
  { id: "place:kastrel-bay", kind: "place", forms: ["Kastrel Bay", "केस्ट्रेल बे"] },
  { id: "place:ashvali", kind: "place", forms: ["Ashvali", "अश्वली"] },
  { id: "place:dunmere-ridge", kind: "place", forms: ["Dunmere Ridge", "डनमेयर रिज"] },
  { id: "place:orrin-market", kind: "place", forms: ["Orrin Market", "ओरिन मार्केट"] },
  { id: "place:tannery-road", kind: "place", forms: ["Tannery Road", "टैनरी रोड"] },
  { id: "place:old-port", kind: "place", forms: ["Old Port", "ओल्ड पोर्ट"] },
  { id: "place:velmora-junction", kind: "place", forms: ["Velmora Junction", "वेलमोरा जंक्शन"] },
  { id: "place:lakeside-colony", kind: "place", forms: ["Lakeside Colony", "लेकसाइड कॉलोनी"] },
  { id: "place:harbour-road", kind: "place", forms: ["Harbour Road", "हार्बर रोड"] },
  { id: "place:kastrel-bay-bridge", kind: "place", forms: ["Kastrel Bay Bridge", "केस्ट्रेल बे ब्रिज"] },
  { id: "org:water-board", kind: "org", forms: ["Velmora Water Board", "वेलमोरा जल बोर्ड"] },
  { id: "org:northgate-power", kind: "org", forms: ["Northgate Power", "नॉर्थगेट पावर"] },
  { id: "org:tidewell-pharma", kind: "org", forms: ["Tidewell Pharma", "टाइडवेल फार्मा"] },
  { id: "org:municipal", kind: "org", forms: ["Velmora Municipal Corporation", "वेलमोरा नगर निगम"] },
  { id: "org:general-hospital", kind: "org", forms: ["Velmora General Hospital", "वेलमोरा जनरल अस्पताल"] },
  { id: "org:metro", kind: "org", forms: ["Velmora Metro", "वेलमोरा मेट्रो"] },
  { id: "org:port-office", kind: "org", forms: ["Velmora Port Office", "वेलमोरा पोर्ट ऑफिस"] },
  { id: "org:mariners", kind: "org", forms: ["Velmora Mariners", "Mariners", "वेलमोरा मेरिनर्स", "मेरिनर्स"] },
  { id: "org:chronicle", kind: "org", forms: ["Velmora Chronicle", "वेलमोरा क्रॉनिकल"] },
  { id: "event:half-marathon", kind: "event", forms: ["Velmora Half Marathon", "वेलमोरा हाफ मैराथन"] },
  { id: "event:coastal-cup", kind: "event", forms: ["Coastal Cup", "कोस्टल कप"] },
  { id: "event:food-festival", kind: "event", forms: ["food festival", "फ़ूड फ़ेस्टिवल"] },
  { id: "topic:blackout", kind: "topic", forms: ["blackout", "power cut", "बिजली कटौती", "बिजली बंद"] },
  { id: "topic:tap-water", kind: "topic", forms: ["tap water", "नल का पानी", "नल के पानी"] },
  { id: "topic:landslide", kind: "topic", forms: ["landslide", "भूस्खलन"] },
  { id: "topic:library", kind: "topic", forms: ["library", "लाइब्रेरी"] },
  { id: "topic:flyover", kind: "topic", forms: ["flyover", "फ़्लाईओवर"] },
  { id: "topic:schools", kind: "topic", forms: ["schools", "स्कूल"] },
  { id: "topic:crocodile", kind: "topic", forms: ["crocodile", "मगरमच्छ"] },
];

/** First names and surname initials for synthetic accounts. Combined with digits, they name no one. */
export const FIRST_NAMES = [
  "aarav", "diya", "kabir", "meera", "rohan", "isha", "vikram", "sana", "arjun", "nisha",
  "dev", "tara", "kiran", "zoya", "neel", "anya", "rahul", "pooja", "farhan", "leela",
  "omar", "priya", "yash", "ritu", "samar", "gauri", "ishaan", "mira", "veer", "alia",
  "joel", "esha", "tanmay", "ruhi", "aditya", "noor", "karan", "lata", "manav", "simran",
];
export const SURNAME_INITIALS = "ABCDEGHJKLMNPRSTVY".split("");

export const BIO_ORGANIC = [
  "coffee, cricket, code",
  "teacher | reader | Velmora",
  "photos of food I shouldn't eat",
  "engineering student, sleepy",
  "small business owner",
  "nurse. night shifts. tea.",
  "plants and podcasts",
  "retired, still curious",
  "",
];
export const BIO_CAMPAIGN = ["truth seeker", "wake up Velmora", "they don't want you to know", "news first", ""];

/** Official and media accounts the stories rely on. */
export const NAMED_ACCOUNTS = [
  { key: "chronicle", handle: "VelmoraChronicle", name: "Velmora Chronicle", verified: true, followers: 182_000, bio: "News from across the Velmora region. Fictional outlet in the Echelon simulation." },
  { key: "municipal", handle: "VelmoraMunicipal", name: "Velmora Municipal Corporation", verified: true, followers: 96_000, bio: "Official updates. Fictional body in the Echelon simulation." },
  { key: "waterboard", handle: "VelmoraWater", name: "Velmora Water Board", verified: true, followers: 41_000, bio: "Supply and maintenance notices. Fictional." },
  { key: "port", handle: "VelmoraPortOffice", name: "Velmora Port Office", verified: true, followers: 12_500, bio: "Sea and harbour advisories. Fictional." },
  { key: "mariners", handle: "VelmoraMariners", name: "Velmora Mariners FC", verified: true, followers: 230_000, bio: "Official club account. Fictional." },
] as const;
