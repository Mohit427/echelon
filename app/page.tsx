import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Placeholder landing for M1. The loading screen, 3D hero and scroll story arrive in M4. */
export default function Home() {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-6">
      <div className="max-w-3xl">
        <h1 className="display-tight text-[clamp(2.5rem,7vw,5.5rem)] font-semibold">
          Other tools check posts.
          <br />
          <span className="text-cyan">Echelon tracks stories.</span>
        </h1>
        <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-dim">
          A live war room that follows disinformation as it travels across platforms and languages, verifies each story once,
          and passes the verdict to every repost, crop, re-caption and translation.
        </p>
        <Link
          href="/war-room"
          className="mt-10 inline-flex items-center gap-2 rounded-md bg-cyan px-5 py-3 text-[15px] font-semibold text-void transition-[transform,box-shadow] hover:shadow-[0_6px_28px_-6px_var(--neon-cyan)] active:translate-y-px"
        >
          Enter the War Room
          <ArrowRight className="size-4" aria-hidden />
        </Link>
        <p className="mt-6 font-mono text-[12px] text-faint">
          Simulated feed · fictional platforms, places and people · Shaastra 2027 x CyberPeace Foundation
        </p>
      </div>
    </main>
  );
}
