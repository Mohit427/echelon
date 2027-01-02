"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Download, Forward, RotateCcw, Users } from "lucide-react";
import { PlatformMark } from "@/components/platform/PlatformMark";
import { HowChecked } from "@/components/shell/HowChecked";
import { getEngine } from "@/lib/engineClient";
import { nf } from "@/lib/format";
import { VERDICT } from "@/lib/verdict";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import { RELAY_GROUPS } from "@/simulator/groups";
import type { ForwarderPath } from "@/workers/protocol";
import { CounterCard } from "./CounterCard";

const firstSentence = (t: string) => (t.match(/^.*?[.।!?](\s|$)/)?.[0] ?? t).trim();

/** Play the Forwarder: forward a message group by group and watch where Echelon catches it. */
export function Forwarder() {
  const stories = useWarRoom((s) => s.analysis?.stories ?? []);
  const reduce = useReducedMotion();
  // A short menu of real stories: the fever-tablet scare first, then contrasting cases.
  const menu = useMemo(() => {
    const feed = stories.filter((s) => !s.fromUpload);
    const pick = (re: RegExp) => feed.find((s) => re.test(s.claim));
    const authentic = feed.find((s) => s.verdict?.label === "likely_authentic" && !s.verdict.abstained);
    const list = [pick(/tablet/i), pick(/Water Board/i), pick(/fishing boats|fishermen/i), authentic].filter((s, i, a): s is NonNullable<typeof s> => !!s && a.indexOf(s) === i);
    return list.length ? list : feed.slice(0, 4);
  }, [stories]);

  const [storyId, setStoryId] = useState<string | null>(null);
  const story = stories.find((s) => s.id === (storyId ?? menu[0]?.id));
  const [chosen, setChosen] = useState<string[]>([]);
  const [path, setPath] = useState<ForwarderPath | null>(null);
  const [picking, setPicking] = useState(false);
  const [done, setDone] = useState(false);
  const [off, setOff] = useState(false);
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [reason, setReason] = useState<{ en: string; hi: string } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);

  useEffect(() => {
    if (!story) return;
    let gone = false;
    void getEngine()
      .verification(story.id)
      .then((r) => {
        const v = r?.result.verdict;
        if (!gone && v) setReason({ en: firstSentence(v.explanationEn), hi: firstSentence(v.explanationHi) });
      });
    return () => {
      gone = true;
    };
  }, [story]);

  // The whole chain once, so stopping early can still say where Echelon would have caught it.
  const [full, setFull] = useState<ForwarderPath | null>(null);
  useEffect(() => {
    if (!story) return;
    let gone = false;
    void getEngine()
      .forwarder(story.id, RELAY_GROUPS.map((g) => g.id))
      .then((p) => !gone && setFull(p));
    return () => {
      gone = true;
    };
  }, [story]);

  useEffect(() => {
    if (!story || !chosen.length) return;
    let gone = false;
    void getEngine()
      .forwarder(story.id, chosen)
      .then((p) => !gone && setPath(p));
    return () => {
      gone = true;
    };
  }, [story, chosen]);

  const restart = (id?: string) => {
    if (id) setStoryId(id);
    setChosen([]);
    setPath(null);
    setDone(false);
    setOff(false);
    setPicking(false);
  };

  if (!story) return null;
  const hops = path && chosen.length ? path.hops.slice(0, chosen.length) : [];
  const last = hops[hops.length - 1] ?? null;
  const catchHop = off ? null : (path?.catchHop ?? null);
  const label = path?.flaggedLabel ?? story.verdict?.label ?? "unverified";
  const caughtNow = !!last && catchHop === last.hop;
  const caughtBefore = !!last && catchHop !== null && catchHop < last.hop;
  // The text as it reads in this group: the latest real change carried along the path so far.
  const textNow = [...hops].reverse().find((h) => h.change)?.change?.text ?? story.origin?.text ?? story.claim;
  const remaining = RELAY_GROUPS.filter((g) => !chosen.includes(g.id));
  const reached = last?.totalReach ?? 0;
  const ahead = catchHop ? hops.filter((h) => h.hop >= catchHop).reduce((n, h) => n + h.reach, 0) : 0;
  const finished = done || remaining.length === 0;

  const save = async () => {
    if (!card.current) return;
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(card.current, { pixelRatio: 2, backgroundColor: "#060304" });
      const a = document.createElement("a");
      a.href = url;
      a.download = `echelon-counter-card-${story.id}-${lang}.png`;
      a.click();
      setSaveNote(null);
    } catch (e) {
      setSaveNote(`Could not make the image (${(e as Error).message}).`);
    }
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)] gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_340px_1fr]">
        {/* Left: which message */}
        <section aria-labelledby="fw-pick-h" className="space-y-3">
          <h2 id="fw-pick-h" className="text-[13px] text-faint">
            The message you received
          </h2>
          {menu.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => restart(s.id)}
              aria-pressed={s.id === story.id}
              className={cn("block w-full rounded-xl p-3 text-left text-[13px] leading-snug ring-1 transition-colors", s.id === story.id ? "bg-ink-800 text-text ring-relay/60" : "text-dim ring-line hover:text-text")}
            >
              <span lang={s.claimLang} className="line-clamp-2">
                {s.claim}
              </span>
            </button>
          ))}
          <HowChecked storyId={story.id} />
        </section>

        {/* Centre: the phone */}
        <section aria-label="Relay, a fictional chat app" className="relative mx-auto h-[min(600px,calc(100dvh-150px))] min-h-[470px] w-full max-w-[340px] overflow-hidden rounded-[38px] bg-[#0b0506] p-2.5 shadow-[0_30px_80px_-30px_var(--p-relay)] ring-1 ring-relay/40">
          <div className="flex h-full flex-col overflow-hidden rounded-[30px] bg-[#14090b]">
            <header className="flex items-center gap-2.5 bg-[#231014] px-4 pb-3 pt-5">
              <PlatformMark platform="relay" size={20} />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-white">{last ? last.group.name : "Kavi"}</p>
                <p className="text-[12px] text-relay/80">{last ? `${last.group.members} members` : "online"}</p>
              </div>
              {last && <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 font-mono text-[12px] text-white/80">hop {last.hop}</span>}
            </header>
            <div className="relative min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4" aria-live="polite">
              <AnimatePresence mode="popLayout">
                <motion.div
                  key={`msg-${chosen.length}`}
                  initial={reduce ? false : { y: 60, opacity: 0, scale: 0.92 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={reduce ? undefined : { y: -260, x: 40, opacity: 0, scale: 0.6, rotate: -6 }}
                  transition={{ type: "spring", stiffness: 260, damping: 26 }}
                  className={cn("max-w-[88%] rounded-2xl px-3 py-2 text-[14px] leading-snug text-white", last ? "ml-auto rounded-br-md bg-[#6b1f2a]" : "rounded-bl-md bg-[#2c1519]")}
                >
                  <p className="mb-1 flex items-center gap-1 text-[12px] italic text-white/55">
                    <Forward className="size-3" aria-hidden />
                    {last ? "Forwarded by you" : "Forwarded many times"}
                  </p>
                  <p lang={/[ऀ-ॿ]/.test(textNow) ? "hi" : "en"}>{textNow}</p>
                  {last?.change && <p className="mt-1.5 rounded bg-amber/15 px-1.5 py-0.5 text-[12px] text-amber">changed in transit: {last.change.labels.join(", ").replace("_", " ")}</p>}
                </motion.div>
              </AnimatePresence>
              {caughtNow && reason && (
                <motion.div initial={reduce ? false : { y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5, type: "spring", stiffness: 200, damping: 22 }}>
                  <p className="mb-1 text-[12px] text-white/60">Echelon · just now</p>
                  <CounterCard ref={card} label={label} reason={lang === "en" ? reason.en : reason.hi} lang={lang} />
                </motion.div>
              )}
              {caughtBefore && <p className="text-center text-[12px] text-white/50">Echelon&apos;s card reached this chain at hop {catchHop}.</p>}
            </div>
            <footer className="relative border-t border-white/10 bg-[#231014] p-3">
              {!finished ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => setPicking(true)} className="flex-1 rounded-full bg-relay px-4 py-2.5 text-[14px] font-semibold text-[#14090b] hover:brightness-110">
                    <Forward className="mr-1.5 inline size-4" aria-hidden />
                    Forward
                  </button>
                  {chosen.length > 0 && (
                    <button type="button" onClick={() => setDone(true)} className="rounded-full px-3 text-[13px] text-white/70 ring-1 ring-white/20 hover:text-white">
                      Stop here
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-center text-[13px] text-white/70">You stopped forwarding.</p>
              )}
              <AnimatePresence>
                {picking && (
                  <motion.div
                    initial={reduce ? false : { y: "100%" }}
                    animate={{ y: 0 }}
                    exit={reduce ? undefined : { y: "100%" }}
                    transition={{ type: "spring", stiffness: 320, damping: 32 }}
                    className="absolute inset-x-0 bottom-0 z-10 rounded-t-2xl bg-[#2c1519] p-3"
                    role="dialog"
                    aria-label="Forward to a group"
                  >
                    <p className="mb-2 px-1 text-[12px] text-white/60">Forward to…</p>
                    {remaining.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setPicking(false);
                          setChosen([...chosen, g.id]);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-[14px] text-white hover:bg-white/5"
                      >
                        <span className="grid size-8 place-items-center rounded-full bg-relay/20 text-relay">
                          <Users className="size-4" aria-hidden />
                        </span>
                        <span className="flex-1">{g.name}</span>
                        <span className="font-mono text-[12px] text-white/50">{g.members}</span>
                      </button>
                    ))}
                    <button type="button" onClick={() => setPicking(false)} className="mt-1 w-full rounded-xl py-2 text-[13px] text-white/60 hover:text-white">
                      Cancel
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </footer>
          </div>
        </section>

        {/* Right: the spread, hop by hop */}
        <section aria-labelledby="fw-spread-h" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="fw-spread-h" className="text-[13px] text-faint">
              Where it went
            </h2>
            <div className="flex rounded-full p-0.5 text-[12px] ring-1 ring-line" role="group" aria-label="Card language">
              {(["en", "hi"] as const).map((l) => (
                <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={cn("rounded-full px-2.5 py-1", lang === l ? "bg-ink-800 text-text" : "text-dim")}>
                  {l === "en" ? "English" : "हिंदी"}
                </button>
              ))}
            </div>
          </div>
          <ol className="relative space-y-2 pl-5 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-px before:bg-line-strong">
            <li className="relative text-[13px] text-dim">
              <span className="absolute -left-5 top-1 size-3.5 rounded-full bg-ink-800 ring-1 ring-line-strong" aria-hidden />
              You received it
            </li>
            {hops.map((h) => {
              const isCatch = catchHop === h.hop;
              const afterCatch = catchHop !== null && h.hop > catchHop;
              return (
                <motion.li key={h.hop} initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="relative">
                  <span
                    className="absolute -left-5 top-1.5 rounded-full"
                    style={{ width: 14, height: 14, background: isCatch ? VERDICT[label].color : afterCatch ? "var(--ink-800)" : "var(--p-relay)", boxShadow: isCatch ? `0 0 12px ${VERDICT[label].color}` : undefined }}
                    aria-hidden
                  />
                  <p className="text-[14px] text-text">
                    {h.group.name} <span className="font-mono text-[12px] text-faint tabular">+{h.reach}</span>
                  </p>
                  <p className="font-mono text-[12px] text-faint tabular">
                    {nf.format(h.totalReach)} reached so far
                    {h.change ? ` · changed: ${h.change.labels.join(", ").replace("_", " ")}` : ""}
                  </p>
                  {isCatch && <p className="mt-0.5 text-[12px] font-medium" style={{ color: VERDICT[label].color }}>Echelon catches it here</p>}
                </motion.li>
              );
            })}
          </ol>
          {!hops.length && <p className="text-[13px] text-dim">Press Forward and pick a group. Each hop lands when the real story reached that many copies.</p>}

          {finished && path && (
            <div className="space-y-3 rounded-xl bg-ink-900 p-4 ring-1 ring-line">
              <p className="text-[15px] leading-snug text-text">
                {catchHop && catchHop <= hops.length
                  ? `You reached about ${nf.format(reached)} people in ${hops.length} ${hops.length === 1 ? "hop" : "hops"}. Echelon flagged it at hop ${catchHop}, before it reached ${nf.format(ahead)} of them.`
                  : off
                    ? `With Echelon off, about ${nf.format(reached)} people got it in ${hops.length} ${hops.length === 1 ? "hop" : "hops"}, and no card followed it.`
                    : full?.catchHop
                      ? `You reached about ${nf.format(reached)} people in ${hops.length} ${hops.length === 1 ? "hop" : "hops"} and stopped before Echelon's flag. It catches this story at hop ${full.catchHop}.`
                      : `You reached about ${nf.format(reached)} people. Echelon did not flag this story, so no card followed it.`}
              </p>
              {path.catchHop !== null && (
                <label className="flex items-center gap-2 text-[13px] text-dim">
                  <input type="checkbox" checked={off} onChange={(e) => setOff(e.target.checked)} className="accent-[var(--acid)]" />
                  What if Echelon was off?
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <Link href={`/case/${story.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-acid px-3 py-1.5 text-[13px] font-semibold text-void">
                  Open the case file
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
                <button type="button" onClick={() => restart(menu[(menu.findIndex((s) => s.id === story.id) + 1) % menu.length]?.id)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-dim ring-1 ring-line hover:text-text">
                  <RotateCcw className="size-3.5" aria-hidden />
                  Play again with another story
                </button>
                {reason && full?.catchHop && (
                  <button type="button" onClick={() => void save()} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-dim ring-1 ring-line hover:text-text">
                    <Download className="size-3.5" aria-hidden />
                    Download the counter-card
                  </button>
                )}
              </div>
              {saveNote && <p className="text-[12px] text-blood">{saveNote}</p>}
            </div>
          )}
          <p className="text-[12px] text-faint">Groups and their sizes are simulation assumptions. Hops and changes come from the real story.</p>
        </section>
      </div>
      {/* Off-screen copy of the card, so it can be saved even when the chat no longer shows it. */}
      {reason && full?.catchHop && !caughtNow && (
        <div className="pointer-events-none fixed -left-[2000px] top-0" aria-hidden>
          <CounterCard ref={card} label={label} reason={lang === "en" ? reason.en : reason.hi} lang={lang} />
        </div>
      )}
    </main>
  );
}
