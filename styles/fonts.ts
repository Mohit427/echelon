import localFont from "next/font/local";
import { JetBrains_Mono, Noto_Sans_Devanagari } from "next/font/google";

/** Clash Display (Fontshare, ITF Free Font License): wide, sharp display face. */
export const clash = localFont({
  src: "./fonts/ClashDisplay-Variable.woff2",
  variable: "--font-clash",
  weight: "200 700",
  display: "swap",
});

/** Satoshi (Fontshare, ITF Free Font License): the UI grotesk. */
export const satoshi = localFont({
  src: "./fonts/Satoshi-Variable.woff2",
  variable: "--font-satoshi",
  weight: "300 900",
  display: "swap",
});

/** JetBrains Mono (OFL): data, hashes, timestamps, agent terminals. */
export const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

/** Noto Sans Devanagari (OFL): Hindi. */
export const deva = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600"],
  variable: "--font-deva",
  display: "swap",
});

export const fontVariables = [clash.variable, satoshi.variable, jetbrains.variable, deva.variable].join(" ");
