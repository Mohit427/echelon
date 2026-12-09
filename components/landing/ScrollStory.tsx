"use client";
/* eslint-disable @next/next/no-img-element -- static seed images of known size */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Crop, Languages, ScanLine, Stamp, Type, type LucideIcon } from "lucide-react";
import { Decrypt } from "@/components/fx/Decrypt";
import { useMedia } from "@/components/fx/useMedia";
import { PLATFORM_NAME } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Platform } from "@/engine/contracts";

gsap.registerPlugin(ScrollTrigger);

export interface StoryFrame {
  title: string;
  note: string;
  platform: Platform;
  clock: string;
  lang: "en" | "hi";
  text: string;
  image: string;
  changes: ("crop" | "recaption" | "translation" | "overlay")[];
}

export interface StoryVerdict {
  label: string;
  confidence: string;
  reasons: string[];
}

const CHANGE: Record<StoryFrame["changes"][number], { label: string; Icon: LucideIcon }> = {
  crop: { label: "Cropped", Icon: Crop },
  recaption: { label: "Recaptioned", Icon: Type },
  translation: { label: "Translated", Icon: Languages },
  overlay: { label: "Fake banner stamped on", Icon: Stamp },
};

/**
 * One rumour, scrolled through: each scroll step swaps in the next real version
 * from the demo feed, then Echelon's verdict lands. On desktop the frame pins
 * and scroll drives it; with reduced motion or on small screens it is a plain
 * sequence you read top to bottom.
 */
export function ScrollStory({ frames, verdict }: { frames: StoryFrame[]; verdict: StoryVerdict }) {
  const pinnable = useMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
  return pinnable ? <Pinned frames={frames} verdict={verdict} /> : <Sequence frames={frames} verdict={verdict} />;
}

