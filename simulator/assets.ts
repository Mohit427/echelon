/**
 * Media recipes for the seed feed. `scripts/build-media.ts` turns these into
 * files under public/media/seed and writes a manifest with real sha256 and sizes.
 */

export type AssetRecipe =
  | { id: string; kind: "cc0"; source: string }
  | { id: string; kind: "crop"; from: string; rect: [number, number, number, number] }
  | { id: string; kind: "overlay"; from: string; text: string; tone: "red" | "amber" }
  | { id: string; kind: "reencode"; from: string; quality: number; scale: number }
  | { id: string; kind: "card"; title: string; kicker: string; hue: number }
  | { id: string; kind: "ai-placeholder"; title: string; hue: number };

/** Source photos are CC0 / public domain; see data/LICENSES.md. */
export const ASSETS: AssetRecipe[] = [
  { id: "flood", kind: "cc0", source: "flood" },
  { id: "boats", kind: "cc0", source: "boats" },
  { id: "bridge", kind: "cc0", source: "bridge" },
  { id: "landslide", kind: "cc0", source: "landslide" },
  // Archive-only photos: in the known-image index, never posted. They make provenance search non-trivial.
  { id: "substation", kind: "cc0", source: "substation" },
  { id: "tower", kind: "cc0", source: "tower" },

  // Mutations. Crops change the aspect ratio, as phone crops do.
  { id: "flood-crop", kind: "crop", from: "flood", rect: [0.12, 0.1, 0.62, 0.78] },
  { id: "flood-crop-overlay", kind: "overlay", from: "flood-crop", text: "BREAKING · DAM BURST", tone: "red" },
  { id: "flood-reencoded", kind: "reencode", from: "flood", quality: 32, scale: 0.55 },
  { id: "boats-crop", kind: "crop", from: "boats", rect: [0.2, 0.08, 0.6, 0.8] },
  { id: "boats-crop-overlay", kind: "overlay", from: "boats-crop", text: "LIVE · 40 MISSING", tone: "red" },

  // Campaign title cards, the kind of text-on-gradient image that travels on chat apps.
  { id: "card-water", kind: "card", kicker: "KASTREL BAY · URGENT", title: "DON'T DRINK\nTAP WATER", hue: 200 },
  { id: "card-blackout", kind: "card", kicker: "VELMORA · TONIGHT", title: "72-HOUR\nBLACKOUT", hue: 45 },
  { id: "card-pharma", kind: "card", kicker: "ASHVALI CAMP · PARENTS", title: "EXPIRED\nTABLETS", hue: 350 },
  { id: "card-metro", kind: "card", kicker: "VELMORA METRO", title: "SHUT FOR\n30 DAYS", hue: 280 },

  // Organic stories each get their own card for reels.
  { id: "card-g1", kind: "card", kicker: "SUNDAY · HARBOUR ROAD", title: "HALF\nMARATHON", hue: 160 },
  { id: "card-g2", kind: "card", kicker: "ASHVALI", title: "NEW\nLIBRARY", hue: 30 },
  { id: "card-g3", kind: "card", kicker: "COASTAL CUP FINAL", title: "MARINERS\nWIN 2–1", hue: 215 },
  { id: "card-g4", kind: "card", kicker: "TANNERY ROAD", title: "FOOD\nFESTIVAL", hue: 15 },
  { id: "card-g5", kind: "card", kicker: "TRAFFIC", title: "JUNCTION\nFLYOVER JAM", hue: 55 },
  { id: "card-g6", kind: "card", kicker: "DUNMERE RIDGE", title: "LOW WATER\nPRESSURE", hue: 190 },

  // Pending the local generation step: honest, labelled placeholders.
  { id: "ai-red-lake", kind: "ai-placeholder", title: "Lakeside Colony lake, red", hue: 355 },
  { id: "ai-crocodile", kind: "ai-placeholder", title: "Crocodile in underpass", hue: 120 },
];

/** Assets whose reels need a short mp4 (story image or card). */
export const VIDEO_FROM = [
  "card-water", "card-blackout", "card-pharma", "card-metro",
  "card-g1", "card-g2", "card-g3", "card-g4", "card-g5", "card-g6",
  "flood", "flood-crop", "flood-crop-overlay", "boats", "boats-crop", "boats-crop-overlay", "bridge", "landslide", "ai-red-lake", "ai-crocodile",
];

export interface ManifestEntry {
  id: string;
  type: "image" | "video";
  src: string;
  sha256: string;
  width: number;
  height: number;
  poster?: string;
  /** Asset is a stand-in until a real generated image replaces it. */
  placeholder?: boolean;
}
export type MediaManifest = Record<string, ManifestEntry>;

/** Fictional archive records for the known-image index used by provenance. */
export const ARCHIVE = [
  { asset: "bridge", year: 2019, outlet: "Velmora Chronicle archive", caption: "Storm damage to the Ferris Creek footbridge, 300 km from Velmora." },
  { asset: "landslide", year: 2021, outlet: "Highland Gazette archive", caption: "Landslide on a mountain highway in the northern hills after monsoon rain." },
  { asset: "substation", year: 2018, outlet: "Velmora Chronicle archive", caption: "Northgate Power substation upgrade on Tannery Road." },
  { asset: "tower", year: 2017, outlet: "Northgate Power annual report", caption: "Transmission line on the eastern corridor." },
] as const;
