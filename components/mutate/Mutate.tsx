"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HowChecked } from "@/components/shell/HowChecked";
import { getEngine } from "@/lib/engineClient";
import { useWarRoom } from "@/lib/warRoom";
import type { MatchReply } from "@/workers/protocol";

const BAND = {
  same: "Still the same story. Echelon would link this and inherit the verdict.",
  mutated: "Mutated version. Echelon would link it and re-check this branch.",
  new: "Link broken. This now reads as a new story.",
} as const;
const SIGNAL = { text: "Text fingerprint", meaning: "Meaning", entities: "Names and places", image: "Image hash" } as const;

/** Try to fool it. (M1: live match against the engine; the meter, quick edits and image tools arrive in M3.) */
export function Mutate() {
  const stories = useWarRoom((s) => s.analysis?.stories ?? []);
  const params = useSearchParams();
  const router = useRouter();
  const fallback = useMemo(() => stories.find((s) => s.verdict?.label === "coordinated_campaign" && !s.verdict.abstained) ?? stories[0], [stories]);
  const storyId = params.get("story") ?? fallback?.id ?? "";
  const story = stories.find((s) => s.id === storyId);
  const [text, setText] = useState<string | null>(null);
  const [m, setM] = useState<MatchReply | null>(null);
  const value = text ?? story?.claim ?? "";

  useEffect(() => {
    if (!storyId) return;
    let gone = false;
    const id = window.setTimeout(() => {
      void getEngine()
        .match(storyId, { text: value })
        .then((r) => !gone && setM(r));
    }, 200);
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
  }, [storyId, value]);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[860px] px-6 py-8">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-[13px] text-dim" htmlFor="story-pick">
            Story
          </label>
          <select
            id="story-pick"
            value={storyId}
            onChange={(e) => {
              setText(null);
              router.replace(`/mutate?story=${e.target.value}`);
            }}
            className="max-w-[460px] rounded-lg bg-ink-900 px-3 py-2 text-[14px] text-text ring-1 ring-line"
          >
            {stories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.claim.slice(0, 80)}
              </option>
            ))}
          </select>
          {story && <HowChecked storyId={story.id} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-dim ring-1 ring-line hover:text-text" />}
        </div>
        <label htmlFor="fake" className="sr-only">
          The fake, edit it
        </label>
        <textarea
          id="fake"
          value={value}
          onChange={(e) => setText(e.target.value.slice(0, 2000))}
          rows={5}
          className="mt-6 w-full resize-y rounded-2xl bg-ink-900 p-5 text-[18px] leading-relaxed text-text ring-1 ring-line-strong focus:outline-none focus:ring-acid/60"
        />
        {m && (
          <section aria-live="polite" className="mt-6">
            <p className="text-[17px] text-text">{BAND[m.band]}</p>
            <p className="mt-1 font-mono text-[13px] text-faint tabular">
              match {Math.round(m.total * 100)}% · links at {Math.round(m.joinThreshold * 100)}%{m.changes.length ? ` · changes: ${m.changes.join(", ")}` : ""}
            </p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {(Object.keys(SIGNAL) as (keyof typeof SIGNAL)[]).map((k) => {
                const sg = m.signals[k];
                return (
                  <li key={k} title={sg.note} className="rounded-full px-3 py-1 text-[13px] ring-1 ring-line">
                    <span className={sg.status === "ok" && sg.score > 0.3 ? "text-acid" : "text-dim"}>{SIGNAL[k]}</span>{" "}
                    <span className="font-mono text-faint tabular">{sg.status === "ok" ? `${Math.round(sg.score * 100)}%` : "Not checked"}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
