"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CALL_EN } from "@/engine/contracts/call";
import type { FeedPost, FeedStory } from "@/lib/feed";
import { PLATFORM_NAME, clockIST } from "@/lib/format";
import { AGENT, CALL_COLOR } from "@/lib/verdict";
import type { PictureNote } from "@/lib/watchFeed";
import { cn } from "@/lib/utils";

/** "Needs a human: none of the checks found anything" → "None of the checks found anything". */
const reason = (headline: string) => {
  const r = headline.replace(/^[^:]{1,32}:\s*/, "");
  return r.charAt(0).toUpperCase() + r.slice(1);
};
const span = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
};
const STATUS: Record<string, string> = { ok: "ran", not_checked: "not checked", error: "failed" };

/**
 * The verdict card: the call, why in one line, the two findings that weigh most. Everything else
 * (confidence meaning, every finding, what was not checked, what would change it, the agent trace)
 * sits behind one "Show everything" control.
 */
export function StoryCard({ story, decided, seen, firstT, posts, spreading, pictures = [] }: { story: FeedStory; decided: boolean; seen: number; firstT: number | null; /** The story's posts, oldest first, when the source has them. */ posts?: FeedPost[]; /** Posts that carry the flag. */ spreading?: string[]; pictures?: PictureNote[] }) {
  const [all, setAll] = useState(false);
  const x = story.explanation;
  if (!decided)
    return (
      <article aria-live="polite" className="rounded-2xl bg-ink-900 p-6 ring-1 ring-line">
        <p className="font-display text-[34px] font-semibold leading-none text-dim">Watching</p>
        <p className="mt-4 line-clamp-3 max-w-[62ch] text-[15px] leading-relaxed text-text">“{story.claim}”</p>
        <p className="mt-4 text-[14px] text-dim">
          {seen} {seen === 1 ? "post" : "posts"} so far, no call yet.{" "}
          {story.flaggedAt !== null ? `In the recorded run the watcher flagged it at ${clockIST(story.flaggedAt)} IST.` : `The watcher never flagged it; its final call shows once its last post is in, at ${clockIST(story.decideAt)} IST.`}
        </p>
      </article>
    );
  const color = CALL_COLOR[story.call];
  return (
    <article aria-live="polite" className="rounded-2xl bg-ink-900 p-6 ring-1 ring-line">
      <header key={story.call} className="verdict-in">
        <p className="font-display text-[clamp(2rem,3vw,2.6rem)] font-semibold leading-none tracking-[-0.02em]" style={{ color }}>
          {CALL_EN[story.call]}
        </p>
        <p className="mt-2 text-[15px] text-text">
          {story.kind}
          <span className="text-dim">
            {" "}
            · {x.confidence.words}, <span className="tabular">{x.confidence.percent}%</span>
          </span>
        </p>
      </header>
      <p className="mt-5 line-clamp-3 max-w-[62ch] text-[15px] leading-relaxed text-dim">“{story.claim}”</p>
      <p className="mt-4 max-w-[62ch] text-[16px] leading-relaxed text-text">{reason(x.headline)}</p>
      {x.top.length > 0 && (
        <ul className="mt-4 space-y-2">
          {x.top.slice(0, 2).map((e) => (
            <li key={e.id} className="flex gap-3 text-[14px] leading-relaxed text-dim">
              <span className="mt-[9px] size-1.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
              <span>{e.line}</span>
            </li>
          ))}
        </ul>
      )}
      {story.flaggedAt !== null && firstT !== null && (
        <p className="mt-4 text-[13px] text-faint">
          Flagged at {clockIST(story.flaggedAt)} IST, {span(story.flaggedAt - firstT)} after its first post.
        </p>
      )}

      {posts && <Posts posts={posts} spreading={spreading ?? []} flagged={story.call === "fake" || story.call === "misleading"} color={color} />}

      {pictures.length > 0 && (
        <div className="mt-5">
          <p className="text-[14px] font-semibold text-text">{pictures.length === 1 ? "The picture" : "The pictures"}</p>
          <ul className="mt-2 divide-y divide-line/70 rounded-lg ring-1 ring-line">
            {pictures.map((p, i) => (
              <li key={i} className="flex gap-3 p-3">
                {p.src ? (
                  // A picture held in the browser's memory: next/image has nothing to fetch or resize.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.src} alt={`${p.type === "video" ? "Frame from" : "Picture"} ${p.name}`} className="h-20 w-28 shrink-0 rounded-md bg-ink-800 object-cover" />
                ) : (
                  <span className="grid h-20 w-28 shrink-0 place-items-center rounded-md bg-ink-800 text-[12px] text-faint">{p.type === "audio" ? "Sound" : "Not opened"}</span>
                )}
                <div className="min-w-0 space-y-1 text-[13px] leading-relaxed text-dim">
                  {p.lines.map((l) => (
                    <p key={l} className="break-words">
                      {l}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[14px] text-text ring-1 ring-line transition-colors hover:ring-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid">
        {all ? "Show less" : "Show everything"}
        <ChevronDown className={cn("size-4 transition-transform duration-200", all && "rotate-180")} aria-hidden />
      </button>

      {all && (
        <div className="mt-6 space-y-7 border-t border-line pt-6">
          {x.confidence.meaning && (
            <Section title="What the confidence means">
              <p className="text-[14px] leading-relaxed text-dim">{x.confidence.meaning}</p>
            </Section>
          )}
          {x.top.length > 2 && (
            <Section title="Every finding that counted">
              <ul className="space-y-2">
                {x.top.slice(2).map((e) => (
                  <li key={e.id} className="text-[14px] leading-relaxed text-dim">
                    {e.line}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {x.notChecked.length > 0 && (
            <Section title="Not checked">
              <ul className="space-y-2">
                {x.notChecked.map((n) => (
                  <li key={n} className="text-[14px] leading-relaxed text-dim">
                    {n}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {x.wouldChange.length > 0 && (
            <Section title="What would change the call">
              <ul className="space-y-2">
                {x.wouldChange.map((n) => (
                  <li key={n} className="text-[14px] leading-relaxed text-dim">
                    {n}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title={`Agent trace · ${story.trace.length} ${story.trace.length === 1 ? "step" : "steps"}`}>
            {story.trace.length === 0 ? (
              <p className="text-[14px] text-dim">No tool steps: the agents read the posts alone.</p>
            ) : (
              <ol className="divide-y divide-line/70 rounded-lg ring-1 ring-line">
                {story.trace.map((s, i) => (
                  <li key={i} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2 px-3 py-2.5 text-[13px]">
                    <span className="font-mono text-faint tabular">{i + 1}</span>
                    <div className="min-w-0">
                      <p className="text-text">
                        {AGENT[s.agent as keyof typeof AGENT]?.title ?? s.agent} <span className="font-mono text-[12px] text-dim">{s.tool}</span>
                        {s.status !== "ok" && <span className="ml-2 text-[12px] text-amber">{STATUS[s.status]}</span>}
                      </p>
                      {s.on && <p className="truncate font-mono text-[12px] text-faint">on {s.on}{s.input ? ` · ${s.input}` : ""}</p>}
                      <p className="mt-0.5 break-words leading-relaxed text-dim">{s.output}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
      )}
    </article>
  );
}

/** Who carries the flag and who does not: a denial and the genuine report sit in the same story as the fake. */
function Posts({ posts, spreading, flagged, color }: { posts: FeedPost[]; spreading: string[]; flagged: boolean; color: string }) {
  const carry = new Set(spreading);
  return (
    <div className="mt-5">
      <p className="text-[14px] font-semibold text-text">
        {flagged ? `${carry.size} of ${posts.length} posts spread it` : `${posts.length} posts`}
        {flagged && carry.size < posts.length && <span className="font-normal text-dim"> · the others deny it, question it or keep to the original</span>}
      </p>
      <ul className="mt-2 max-h-72 divide-y divide-line/70 overflow-y-auto rounded-lg ring-1 ring-line" tabIndex={0} aria-label="Posts in this story">
        {posts.map((p) => (
          <li key={p.id} className="px-3 py-2.5 text-[13px]">
            <p className="flex flex-wrap items-baseline gap-x-2 text-faint">
              <span className="font-mono tabular">{clockIST(p.t)}</span>
              <span className="min-w-0 truncate text-dim">
                @{p.handle}
                {p.verified && " (verified)"}
              </span>
              <span>{PLATFORM_NAME[p.platform]}</span>
              {flagged && (
                <span className="ml-auto" style={{ color: carry.has(p.id) ? color : undefined }}>
                  {carry.has(p.id) ? "Spreads it" : "Not flagged"}
                </span>
              )}
            </p>
            <p className="mt-0.5 break-words leading-relaxed text-text" lang={p.lang || undefined}>
              {p.text || (p.media ? "(a picture, no words)" : "(no words)")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[14px] font-semibold text-text">{title}</h3>
      {children}
    </section>
  );
}
