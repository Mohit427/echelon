"use client";
import { useEffect, useRef } from "react";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { VerdictChip } from "@/components/verdict/VerdictChip";
import { clockIST, nf, PLATFORM_NAME } from "@/lib/format";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import type { StorySummary } from "@/workers/protocol";

function StoryItem({ s, active, activeRef }: { s: StorySummary; active: boolean; activeRef: React.RefObject<HTMLButtonElement | null> }) {
  const openStory = useWarRoom((st) => st.openStory);
  return (
    <li>
      <button
        type="button"
        ref={active ? activeRef : undefined}
        onClick={() => void openStory(s.id)}
        aria-current={active ? "true" : undefined}
        className={cn("w-full rounded-lg px-3 py-3 text-left transition-colors", active ? "bg-ink-800 ring-1 ring-acid/45" : "hover:bg-ink-900")}
      >
        {s.verdict && <VerdictChip v={s.verdict} compact className="mb-1.5" />}
        <p lang={s.claimLang} className={cn("line-clamp-2 text-[14px] leading-snug", active ? "text-text" : "text-text/90")}>
          {s.claim}
        </p>
        <p className="mt-2 flex items-center gap-2 text-[12px] text-dim tabular">
          <span>
            {s.posts} {s.posts === 1 ? "post" : "posts"}
          </span>
          <span className="flex items-center gap-1" aria-label={`on ${s.platforms.map((p) => PLATFORM_NAME[p]).join(", ")}`}>
            {s.platforms.map((p) => (
              <PlatformMark key={p} platform={p} size={13} className={PLATFORM_TEXT[p]} />
            ))}
          </span>
          {s.langs.length > 1 && <span>EN + HI</span>}
          {s.hasUpload && !s.fromUpload ? (
            <span className="ml-auto text-[11px] text-acid">has your upload</span>
          ) : (
            <span className="ml-auto font-mono text-[11px] text-faint">{s.fromUpload ? "your upload" : `from ${clockIST(s.firstT)}`}</span>
          )}
        </p>
      </button>
    </li>
  );
}

export function StoryList() {
  const analysis = useWarRoom((s) => s.analysis);
  const storyId = useWarRoom((s) => s.storyId);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [storyId]);
  if (!analysis) return null;
  const { chatter, totalPosts } = analysis;
  const feed = analysis.stories.filter((s) => !s.fromUpload);
  const mine = analysis.stories.filter((s) => s.fromUpload);

  return (
    <nav aria-labelledby="stories-h" className="flex h-full min-h-0 flex-col">
      <header className="px-5 pb-4 pt-5">
        <h2 id="stories-h" className="font-display text-[18px] font-medium text-text">
          {feed.length} stories
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-dim">
          Echelon read {nf.format(totalPosts)} posts from this morning, grouped them by what they claim, and checked each story. Largest first.
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
        {mine.length > 0 && (
          <section aria-labelledby="mine-h" className="mb-4 border-b border-line pb-3">
            <h3 id="mine-h" className="px-3 pb-1 text-[13px] font-medium text-text">
              From your uploads
            </h3>
            <ol className="space-y-1">
              {mine.map((s) => (
                <StoryItem key={s.id} s={s} active={s.id === storyId} activeRef={activeRef} />
              ))}
            </ol>
          </section>
        )}
        <ol className="space-y-1">
          {feed.map((s) => (
            <StoryItem key={s.id} s={s} active={s.id === storyId} activeRef={activeRef} />
          ))}
        </ol>
      </div>

      <p className="border-t border-line px-5 py-3.5 text-[12px] leading-relaxed text-faint">
        Not shown: {chatter.clusters} threads of everyday chatter ({nf.format(chatter.posts)} posts) that name no place or organisation.
      </p>
    </nav>
  );
}
