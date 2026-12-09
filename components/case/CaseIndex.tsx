"use client";
import Link from "next/link";
import { VERDICT } from "@/lib/verdict";
import { useWarRoom } from "@/lib/warRoom";

/** Every story as a small case card. (M1: the drop-to-find flow arrives in M2.) */
export function CaseIndex() {
  const stories = useWarRoom((s) => s.analysis?.stories ?? []);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1100px] px-6 py-10">
        <h1 className="font-display text-[28px] font-semibold text-text">Case files</h1>
        <p className="mt-2 max-w-[60ch] text-[15px] text-dim">One file per story. Every repost, crop and translation lives in its story&apos;s file and inherits its verdict.</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stories.map((s) => {
            const m = s.verdict ? VERDICT[s.verdict.abstained ? "unverified" : s.verdict.label] : null;
            return (
              <li key={s.id}>
                <Link href={`/case/${s.id}`} className="block h-full rounded-xl bg-ink-900 p-4 ring-1 ring-line transition-colors hover:ring-line-strong">
                  <span className="flex items-center gap-2 text-[12px]" style={{ color: m?.color ?? "var(--text-faint)" }}>
                    <span className="size-2 rounded-full" style={{ background: m?.color ?? "var(--pending)" }} aria-hidden />
                    {m?.en ?? "Still checking"}
                  </span>
                  <p lang={s.claimLang} className="mt-2 line-clamp-2 text-[14px] leading-snug text-text">
                    {s.claim}
                  </p>
                  <p className="mt-3 font-mono text-[12px] text-faint tabular">
                    {s.versions} {s.versions === 1 ? "version" : "versions"} · {s.posts} posts
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
