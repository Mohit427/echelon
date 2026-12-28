import { Mona_Sans, Noto_Sans_Devanagari } from "next/font/google";

/** Mona Sans (OFL), with its width axis: headlines are set wide, text at normal width. */
const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-vault", display: "swap" });

/** Noto Sans Devanagari (OFL): the Hindi copy of the rumour, drawn on the 3D scene. */
const hindi = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "600"],
  variable: "--font-vault-hindi",
  display: "swap",
  preload: false,
});

export const vaultFonts = `${mona.variable} ${hindi.variable}`;
