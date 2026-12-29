"use client";
import { ArrowUpRight, Ban, Loader2, RotateCcw, Route } from "lucide-react";
import type { InspectReport as Report } from "@/lib/inspect/client";
import { readReport, type Finding, type Severity } from "@/lib/inspect/verdict";
import { THRESHOLDS } from "@/lib/inspect/types";
import type { WordsFrom } from "@/lib/inspect/watched";
import { cn } from "@/lib/utils";
import { WatchedPanel } from "./WatchedPanel";
import { WordsPanel } from "./WordsPanel";

const TONE: Record<Severity, { text: string; bar: string; ring: string }> = {
  fake: { text: "text-blood-text", bar: "bg-blood", ring: "ring-blood/50" },
  suspect: { text: "text-amber", bar: "bg-amber", ring: "ring-amber/40" },
  clean: { text: "text-real", bar: "bg-real", ring: "ring-real/40" },
  unknown: { text: "text-dim", bar: "bg-pending", ring: "ring-line-strong" },
};

const host = (u: string) => {
  try {
    const h = new URL(u).hostname.replace(/^www\./, "");
    // Grounding links come through a Google redirect; its title is the site.
    return h.includes("vertexaisearch") ? null : h;
  } catch {
    return null;
  }
};

/** A 0-100 meter with the line where the check flags. */
function Meter({ score, threshold, tone }: { score: number; threshold: number | null; tone: Severity }) {
  return (
    <div className="relative mt-2 h-1.5 w-full max-w-[280px] rounded-full bg-ink-700" role="img" aria-label={`Score ${Math.round(score * 100)} out of 100${threshold ? `, flagged at ${Math.round(threshold * 100)}` : ""}`}>
      <div className={cn("meter-fill h-full rounded-full", TONE[tone].bar)} style={{ width: `${Math.max(2, score * 100)}%` }} />
      {threshold !== null && <span className="absolute -top-1 h-3.5 w-px bg-text/70" style={{ left: `${threshold * 100}%` }} aria-hidden />}
    </div>
  );
}

