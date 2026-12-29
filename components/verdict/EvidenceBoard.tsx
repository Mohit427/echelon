"use client";
import { useMemo, useState } from "react";
import { CircleDashed } from "lucide-react";
import type { Evidence, Post } from "@/engine/contracts";
import { terms } from "@/engine/retrieval/bm25";
import { useWarRoom } from "@/lib/warRoom";
import { AGENT } from "@/lib/verdict";
import { cn } from "@/lib/utils";
import { CompareSlider } from "./CompareSlider";

const imageOf = (p: Post | undefined) => {
  const m = p?.media[0];
  return m ? (m.type === "video" ? (m.poster ?? m.src) : m.src) : null;
};

function Panel({ id, title, sub, children }: { id: string; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-line pt-6">
      <h3 id={id} className="font-display text-[16px] font-medium text-text">
        {title}
      </h3>
      <p className="mb-4 mt-1 max-w-[68ch] text-[13px] leading-relaxed text-dim">{sub}</p>
      {children}
    </section>
  );
}

/** Post text with the words that matched the fact-check marked. */
function Highlighted({ text, words, lang }: { text: string; words: Set<string> }& { lang: string }) {
  const parts = text.split(/([\p{L}\p{M}\p{N}]+)/u);
  return (
    <p lang={lang} className="text-[15px] leading-relaxed text-text">
      {parts.map((w, i) =>
        words.has(w.toLowerCase().normalize("NFC")) ? (
          <mark key={i} className="rounded-sm bg-acid/20 px-0.5 text-text">
            {w}
          </mark>
        ) : (
          <span key={i}>{w}</span>
        ),
      )}
    </p>
  );
}

const DIRECTION: Record<Evidence["direction"], string> = {
  supports_false: "Points to misleading",
  supports_true: "Points to genuine",
  neutral: "No lean either way",
};

const RATING_COLOR = { false: "var(--blood-text)", misleading: "var(--signal-amber)", true: "var(--acid-lime)" } as const;

