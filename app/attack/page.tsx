import type { Metadata } from "next";
import Link from "next/link";
import { Attack } from "@/components/attack/Attack";
import { vaultFonts } from "@/components/vault/fonts";
import "@/components/attack/attack.css";

export const metadata: Metadata = { title: "Attack the city · Echelon" };

/** Full screen, outside the app's tabs: the scene is the page, and the engine answers behind it. */
export default function AttackPage() {
  return (
    <main className={`atk ${vaultFonts}`}>
      <header>
        <Link className="atk-name" href="/">
          Echelon
        </Link>
        <span>Simulated attack. Real checks.</span>
        <Link className="atk-app" href="/war-room">
          Start watching
        </Link>
      </header>
      <Attack />
    </main>
  );
}
