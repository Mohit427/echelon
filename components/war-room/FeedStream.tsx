"use client";
import { AnimatePresence, motion } from "motion/react";
import { PostCard } from "@/components/platform/PostCard";
import { useWarRoom } from "@/lib/store";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { nf } from "@/lib/format";

export function FeedStream() {
  const feed = useWarRoom((s) => s.feed);
  const now = useWarRoom((s) => s.now);
  const accounts = useWarRoom((s) => s.accounts);
  const placeholders = useWarRoom((s) => s.placeholderSrcs);
  const ingested = useWarRoom((s) => s.ingested);
  const select = useWarRoom((s) => s.select);
  const reduced = useReducedMotion();

  return (
    <section aria-labelledby="feed-h" className="flex h-full min-h-0 flex-col">
      <header className="flex items-baseline justify-between px-4 pb-2 pt-3">
        <h2 id="feed-h" className="font-display text-[15px] font-medium tracking-tight text-text">
          Incoming
        </h2>
        <span className="font-mono text-[11px] text-faint tabular">{nf.format(ingested)} ingested</span>
      </header>
      <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 pb-4" aria-live="off">
        <AnimatePresence initial={false}>
          {feed.map((f) => (
            <motion.li
              key={f.post.id}
              // Enter only: at stream speed, layout and exit animations pile up and smear.
              initial={reduced ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-[10px] border border-line bg-ink-900 p-3"
            >
              <PostCard
                post={f.post}
                author={accounts.get(f.post.authorId)}
                now={now}
                narrativeId={f.narrativeId}
                joined={f.kind}
                active={f.active}
                placeholderSrcs={placeholders}
                onNarrative={(id) => f.active && select(id)}
              />
            </motion.li>
          ))}
        </AnimatePresence>
        {feed.length === 0 && <li className="px-1 py-8 text-sm text-dim">Waiting for the first post.</li>}
      </ol>
    </section>
  );
}
