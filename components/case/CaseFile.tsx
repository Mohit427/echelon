"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { HowChecked } from "@/components/shell/HowChecked";
import { VerdictChip } from "@/components/verdict/VerdictChip";
import { useWarRoom } from "@/lib/warRoom";

/** One story's living case file. (M1: header and counters; the version tree and absorb arrive in M2.) */
export function CaseFile() {
  const { storyId } = useParams<{ storyId: string }>();
  const s = useWarRoom((st) => st.analysis?.stories.find((x) => x.id === storyId));
  if (!s) {
    return (
      <main className="grid flex-1 place-items-center text-[15px] text-dim">
        <p>
          No story {storyId}.{" "}
          <Link href="/case" className="text-acid underline-offset-4 hover:underline">
            See all case files
          </Link>
        </p>
      </main>
    );
  }
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1100px] px-6 py-8">
        <div className="flex flex-wrap items-center gap-3">
          {s.verdict && <VerdictChip v={s.verdict} />}
          <span className="ml-auto flex gap-2">
            <HowChecked storyId={s.id} />
            <Link href={`/mutate?story=${s.id}`} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-acid ring-1 ring-acid/50 hover:bg-acid/10">
              <FlaskConical className="size-4" aria-hidden />
              Try to fool it
            </Link>
          </span>
        </div>
        <h1 lang={s.claimLang} className="mt-4 max-w-[40ch] font-display text-[clamp(1.6rem,2.6vw,2.3rem)] font-semibold leading-tight text-text">
          {s.claim}
        </h1>
        <dl className="mt-6 grid max-w-[640px] grid-cols-4 gap-6">
          {(
            [
              ["Posts", s.posts],
              ["Accounts", s.accounts],
              ["Versions", s.versions],
              ["Platforms", s.platforms.length],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="text-[13px] text-faint">{k}</dt>
              <dd className="font-display text-[26px] text-text tabular">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </main>
  );
}
