"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Brain, Loader2, CalendarClock, Languages, MapPin, Megaphone, Shuffle, Tag, Trophy, Undo2 } from "lucide-react";
import { callOf } from "@/engine/contracts/call";
import { addUrgency, changeDate, changePlace, shuffleSentences, swapBrand, type MutationOutcome } from "@/engine/hooks";
import { HowChecked } from "@/components/shell/HowChecked";
import { useCaseDrop } from "@/lib/caseDrop";
import { wordDiff } from "@/lib/diff";
import { getEngine } from "@/lib/engineClient";
import { joinWords } from "@/lib/story";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import { GAZETTEER } from "@/simulator/world";
import type { MatchReply } from "@/workers/protocol";
import { ImageBench, NO_OPS, type ImageOps } from "./ImageBench";

const BAND = {
  same: { line: "Still the same story. Echelon would link this and inherit the verdict.", color: "var(--real)" },
  mutated: { line: "Mutated version. Echelon would link it and re-check this branch.", color: "var(--signal-amber)" },
  new: { line: "Link broken. This now reads as a new story.", color: "var(--blood-text)" },
  unsure: { line: "Can't tell yet. The wording is different, and the meaning has not been compared.", color: "var(--signal-amber)" },
} as const;
const nameOf = (id: string) => GAZETTEER.find((g) => g.id === id)?.forms[0] ?? id.replace(/^\w+:/, "").replace(/-/g, " ");
const SIGNAL = { text: "Text fingerprint", meaning: "Meaning", entities: "Names and places", image: "Image hash" } as const;
const BEST_KEY = "echelon-fool-best";