function signalName(s: string) {
  if (s === "patient_zero") return "Who posted it first";
  return s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export function EvidenceBoard() {
  const record = useWarRoom((s) => s.record);
  const story = useWarRoom((s) => s.story);
  const analysis = useWarRoom((s) => s.analysis);
  const [opacity, setOpacity] = useState(0.75);
  const posts = useMemo(() => new Map(story?.posts.map((p) => [p.id, p])), [story]);
  if (!record || !story || !analysis) return null;
  const ev = record.result.evidence;
  const top = new Set(record.result.verdict.topEvidenceIds);
  const find = (signal: string) => ev.find((e) => e.signal === signal && e.status === "ok");

  const archiveHit = find("archive_match");
  const archived = archiveHit?.artifacts.matchedItemId ? analysis.archive.find((a) => a.id === archiveHit.artifacts.matchedItemId) : undefined;
  const edit = find("image_edit_lineage");
  const rootImg = imageOf(posts.get(story.journey.rootPostId));
  // The last edit shows the most change (a stamped headline over a crop).
  const editedImg = edit ? imageOf(posts.get(edit.postIds.at(-1)!)) : null;
  const ela = find("error_level");
  const elaImg = ela ? imageOf(posts.get(ela.postIds[0])) : null;
  const fc = find("fact_check_match");
  const fcRec = fc?.artifacts.matchedItemId ? analysis.factChecks.find((f) => f.id === fc.artifacts.matchedItemId) : undefined;
  const fcPost = fc ? posts.get(fc.postIds[0]) : undefined;
  const live = ev.find((e) => e.signal === "live_fact_check");

  const byAgent = Object.keys(AGENT).map((name) => ({ name: name as keyof typeof AGENT, items: ev.filter((e) => e.agent === name) })).filter((g) => g.items.length);

  return (
    <div className="mt-10 space-y-10">
      {archived && archiveHit && imageOf(posts.get(archiveHit.postIds[0])) && (
        <Panel id="ev-source" title="The original, from the archive" sub={`Drag the divider. Left is the photo as ${archived.outlet} published it in ${archived.year}; right is how it is being shared today.`}>
          <CompareSlider
            before={{ src: archived.src, alt: archived.caption }}
            after={{ src: imageOf(posts.get(archiveHit.postIds[0]))!, alt: "The photo as shared today" }}
            beforeLabel={`Archive, ${archived.year}`}
            afterLabel="Shared today"
          />
          <p className="mt-2 text-[13px] text-dim">Archive caption: {archived.caption}</p>
        </Panel>
      )}

      {!archived && edit && rootImg && editedImg && rootImg !== editedImg && (
        <Panel id="ev-edit" title="Before and after the edit" sub="Drag the divider. Left is the image as it was first posted; right is the edited version that spread.">
          <CompareSlider before={{ src: rootImg, alt: "Original image" }} after={{ src: editedImg, alt: "Edited image" }} beforeLabel="Original" afterLabel="Edited" />
        </Panel>
      )}

      {ela?.artifacts.heatmap && elaImg && (
        <Panel
          id="ev-heat"
          title="Compression map"
          sub="Red marks areas that re-compress unlike the rest of the image, which edits often leave behind. Error level analysis is a weak signal: text, edges and re-saves light up too."
        >
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-ink-900 ring-1 ring-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={elaImg} alt="The most shared image in this story" className="absolute inset-0 size-full object-contain" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ela.artifacts.heatmap} alt="" className="absolute inset-0 size-full object-contain [image-rendering:pixelated]" style={{ opacity }} />
          </div>
          <label className="mt-3 flex items-center gap-3 text-[13px] text-dim">
            Map opacity
            <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-40 accent-[var(--acid)]" />
            <span className="tabular">{Math.round(opacity * 100)}%</span>
          </label>
        </Panel>
      )}

      <Panel
        id="ev-claim"
        title="The claim against published fact-checks"
        sub={`Claim Check compared every version of this story with ${analysis.factChecks.length} articles from the fictional Velmora Fact Desk, by meaning and by shared words${live ? ", and searched real fact-checkers for your upload" : ""}.`}
      >
        {fc && fcRec && fcPost ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-[12px] text-faint">The post, with the words it shares with the fact-check marked</p>
              <Highlighted text={fcPost.text} lang={fcPost.lang} words={new Set((fc.artifacts.graphNodeIds ?? []).flatMap((w) => [w, ...terms(w)]))} />
            </div>
            <div className="rounded-lg bg-ink-800 p-4 ring-1 ring-line">
              <p className="text-[12px] text-faint">
                {fcRec.outlet}, {fcRec.published}
              </p>
              <p className="mt-1 text-[14px] font-medium" style={{ color: RATING_COLOR[fcRec.rating] }}>
                Rated {fcRec.rating}
              </p>
              <p lang={fcRec.lang} className="mt-2 text-[14px] leading-relaxed text-text">
                {fcRec.claim}
              </p>
              <p lang={fcRec.lang} className="mt-2 text-[13px] leading-relaxed text-dim">
                {fcRec.summary}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-[14px] text-dim">No article from the fictional desk matches this story. That says nothing either way.</p>
        )}
        {live && (
          <div className="mt-6 border-t border-line pt-5">
            <p className="mb-2 text-[12px] text-faint">Fact-checkers worldwide, searched with the text of your upload (Google Fact Check Tools)</p>
            {live.status !== "ok" ? (
              <p className="text-[14px] text-dim">Not checked: {live.reason}</p>
            ) : live.artifacts.source ? (
              <div className="rounded-lg bg-ink-800 p-4 ring-1 ring-line">
                <p className="text-[12px] text-faint">
                  {live.artifacts.source.publisher}
                  {live.artifacts.source.reviewDate && `, ${live.artifacts.source.reviewDate.slice(0, 10)}`}
                </p>
                <p className="mt-1 text-[14px] font-medium" style={{ color: live.direction === "supports_false" ? "var(--blood-text)" : live.direction === "supports_true" ? "var(--v-likely-authentic)" : "var(--text-dim)" }}>
                  Rated &ldquo;{live.artifacts.source.rating}&rdquo;
                </p>
                <p className="mt-2 text-[14px] leading-relaxed text-text">{live.artifacts.source.claim}</p>
                <p className="mt-2 text-[13px] leading-relaxed text-dim">{live.reason}</p>
                <a href={live.artifacts.source.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-3 inline-block text-[13px] text-acid underline-offset-2 hover:underline">
                  Read the fact-check
                </a>
              </div>
            ) : (
              <p className="text-[14px] text-dim">{live.reason}</p>
            )}
          </div>
        )}
      </Panel>

      <Panel id="ev-all" title="Every record" sub="What each agent found, how strongly, and why. Records marked not checked carry no weight in the verdict.">
        <div className="space-y-6">
          {byAgent.map((g) => (
            <div key={g.name}>
              <p className="mb-2 flex items-center gap-2 text-[13px] font-medium text-text">
                {(() => {
                  const I = AGENT[g.name].Icon;
                  return <I className="size-4 text-dim" aria-hidden />;
                })()}
                {AGENT[g.name].title}
              </p>
              <ul className="divide-y divide-line rounded-lg ring-1 ring-line">
                {g.items.map((e) => (
                  <li key={e.id} className={cn("px-4 py-3", top.has(e.id) && "bg-ink-800")}>
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-[14px] text-text">{signalName(e.signal)}</span>
                      {top.has(e.id) && <span className="text-[12px] text-acid">Top reason</span>}
                      <span className="ml-auto text-[12px] text-dim tabular">
                        {e.status === "ok" ? (
                          <>
                            {DIRECTION[e.direction]}
                            {e.strength > 0 && ` · strength ${e.strength.toFixed(2)}`}
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <CircleDashed className="size-3 text-pending" aria-hidden />
                            Not checked
                          </span>
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-dim">{e.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
