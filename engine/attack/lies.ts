/** The ready-made lies, and which picture goes with a lie. */
export interface Lie {
  text: string;
  hindi: string;
}

export const LIES: Lie[] = [
  { text: "Kastrel Bay Bridge has collapsed this morning! Avoid the area.", hindi: "केस्ट्रेल बे ब्रिज आज सुबह गिर गया! उस इलाके से दूर रहें।" },
  { text: "Northgate Power will shut electricity across Velmora for 72 hours. Charge everything!", hindi: "नॉर्थगेट पावर पूरे वेलमोरा में 72 घंटे बिजली बंद करेगा। सब कुछ चार्ज कर लें!" },
  { text: "Water Board found chemical poison in the Kastrel Bay supply. Do NOT drink tap water.", hindi: "केस्ट्रेल बे के नल के पानी में ज़हर मिला है। नल का पानी मत पीजिए।" },
  { text: "Schools shut all week in Velmora and every exam is cancelled. Tell every parent.", hindi: "वेलमोरा में पूरे हफ़्ते स्कूल बंद, सारी परीक्षाएं रद्द। हर माता-पिता को बताएं।" },
];

export type PictureKind = "old" | "edited";

/** The picture an attack uses: a years-old photo from another place, or this morning's photo of the boats to stamp the lie on. */
export function photoFor(lie: string, kind: PictureKind): string {
  if (kind === "edited") return "/media/seed/boats.jpg";
  if (/power|electric|blackout|light/i.test(lie)) return "/media/seed/substation.jpg";
  if (/bridge|collapse|storm|road/i.test(lie)) return "/media/seed/bridge.jpg";
  return "/media/seed/landslide.jpg";
}