/** Try to fool it: edit a known fake live and watch whether Echelon keeps hold of it. */
export function Mutate() {
  const stories = useWarRoom((s) => s.analysis?.stories ?? []);
  const placeholders = useWarRoom((s) => s.placeholderSrcs);
  const params = useSearchParams();
  const router = useRouter();
  const fallback = useMemo(
    () => [...stories].filter((s) => !s.fromUpload && s.verdict?.label === "coordinated_campaign" && !s.verdict.abstained).sort((a, b) => b.posts - a.posts)[0] ?? stories[0],
    [stories],
  );
  const storyId = params.get("story") ?? fallback?.id ?? "";
  const story = stories.find((s) => s.id === storyId);

  const [text, setText] = useState<string | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [ops, setOps] = useState<ImageOps>(NO_OPS);
  const [blob, setBlob] = useState<Blob | null>(null);
  // Counts the asks, so a download that failed can be tried again.
  const [asked, setAsked] = useState(0);
  const useModel = asked > 0;
  const [reading, setReading] = useState(false);
  const [m, setM] = useState<MatchReply | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [edits, setEdits] = useState(0);
  const [brokeAt, setBrokeAt] = useState<number | null>(null);
  const [best, setBest] = useState(() => (typeof window === "undefined" ? 0 : Number(localStorage.getItem(BEST_KEY) ?? 0)));
  // The game is about fakes, so genuine and undecided stories stay out of the list unless one was opened from its case file.
  const isFake = (s: (typeof stories)[number]) => !!s.verdict && ["fake", "misleading"].includes(callOf(s.verdict.label, s.verdict.abstained));
  const choices = stories.filter((s) => s.id === storyId || isFake(s));
  const what = !story || isFake(story) ? "The fake" : "The story";
  const original = story?.claim ?? "";
  const value = text ?? original;
  const claimPostId = story?.claimPostId;

  // The story's image, if it has a real one, for the image bench.
  useEffect(() => {
    if (!storyId) return;
    let gone = false;
    void getEngine()
      .story(storyId)
      .then((d) => {
        if (gone || !d) return;
        // The picture that goes with the words on screen, which may be a later version than the first post.
        const shown = d.posts.find((p) => p.id === claimPostId) ?? d.posts.find((p) => p.id === d.journey.rootPostId);
        const withImg = [shown, ...d.posts].find((p) => p?.media.some((x) => x.type === "image" && !placeholders.has(x.src)));
        setImage(withImg?.media.find((x) => x.type === "image")?.src ?? null);
      });
    return () => {
      gone = true;
    };
  }, [storyId, claimPostId, placeholders]);

  // Live match, in the worker, about 200 ms after the last change.
  const lastKey = useRef("");
  const editsRef = useRef(0);
  const brokeRef = useRef<number | null>(null);
  const seq = useRef(0);
  const imageEdited = ops.crop || ops.caption || ops.recolour;
  useEffect(() => {
    if (!storyId || !value.trim()) return;
    const my = ++seq.current;
    const id = window.setTimeout(() => {
      const key = `${storyId}|${value}|${JSON.stringify(ops)}`;
      if (lastKey.current && lastKey.current.split("|")[0] === storyId && key !== lastKey.current) editsRef.current++;
      lastKey.current = key;
      const n = editsRef.current;
      void getEngine()
        .match(storyId, { text: value, image: image && blob ? blob : undefined, useModel })
        .then((r) => {
          if (my !== seq.current) return;
          setM(r);
          setReading(false);
          setEdits(n);
          // Keep score: the most edits made before the link broke.
          if (r?.band === "new" && n > 0 && brokeRef.current === null) {
            brokeRef.current = n;
            setBrokeAt(n);
            if (n > Number(localStorage.getItem(BEST_KEY) ?? 0)) {
              localStorage.setItem(BEST_KEY, String(n));
              setBest(n);
            }
          }
        });
    }, 200);
    return () => window.clearTimeout(id);
  }, [storyId, value, blob, image, ops, useModel, asked]);

  const reset = useCallback(() => {
    setText(null);
    setOps(NO_OPS);
    setEdits(0);
    setBrokeAt(null);
    editsRef.current = 0;
    brokeRef.current = null;
    setNote(null);
    lastKey.current = "";
  }, []);

  const apply = async (fn: (t: string) => MutationOutcome | null | Promise<MutationOutcome | null>) => {
    const r = await fn(value);
    if (!r) return setNote("No Hindi version of this story exists to use.");
    setNote(r.note);
    if (r.changed) setText(r.text);
  };
  const quick: { label: string; Icon: typeof Tag; run: () => void }[] = [
    { label: "Change the date", Icon: CalendarClock, run: () => void apply(changeDate) },
    { label: "Swap the brand name", Icon: Tag, run: () => void apply((t) => swapBrand(t, GAZETTEER)) },
    { label: 'Add "URGENT!!"', Icon: Megaphone, run: () => void apply(addUrgency) },
    { label: "Translate to Hindi", Icon: Languages, run: () => void apply(() => getEngine().hindiVersion(storyId)) },
    { label: "Shuffle sentences", Icon: Shuffle, run: () => void apply(shuffleSentences) },
    { label: "Change the place", Icon: MapPin, run: () => void apply((t) => changePlace(t, GAZETTEER)) },
  ];

  const band = m ? BAND[m.band] : null;
  const denies = !!m?.disputes && (m.band === "same" || m.band === "mutated");
  const compareMeaning = () => {
    setReading(true);
    setAsked((n) => n + 1);
  };
  const diff = m && m.band === "new" ? wordDiff(original, value) : null;
  // A full rewrite reads better as the new text than as a tangle of crossings-out.
  const kept = diff ? diff.filter((d) => d.op === "same").reduce((n, d) => n + d.text.trim().length, 0) / Math.max(1, original.length) : 0;
  const handOff = () => {
    if (!story) return;
    const file = image && imageEdited && blob ? new File([blob], "edited.jpg", { type: "image/jpeg" }) : null;
    useCaseDrop.getState().setHandoff({ storyId: story.id, text: value, file });
    router.push(`/case/${story.id}`);
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[920px] px-6 py-6">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-[13px] text-dim" htmlFor="story-pick">
            {what}
          </label>
          <select
            id="story-pick"
            value={storyId}
            onChange={(e) => {
              reset();
              router.replace(`/mutate?story=${e.target.value}`);
            }}
            className="w-full min-w-0 rounded-lg sm:w-auto sm:max-w-[480px] sm:flex-1 bg-ink-900 px-3 py-2 text-[14px] text-text ring-1 ring-line"
          >
            {choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.claim.slice(0, 80)}
              </option>
            ))}
          </select>
          {story && <HowChecked storyId={story.id} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-dim ring-1 ring-line hover:text-text" />}
        </div>

        {/* The hero: the fake itself, editable */}
        <div className="mt-5 rounded-2xl bg-ink-900 p-5 ring-1 transition-[box-shadow] duration-300" style={{ boxShadow: band ? `0 0 0 1px ${band.color}, 0 0 60px -28px ${band.color}` : undefined }}>
          <label htmlFor="fake" className="sr-only">
            {what}, edit it
          </label>
          <textarea
            id="fake"
            value={value}
            onChange={(e) => {
              setText(e.target.value.slice(0, 2000));
              setNote(null);
            }}
            rows={4}
            className="w-full resize-y bg-transparent text-[clamp(1.05rem,1.6vw,1.3rem)] leading-relaxed text-text focus:outline-none"
          />
          {image && (
            <div className="mt-4 border-t border-line pt-4">
              <ImageBench src={image} ops={ops} onOps={setOps} onBlob={setBlob} />
            </div>
          )}
        </div>

        {/* Quick mutations */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {quick.map((q) => (
            <button key={q.label} type="button" onClick={q.run} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-dim ring-1 ring-line transition-colors hover:bg-ink-800 hover:text-text">
              <q.Icon className="size-3.5" aria-hidden />
              {q.label}
            </button>
          ))}
          {(text !== null || imageEdited) && (
            <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-faint hover:text-text">
              <Undo2 className="size-3.5" aria-hidden />
              Start over
            </button>
          )}
        </div>
        <p className="mt-2 min-h-[1.3em] font-mono text-[12px] text-faint" aria-live="polite">
          {note}
        </p>

        {/* The match meter */}
        {m && band && (
          <section aria-live="polite" aria-label="Match to the original story" className="mt-4">
            <p className="font-display text-[clamp(1.1rem,1.7vw,1.4rem)] font-medium" style={{ color: band.color }}>
              {denies ? "The same story, but yours denies it. Echelon would link it, check it on its own, and not pass the verdict on." : band.line}
            </p>
            {denies && <p className="mt-1 text-[13px] text-dim">Read as a denial because it says “{m.disputes}”.</p>}
            {m.band === "unsure" && (
              <div className="mt-2 text-[14px] leading-relaxed text-dim">
                <p>
                  It names {joinWords(m.sharedNames.map(nameOf))}, like the original. That is not enough on its own to call it the same story, and not a reason to call it a different one.
                </p>
                {useModel && !reading && m.signals.meaning.note && <p className="mt-1 text-amber">{m.signals.meaning.note}</p>}
                <button
                  type="button"
                  disabled={reading}
                  onClick={compareMeaning}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-acid px-3.5 py-2 text-[14px] font-semibold text-void hover:brightness-110 disabled:opacity-60"
                >
                  {reading ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Brain className="size-4" aria-hidden />}
                  {reading ? "Comparing the meaning…" : "Compare the meaning (one download, about 110 MB)"}
                </button>
              </div>
            )}
            <div className="relative mt-4 h-3 rounded-full bg-ink-800" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.total * 100)} aria-label="Match">
              <div className="h-full rounded-full transition-[width,background-color] duration-300 ease-out" style={{ width: `${Math.max(2, m.total * 100)}%`, background: band.color, boxShadow: `0 0 14px ${band.color}` }} />
              <span className="absolute -top-1.5 h-6 w-0.5 bg-text" style={{ left: `${m.joinThreshold * 100}%` }} aria-hidden />
              <span className="absolute top-5 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] text-dim" style={{ left: `${m.joinThreshold * 100}%` }}>
                links at {Math.round(m.joinThreshold * 100)}%
              </span>
            </div>
            <p className="mt-7 font-mono text-[12px] text-faint tabular">
              {m.band === "unsure" ? `match so far ${Math.round(m.total * 100)}%, without the meaning, which counts for half` : `match ${Math.round(m.total * 100)}%`}{m.changes.length ? ` · reads as: ${m.changes.join(", ").replace("_", " ")}` : ""}
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {(Object.keys(SIGNAL) as (keyof typeof SIGNAL)[]).map((k) => {
                const sg = m.signals[k];
                const on = sg.status === "ok" && sg.score >= 0.3;
                return (
                  <li key={k} title={sg.note} className={cn("rounded-full px-3 py-1 text-[13px] ring-1 transition-all duration-300", on ? "bg-real/10 ring-real/40" : "ring-line")}>
                    <span className={on ? "text-real" : "text-dim"}>{SIGNAL[k]}</span>{" "}
                    <span className="font-mono text-faint tabular">{sg.status === "ok" ? `${Math.round(sg.score * 100)}%` : "Not checked"}</span>
                  </li>
                );
              })}
              {m.signals.meaning.status !== "ok" && !useModel && m.band !== "unsure" && (
                <li>
                  <button type="button" onClick={compareMeaning} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] text-dim ring-1 ring-dashed ring-line hover:text-text">
                    <Brain className="size-3.5" aria-hidden />
                    Check meaning too (downloads a 110 MB model once)
                  </button>
                </li>
              )}
            </ul>

            {diff && (
              <div className="mt-6 rounded-xl bg-ink-900 p-4 ring-1 ring-line">
                <p className="text-[13px] text-dim">{kept < 0.25 ? "You rewrote it completely" : "What you changed"}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-text">
                  {kept < 0.25 ? value : diff.map((d, i) =>
                    d.op === "same" ? <span key={i}>{d.text}</span> : d.op === "add" ? <ins key={i} className="rounded bg-amber/15 text-amber no-underline">{d.text}</ins> : <del key={i} className="text-faint line-through">{d.text}</del>,
                  )}
                </p>
                <p className="mt-3 text-[13px] leading-relaxed text-dim">
                  {m.sharedNames.length > 0
                    ? `It still names ${joinWords(m.sharedNames.map(nameOf))}, but what it says is too far from the original to link. If your text still means the same thing, Echelon missed it.`
                    : m.signals.meaning.status === "ok"
                      ? "It names none of the places or organisations in the original, and its meaning is too far away to link. If your text still means the same thing, Echelon missed it."
                      : "It names none of the places or organisations in the original. Its meaning was not compared, so if it still says the same thing in other words, Echelon could have missed it."}
                </p>
              </div>
            )}
          </section>
        )}

        {/* Score and hand-off */}
        <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-line pt-4">
          <p className="text-[15px] text-text">
            {edits === 0
              ? "Edit the text or press a button. Can you make Echelon lose track of it?"
              : brokeAt !== null && m?.band === "new"
                ? `You made ${edits} ${edits === 1 ? "edit" : "edits"}. The link broke after ${brokeAt}.`
                : m?.band === "unsure"
                ? `You made ${edits} ${edits === 1 ? "edit" : "edits"}. Not settled until the meaning is compared.`
                : `You made ${edits} ${edits === 1 ? "edit" : "edits"}. Echelon still linked it.`}
          </p>
          {best > 0 && (
            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-faint">
              <Trophy className="size-3.5" aria-hidden />
              Most edits before the link broke: {best}
            </span>
          )}
          {story && m && (m.band === "same" || m.band === "mutated") && (text !== null || imageEdited) && (
            <button type="button" onClick={handOff} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-acid px-3.5 py-2 text-[14px] font-semibold text-void hover:brightness-110">
              Add this version to the case file
              <ArrowRight className="size-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
