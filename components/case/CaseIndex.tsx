"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Platform } from "@/engine/contracts";
import { InspectReport } from "@/components/inspect/InspectReport";
import { checkWords, compareMeaning, inspect, type InspectReport as Report } from "@/lib/inspect/client";
import { useCaseDrop } from "@/lib/caseDrop";
import { VERDICT } from "@/lib/verdict";
import { useWarRoom } from "@/lib/warRoom";
import { DropZone } from "./DropZone";

/** Every story as a small case card, and one big place to drop something new. */
export function CaseIndex() {
  const stories = useWarRoom((s) => s.analysis?.stories ?? []);
  const router = useRouter();
  const drop = useCaseDrop((s) => s.drop);
  const [report, setReport] = useState<Report | null>(null);
  const [last, setLast] = useState<{ text: string; file: File | null; platform: Platform } | null>(null);
  const [tracing, setTracing] = useState(false);
  const page = useRef<HTMLElement>(null);
  // The answer replaces the box it was asked in, at the top. Without this the browser holds the list below still
  // and the answer opens above the screen.
  const top = () => page.current?.scrollTo({ top: 0 });
  const run = (input: { text: string; file: File | null; platform: Platform }) => {
    setLast(input);
    top();
    void inspect(input, setReport);
  };
  const trace = async () => {
    if (!last) return;
    setTracing(true);
    // A picture with a message is placed by its words as well as its look.
    const r = await drop({ ...last, text: last.text || (report?.ocr?.status === "ok" ? report.ocr.text.replace(/\s+/g, " ").trim() : "") });
    setTracing(false);
    if (r) router.push(`/case/${r.storyId}`);
  };
  const ordered = [...stories].sort((a, b) => Number(b.fromUpload) - Number(a.fromUpload) || b.posts - a.posts);
  return (
    <main ref={page} className="min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]">
      <div className="mx-auto max-w-[1100px] px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        {report ? (
          <InspectReport report={report} onReset={() => setReport(null)} onWords={(w) => (top(), void checkWords(report, w, setReport))} onCompare={(from) => (top(), void compareMeaning(report, from, (from === "image" ? report.ocr?.text : from === "video" ? report.transcript?.text : report.input.text) ?? "", setReport))} onTrace={() => void trace()} tracing={tracing} />
        ) : (
          <DropZone big onInspect={run} onResult={(r) => router.push(`/case/${r.storyId}`)} onBatch={(b) => router.push(`/case/${b.stories[0].storyId}`)} className="mx-auto max-w-[760px] shadow-[0_0_80px_-30px_var(--acid)]" />
        )}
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