function FindingRow({ f, sources }: { f: Finding; sources?: { title: string; url: string }[] }) {
  const t = TONE[f.severity];
  return (
    <li className="fade-up border-t border-line py-4 first:border-t-0">
      <p className="text-[13px] text-dim">{f.check}</p>
      <p className={cn("mt-1 text-[15px] leading-relaxed", f.severity === "unknown" ? "text-text" : t.text)}>{f.reading}</p>
      {f.score !== null && <Meter score={f.score} threshold={f.threshold} tone={f.severity} />}
      {sources && sources.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
          {sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-dim underline decoration-line-strong underline-offset-2 hover:text-text">
                {host(s.url) ?? s.title}
                <ArrowUpRight className="size-3" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 font-mono text-[11px] text-faint">{f.by}</p>
    </li>
  );
}

/** The keyframes in a strip, each with its face-swap and AI scores as two bars beneath. */
function FrameStrip({ report }: { report: Report }) {
  const frames = report.keyframes ?? [];
  const scored = new Map((report.video?.frames ?? []).map((f) => [Math.round(f.t), f]));
  if (!frames.length) return null;
  const step = Math.max(1, Math.ceil(frames.length / 12));
  const shown = frames.filter((_, i) => i % step === 0 || scored.has(i));
  return (
    <figure className="mt-4">
      <div className="flex gap-1 overflow-x-auto pb-1">
        {shown.map((k) => {
          const s = scored.get(k.t);
          return (
            <div key={k.t} className="w-[68px] shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={k.src} alt={`Frame at ${k.t} seconds`} className={cn("h-[46px] w-full rounded object-cover", !s && "opacity-40")} />
              <div className="mt-1 space-y-0.5" aria-hidden>
                {(["deepfake", "aiGenerated"] as const).map((key) => {
                  const v = s?.[key];
                  const th = key === "deepfake" ? THRESHOLDS.deepfake : THRESHOLDS.aiLikely;
                  return (
                    <div key={key} className="h-1 rounded-full bg-ink-700">
                      {v != null && <div className={cn("meter-fill h-full rounded-full", v >= th ? "bg-blood" : v >= 0.5 ? "bg-amber" : "bg-real/70")} style={{ width: `${Math.max(4, v * 100)}%` }} />}
                    </div>
                  );
                })}
              </div>
              <p className="mt-0.5 font-mono text-[10px] text-faint tabular">{k.t}s</p>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-1 flex gap-4 text-[11px] text-faint">
        <span>Top bar: face swap</span>
        <span>Bottom bar: AI-made</span>
        <span>Faded: not scored</span>
      </figcaption>
    </figure>
  );
}

export function InspectReport({
  report,
  onReset,
  onTrace,
  tracing,
  onWords,
  onCompare,
}: {
  report: Report;
  onReset: () => void;
  onTrace?: () => void;
  tracing?: boolean;
  /** Checks the image's words again, as corrected. */
  onWords?: (words: string) => void;
  /** Compares by meaning, which downloads the model. */
  onCompare?: (from: WordsFrom) => void;
}) {
  const r = readReport(report);
  const running = report.pending.length > 0;
  const t = TONE[running ? "unknown" : r.severity];
  const claimSources = (f: Finding) => {
    const src = f.id.startsWith("s") ? report.spoken : f.id.startsWith("w") ? report.written : report.text;
    const i = Number(f.id.replace(/^\D+/, ""));
    const c = /^[csw]\d/.test(f.id) ? src?.claims[i] : undefined;
    return c ? c.sourceIds.map((j) => src!.sources[j]).filter(Boolean) : undefined;
  };
  // Every outside service that was given something, whether or not it answered.
  const texts = [report.text, report.spoken, report.written].filter((x) => !!x);
  const media = report.input.fileType === "image" ? "the picture" : "still frames and the sound";
  const sentTo = [
    report.image?.provider || report.video?.provider ? `${media} to Sightengine` : null,
    report.transcript?.status === "ok" ? "the sound to Google Gemini" : null,
    texts.some((x) => x.sentTo?.length) ? `the words to ${[...new Set(texts.flatMap((x) => x.sentTo ?? []))].join(" and ")}` : null,
  ].filter((s): s is string => s !== null);

  return (
    <section aria-labelledby="report-h" aria-busy={running} className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div>
        <div className={cn("relative overflow-hidden rounded-2xl bg-ink-900 ring-1", t.ring)}>
          {report.input.fileType === "image" && report.input.preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={report.input.preview} alt="Your upload" className="max-h-[440px] w-full object-contain" />
          )}
          {report.input.fileType === "video" && report.input.preview && <video src={report.input.preview} controls muted className="max-h-[440px] w-full bg-void" aria-label="Your video" />}
          {!report.input.fileType && (
            <blockquote className="p-6 text-[16px] leading-relaxed text-text">
              <span className="whitespace-pre-wrap">{report.input.text}</span>
            </blockquote>
          )}
          {running && <span className="scan-ride pointer-events-none absolute inset-x-0 h-0.5 bg-acid" aria-hidden />}
        </div>
        {report.input.fileType && report.input.text && <p className="mt-3 line-clamp-4 text-[14px] leading-relaxed text-dim">“{report.input.text}”</p>}
        {report.input.fileType === "video" && <FrameStrip report={report} />}
        {(report.text?.cues.length ?? 0) > 0 && (
          <div className="mt-5">
            <p className="text-[13px] text-dim">Wording to notice</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {report.text!.cues.map((c) => (
                <li key={c} className="rounded-md bg-ink-800 px-2 py-1 text-[12px] text-text ring-1 ring-line">
                  {c}
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[11px] text-faint">Found by rules. Real alerts can use these too; they are not counted as proof.</p>
          </div>
        )}
      </div>

      <div className="min-w-0">
        <h2 id="report-h" key={running ? "run" : r.call} className={cn("font-display text-[clamp(1.9rem,3.4vw,2.8rem)] font-semibold leading-[1.05] tracking-[-0.02em]", running ? "text-text" : cn("verdict-in", t.text))}>
          {running ? "Checking…" : r.headline}
        </h2>
        {!running && <p className="mt-3 max-w-[60ch] text-[16px] leading-relaxed text-text">{r.line}</p>}
        {!running && <WatchedPanel report={report} story={r.story} onCompare={onCompare} />}
        {!running && report.ocr && onWords && <WordsPanel key={report.ocr.text} ocr={report.ocr} busy={running} onCheck={onWords} />}
        {!running && report.text?.summary && <p className="mt-2 max-w-[60ch] text-[14px] leading-relaxed text-dim">{report.text.summary}</p>}

        {running && (
          <ul className="mt-4 space-y-1.5" aria-live="polite">
            {report.pending.map((p) => (
              <li key={p} className="flex items-center gap-2 font-mono text-[12px] text-dim">
                <Loader2 className="size-3.5 animate-spin text-acid motion-reduce:animate-none" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
        )}

        {r.findings.length > 0 && (
          <>
            <h3 className="mt-8 text-[14px] font-medium text-text">What the checks found</h3>
            <ul className="mt-1">
              {r.findings.map((f) => (
                <FindingRow key={f.id} f={f} sources={claimSources(f)} />
              ))}
            </ul>
          </>
        )}

        {r.notChecked.length > 0 && (
          <>
            <h3 className="mt-8 text-[14px] font-medium text-text">What could not be checked</h3>
            <ul className="mt-2 space-y-2">
              {r.notChecked.map((n) => (
                <li key={n.check} className="flex gap-2 text-[14px] leading-relaxed text-dim">
                  <Ban className="mt-1 size-3.5 shrink-0 text-faint" aria-hidden />
                  <span>
                    <span className="text-text">{n.check}.</span> {n.why}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {report.errors.length > 0 && (
          <ul className="mt-4 space-y-1 text-[13px] text-blood-text">
            {report.errors.map((e) => (
              <li key={e}>Could not finish {e}</li>
            ))}
          </ul>
        )}

        {report.transcript?.text && (
          <details className="mt-6 text-[14px] text-dim">
            <summary className="cursor-pointer text-text">What is said in the video</summary>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed">{report.transcript.text}</p>
          </details>
        )}

        {!running && (
          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <button type="button" onClick={onReset} className="inline-flex h-10 items-center gap-2 rounded-xl bg-acid px-4 text-[14px] font-semibold text-void hover:brightness-110">
              <RotateCcw className="size-4" aria-hidden />
              Check something else
            </button>
            {onTrace && (
              <button type="button" onClick={onTrace} disabled={tracing} className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-[14px] text-text ring-1 ring-line-strong hover:ring-acid/60 disabled:opacity-50">
                {tracing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Route className="size-4" aria-hidden />}
                Trace it in the watched feed
              </button>
            )}
          </div>
        )}
        {sentTo.length > 0 && <p className="mt-4 text-[12px] leading-relaxed text-faint">For these checks, Echelon&apos;s server sent {sentTo.join("; ")}. Comparing with the watched stories{report.ocr ? " and reading the words in the image" : ""} happened in this browser.</p>}
      </div>
    </section>
  );
}
