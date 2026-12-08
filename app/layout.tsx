import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/styles/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Echelon: other tools check posts, Echelon tracks stories",
  description:
    "An agentic system that follows disinformation as stories across platforms and languages. Shaastra 2027 x CyberPeace Foundation prototype.",
};

export const viewport: Viewport = {
  themeColor: "#040604",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fontVariables} h-full`}>
      <body className="atmosphere min-h-full">{children}</body>
    </html>
  );
}