function Pinned({ frames, verdict }: { frames: StoryFrame[]; verdict: StoryVerdict }) {
  const root = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(0);
  const total = frames.length + 1; // the verdict is the last stage
  const done = stage === frames.length;
  const frame = frames[Math.min(stage, frames.length - 1)];

  // Decode every version up front so the wipes never wait on an image mid-scroll.
  useEffect(() => {
    for (const f of frames) {
      const img = new Image();
      img.src = f.image;
      void img.decode().catch(() => {});
    }
  }, [frames]);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const st = ScrollTrigger.create({
        trigger: root.current,
        start: "top top",
        end: () => `+=${window.innerHeight * (total - 0.4)}`,
        pin: true,
        anticipatePin: 1,
        onUpdate: (self) => setStage(Math.min(total - 1, Math.floor(self.progress * total * 0.999))),
      });
      gsap.fromTo(rail.current, { scaleY: 0 }, { scaleY: 1, ease: "none", scrollTrigger: { trigger: root.current, start: "top top", end: () => `+=${window.innerHeight * (total - 0.4)}`, scrub: 0.4 } });
      // Other scroll effects were measured before this pin added its length: re-measure them.
      ScrollTrigger.sort();
      ScrollTrigger.refresh();
      return () => st.kill();
    }, root);
    return () => ctx.revert();
  }, [total]);

  return (
    <div ref={root} className="relative h-[100svh] overflow-hidden">
      <div className="mx-auto grid h-full max-w-[1320px] grid-cols-[1.08fr_0.92fr] items-center gap-14 px-10 pt-16">
        {/* The evidence monitor: each version wipes in over the last. */}
        <div className="relative">
          {/* The version that stamps text on the photo arrives with a short glitch. */}
          <div
            key={frame.changes.includes("overlay") && !done ? "glitch" : "still"}
            className={cn(
              "relative aspect-[4/3] overflow-hidden rounded-2xl bg-ink-900 ring-1 ring-line-strong shadow-[0_30px_80px_-40px_color-mix(in_oklab,var(--acid)_35%,transparent)]",
              frame.changes.includes("overlay") && !done && "glitch-once",
            )}
          >
            {frames.map((f, i) => (
              <img
                key={f.image + i}
                src={f.image}
                alt={i === stage ? `Version ${i + 1}: ${f.title}` : ""}
                className={cn(
                  "absolute inset-0 size-full object-cover object-bottom transition-[clip-path,filter,scale] duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)]",
                  done && "brightness-[0.35] saturate-50",
                )}
                style={{
                  clipPath: i <= Math.min(stage, frames.length - 1) ? "inset(0 0 0 0)" : "inset(0 0 100% 0)",
                  scale: i <= Math.min(stage, frames.length - 1) ? "1" : "1.14",
                  zIndex: i,
                }}
              />
            ))}
            <span key={stage} className="scan-sweep pointer-events-none absolute inset-x-0 top-0 z-20 h-[2px] bg-acid" aria-hidden />
            <div className="pointer-events-none absolute inset-0 z-20 bg-[repeating-linear-gradient(0deg,transparent_0_3px,rgba(0,0,0,0.18)_3px_4px)]" aria-hidden />
            <Brackets />
            <div className="absolute left-4 top-4 z-30 flex items-center gap-2 rounded-md bg-void/85 px-2.5 py-1.5 font-mono text-[12px] text-text tabular">
              <ScanLine className="size-3.5 text-acid" aria-hidden />
              {done ? "VERDICT" : `VERSION ${stage + 1}/${frames.length}`} · {PLATFORM_NAME[frame.platform].toUpperCase()} · {frame.clock}
            </div>
            {done ? (
              <div className="absolute inset-0 z-30 grid place-items-center">
                <p className="stamp-in rounded-lg border-2 border-blood px-6 py-3 font-display text-[clamp(2rem,3.6vw,3.25rem)] font-semibold uppercase tracking-[0.04em] text-blood-text">
                  {verdict.label}
                </p>
              </div>
            ) : (
              <div className="absolute bottom-4 left-4 z-30 flex flex-wrap gap-2">
                {frame.changes.map((c) => {
                  const { label, Icon } = CHANGE[c];
                  return (
                    <span key={c} className="inline-flex items-center gap-1.5 rounded-full bg-void/80 px-3 py-1 text-[13px] text-amber ring-1 ring-amber/50">
                      <Icon className="size-3.5" aria-hidden />
                      {label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* What the version says, and where it sits in the family tree. */}
        <div className="grid grid-cols-[auto_1fr] gap-x-8">
          <ol className="relative flex flex-col justify-between py-1" aria-label="Versions of the story">
            <span className="absolute left-[5px] top-2 bottom-2 w-px bg-line" aria-hidden />
            <span ref={rail} className="absolute left-[5px] top-2 bottom-2 w-px origin-top bg-acid" aria-hidden />
            {[...frames.map((f) => f.title), "Verdict"].map((t, i) => (
              <li key={t} className="relative flex h-14 items-center">
                <span
                  className={cn(
                    "size-[11px] rounded-full ring-2 ring-void transition-colors duration-300",
                    i < stage ? "bg-acid" : i === stage ? (done ? "bg-blood" : "bg-acid shadow-[0_0_0_4px_color-mix(in_oklab,var(--acid)_25%,transparent)]") : "bg-line-strong",
                  )}
                  aria-hidden
                />
                <span className="sr-only">{t}</span>
              </li>
            ))}
          </ol>
          <div className="min-h-[420px]" aria-live="polite">
            {done ? (
              <div key="verdict">
                <p className="font-mono text-[13px] text-faint tabular">ECHELON · {verdict.confidence} CHANCE IT MISLEADS</p>
                <h3 className="mt-3 font-display text-[clamp(2rem,3vw,2.75rem)] font-semibold leading-[1.05] text-blood-text">
                  <Decrypt text={verdict.label} />
                </h3>
                <ul className="mt-6 space-y-3">
                  {verdict.reasons.map((r) => (
                    <li key={r} className="flex gap-3 text-[15px] leading-relaxed text-text/90">
                      <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-blood" aria-hidden />
                      {r}
                    </li>
                  ))}
                </ul>
                <p className="mt-6 text-[13px] text-faint">Checked once. Every copy, crop and translation above inherits this verdict.</p>
              </div>
            ) : (
              <div key={stage}>
                <p className="font-mono text-[13px] text-faint tabular">
                  {stage === 0 ? "PATIENT ZERO" : `MUTATION ${stage}`} · {frame.clock}
                </p>
                <h3 className="mt-3 font-display text-[clamp(2rem,3vw,2.75rem)] font-semibold leading-[1.05] text-text">
                  <Decrypt text={frame.title} />
                </h3>
                <p className="mt-3 max-w-[46ch] text-[16px] leading-relaxed text-dim">{frame.note}</p>
                <blockquote lang={frame.lang} className="fade-up mt-6 rounded-xl bg-ink-900 p-5 text-[17px] leading-relaxed text-text ring-1 ring-line">
                  {frame.text}
                  <footer className="mt-3 text-[13px] text-faint">Posted on {PLATFORM_NAME[frame.platform]}, {frame.clock} IST</footer>
                </blockquote>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="absolute bottom-6 left-1/2 -translate-x-1/2 font-mono text-[12px] text-faint tabular" aria-hidden>
        {String(stage + 1).padStart(2, "0")} / {String(total).padStart(2, "0")} · keep scrolling
      </p>
    </div>
  );
}

function Brackets() {
  const c = "pointer-events-none absolute z-30 size-6 border-acid";
  return (
    <>
      <span className={`${c} left-2 top-2 border-l-2 border-t-2`} aria-hidden />
      <span className={`${c} right-2 top-2 border-r-2 border-t-2`} aria-hidden />
      <span className={`${c} bottom-2 left-2 border-b-2 border-l-2`} aria-hidden />
      <span className={`${c} bottom-2 right-2 border-b-2 border-r-2`} aria-hidden />
    </>
  );
}

/** The same story as a plain sequence: small screens and reduced motion. */
function Sequence({ frames, verdict }: { frames: StoryFrame[]; verdict: StoryVerdict }) {
  return (
    <ol className="mx-auto max-w-[720px] space-y-12 px-6 py-6">
      {frames.map((f, i) => (
        <li key={f.image + i}>
          <p className="font-mono text-[13px] text-faint tabular">
            {i === 0 ? "PATIENT ZERO" : `MUTATION ${i}`} · {PLATFORM_NAME[f.platform]} · {f.clock}
          </p>
          <h3 className="mt-2 font-display text-[26px] font-semibold text-text">{f.title}</h3>
          <p className="mt-1 text-[15px] text-dim">{f.note}</p>
          <img src={f.image} alt={`Version ${i + 1}: ${f.title}`} loading="lazy" className="mt-4 aspect-[4/3] w-full rounded-xl object-cover object-bottom ring-1 ring-line" />
          <blockquote lang={f.lang} className="mt-3 rounded-xl bg-ink-900 p-4 text-[16px] leading-relaxed text-text ring-1 ring-line">
            {f.text}
          </blockquote>
        </li>
      ))}
      <li>
        <p className="font-mono text-[13px] text-faint tabular">ECHELON · {verdict.confidence} CHANCE IT MISLEADS</p>
        <h3 className="mt-2 font-display text-[30px] font-semibold text-blood-text">{verdict.label}</h3>
        <ul className="mt-4 space-y-2 text-[15px] leading-relaxed text-text/90">
          {verdict.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </li>
    </ol>
  );
}
