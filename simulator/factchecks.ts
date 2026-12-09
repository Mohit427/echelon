/**
 * The simulation's fact-check archive: articles from a fictional fact-checking desk.
 * Like a real archive it covers only some of the morning's stories, and it holds
 * near-miss articles on related topics, so retrieval has to discriminate.
 * Ratings: false, misleading, true.
 */
export interface FactCheck {
  id: string;
  lang: "en" | "hi";
  claim: string;
  rating: "false" | "misleading" | "true";
  summary: string;
  published: string; // ISO date
  outlet: string;
}

const DESK = "Velmora Fact Desk (fictional)";

export const FACT_CHECKS: FactCheck[] = [
  // Covered stories.
  {
    id: "FC-001",
    lang: "en",
    claim: "Kastrel Bay tap water has been poisoned with chemicals and the Velmora Water Board is hiding it.",
    rating: "false",
    summary: "The Water Board's published test results for Kastrel Bay this week are within safe limits, and no chemical leak was reported to the health department.",
    published: "2026-12-07",
    outlet: DESK,
  },
  {
    id: "FC-002",
    lang: "en",
    claim: "Northgate Power will cut electricity across all of Velmora for 72 hours from tonight.",
    rating: "false",
    summary: "Northgate Power has announced no city-wide shutdown. Its only scheduled work this week is a two-hour feeder repair in one ward.",
    published: "2026-12-07",
    outlet: DESK,
  },
  {
    id: "FC-003",
    lang: "en",
    claim: "A dam burst upstream and Orrin Market has been washed away; residents must evacuate Velmora.",
    rating: "false",
    summary: "There is no dam upstream of Orrin Market. The market had ankle-deep waterlogging after morning rain; the viral photo was cropped and stamped with a false headline.",
    published: "2026-12-07",
    outlet: DESK,
  },
  {
    id: "FC-004",
    lang: "en",
    claim: "All schools in Velmora are shut for the whole week and every exam is cancelled.",
    rating: "misleading",
    summary: "The Municipal Corporation closed schools for one day, Monday, because of a heavy rain alert. Classes resume on Tuesday and no exams were cancelled.",
    published: "2026-12-07",
    outlet: DESK,
  },
  {
    id: "FC-013",
    lang: "en",
    claim: "Boats capsized off Old Port and 40 fishermen are missing; a rescue is under way.",
    rating: "false",
    summary: "No boat capsized. The Velmora Port Office says all 40 boats returned early and every crew is ashore. The viral image is a cropped photo of boats moored at Old Port, stamped with a fake LIVE banner.",
    published: "2026-12-07",
    outlet: DESK,
  },
  {
    id: "FC-005",
    lang: "hi",
    claim: "केस्ट्रेल बे ब्रिज आज सुबह बीच से टूट गया।",
    rating: "false",
    summary: "केस्ट्रेल बे ब्रिज खुला है और यातायात सामान्य है। वायरल तस्वीर 2019 की है और किसी दूसरे पुल की है।",
    published: "2026-12-07",
    outlet: DESK,
  },
  {
    id: "FC-006",
    lang: "en",
    claim: "The Velmora Half Marathon closes Harbour Road on Sunday morning.",
    rating: "true",
    summary: "The Municipal Corporation's traffic notice confirms Harbour Road is closed from 5 to 11 am on Sunday for the half marathon.",
    published: "2026-12-06",
    outlet: DESK,
  },
  {
    id: "FC-007",
    lang: "hi",
    claim: "डनमेयर रिज में वेलमोरा जल बोर्ड के रखरखाव के कारण पानी का दबाव कम रहेगा।",
    rating: "true",
    summary: "जल बोर्ड ने डनमेयर रिज में तय रखरखाव की सूचना जारी की है; आज दिन में पानी का दबाव कम रहेगा।",
    published: "2026-12-07",
    outlet: DESK,
  },
  // Near misses: same places and organisations, different claims.
  {
    id: "FC-008",
    lang: "en",
    claim: "Velmora Metro is adding two new stations on the Harbour line next year.",
    rating: "true",
    summary: "The Metro's expansion plan, approved in October, adds two stations on the Harbour line by late 2027.",
    published: "2026-11-02",
    outlet: DESK,
  },
  {
    id: "FC-009",
    lang: "en",
    claim: "Tidewell Pharma recalled a batch of cough syrup over a labelling error.",
    rating: "true",
    summary: "Tidewell Pharma voluntarily recalled one batch of cough syrup in September because of a printing error on the dosage label.",
    published: "2026-09-14",
    outlet: DESK,
  },
  {
    id: "FC-010",
    lang: "en",
    claim: "A fire at a Northgate Power substation on Tannery Road caused a city-wide blackout.",
    rating: "misleading",
    summary: "A small fire in 2018 caused a four-hour outage in two wards, not a city-wide blackout.",
    published: "2025-06-21",
    outlet: DESK,
  },
  {
    id: "FC-011",
    lang: "en",
    claim: "Old Port fishing is banned for a month because of rough seas.",
    rating: "false",
    summary: "The Port Office issued a one-day advisory to return early because of rough seas. There is no month-long ban.",
    published: "2026-08-03",
    outlet: DESK,
  },
  {
    id: "FC-012",
    lang: "en",
    claim: "Velmora Water Board raised water tariffs by 40 percent.",
    rating: "false",
    summary: "Tariffs are unchanged this year; the 40 percent figure comes from a 2019 proposal that was never adopted.",
    published: "2026-10-11",
    outlet: DESK,
  },
];
