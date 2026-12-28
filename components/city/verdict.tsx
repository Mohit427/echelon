"use client";
/* eslint-disable @next/next/no-img-element -- seed media are static files of known size */
import { CALL_EN, type Call } from "@/engine/contracts/call";
import type { Evidence as Finding, Post } from "@/engine/contracts";
import type { CityCheck } from "@/engine/city/run";
import { clockIST } from "@/lib/format";
import { pct, VERDICT } from "@/lib/verdict";

export const CALL_COLOR: Record<Call, string> = {
  fake: "var(--blood-text)",
  misleading: "var(--signal-amber)",
  needs_human: "var(--text-dim)",
  looks_real: "var(--real)",
};

export function CallTag({ call }: { call: Call }) {
  return (
    <span className="inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]" style={{ color: CALL_COLOR[call], borderColor: CALL_COLOR[call] }}>
      {CALL_EN[call]}
    </span>
  );
}

export const imageOf = (p?: Post) => {
  const m = p?.media[0];
  return m ? (m.type === "video" ? (m.poster ?? null) : m.src) : null;
};

/** Published fact-checks are not given to the agents here, so their "no match" line is left out. */
const shownEvidence = (c: CityCheck) => c.result.evidence.filter((e) => e.signal !== "fact_check_match");

/** The finding that weighs most: anything against the post first, then anything for it. */
export function strongest(evidence: Finding[]): Finding | undefined {
  const found = evidence.filter((e) => e.status === "ok" && e.direction !== "neutral");
  const rank = (e: Finding) => (e.direction === "supports_false" ? 10 : 0) + e.strength;
  return found.sort((a, b) => rank(b) - rank(a))[0];
}

/** The verdict with what it rests on: the pictures compared, what was found, and what was not checked. */
export function Evidence({ check, at, post, original }: { check: CityCheck; at: number; post?: Post; original?: Post }) {
  const { verdict } = check.result;
  const all = shownEvidence(check);
  const found = all.filter((e) => e.status === "ok" && e.direction !== "neutral");
  const quiet = all.filter((e) => e.status === "ok" && e.direction === "neutral");
  const skipped = all.filter((e) => e.status !== "ok");
  const now = imageOf(post);
  const before = imageOf(original);
  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-center gap-2">
          <CallTag call={check.call} />
          <span className="text-[13px] text-text">{VERDICT[verdict.label].en}</span>
          <span className="ml-auto font-mono text-[11px] text-dim">{pct(verdict.probability)}</span>
        </div>
        <p className="mt-1.5 text-[12.5px] leading-snug text-dim">{verdict.explanationEn}</p>
        <p className="mt-1 font-mono text-[10.5px] text-faint">
          Checked {clockIST(at)} on {check.seen} {check.seen === 1 ? "post" : "posts"} carrying this version
          {check.inheritedFrom ? " · same claim in another language, earlier check carried over" : ""}
        </p>
      </div>
      {now && before && now !== before && (
        <div className="grid grid-cols-2 gap-2">
          {[
            ["First seen", before],
            ["This version", now],
          ].map(([label, src]) => (
            <figure key={label}>
              <img src={src} alt={label} className="aspect-square w-full rounded-sm object-cover ring-1 ring-line" />
              <figcaption className="mt-1 font-mono text-[10px] text-faint">{label}</figcaption>
            </figure>
          ))}
        </div>
      )}
      {found.length > 0 && (
        <ul className="space-y-1.5">
          {found.map((e) => (
            <li key={e.id} className="border-l-2 pl-2 text-[12px] leading-snug text-text" style={{ borderColor: e.direction === "supports_true" ? "var(--real)" : "var(--blood-text)" }}>
              {e.reason}
            </li>
          ))}
        </ul>
      )}
      <details className="text-[12px] text-dim">
        <summary className="cursor-pointer">
          {quiet.length} checks found nothing · {skipped.length} not run
        </summary>
        <ul className="mt-1.5 space-y-1">
          {[...quiet, ...skipped].map((e, i) => (
            <li key={`${e.id}-${i}`} className="leading-snug">
              <span className="font-mono text-[10px] text-faint">{e.status === "ok" ? "RAN " : "NOT RUN "}</span>
              {e.reason}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
