"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { VERDICT } from "@/lib/verdict";
import { useWarRoom } from "@/lib/warRoom";
import { DropZone } from "./DropZone";

/** Every story as a small case card, and one big place to drop something new. */
export function CaseIndex() {
  const stories = useWarRoom((s) => s.analysis?.stories ?? []);
  const router = useRouter();
  const ordered = [...stories].sort((a, b) => Number(b.fromUpload) - Number(a.fromUpload) || b.posts - a.posts);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1100px] px-6 pb-16 pt-10">
        <DropZone big onResult={(r) => router.push(`/case/${r.storyId}`)} onBatch={(b) => router.push(`/case/${b.stories[0].storyId}`)} className="mx-auto max-w-[760px] shadow-[0_0_80px_-30px_var(--acid)]" />
        <h1 className="mt-14 font-display text-[20px] font-semibold text-text">Case files</h1>
        <p className="mt-1 max-w-[62ch] text-[14px] text-dim">One file per story. Every repost, crop and translation lives in its story&apos;s file and inherits its verdict.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((s) => {
            const m = s.verdict ? VERDICT[s.verdict.abstained ? "unverified" : s.verdict.label] : null;
            return (
              <li key={s.id}>
                <Link href={`/case/${s.id}`} className="group block h-full rounded-xl bg-ink-900 p-4 ring-1 ring-line transition-colors hover:ring-line-strong" style={{ boxShadow: `inset 3px 0 0 ${m?.color ?? "var(--pending)"}` }}>
                  <span className="flex items-center gap-2 text-[12px]" style={{ color: m?.color ?? "var(--text-faint)" }}>
                    {m?.en ?? "Not proven yet"}
                    {s.hasUpload && <span className="rounded bg-acid px-1 text-[10px] font-semibold text-void">Yours</span>}
                  </span>
                  <p lang={s.claimLang} className="mt-1.5 line-clamp-1 text-[14px] text-text group-hover:text-acid">
                    {s.claim}
                  </p>
                  <p className="mt-2 font-mono text-[12px] text-faint tabular">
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
