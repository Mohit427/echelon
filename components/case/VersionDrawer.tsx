"use client";
import { X } from "lucide-react";
import type { Account, Post } from "@/engine/contracts";
import type { JourneyStep } from "@/engine/lineage/journey";
import { PostCard } from "@/components/platform/PostCard";
import { CompareSlider } from "@/components/verdict/CompareSlider";
import { wordDiff } from "@/lib/diff";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { changeWhy } from "@/lib/story";
import { edgeLabel } from "./VersionTree";

const still = (p: Post | undefined) => {
  const m = p?.media[0];
  return m
    ? m.type === "video"
      ? (m.poster ?? null)
      : m.type === "image"
        ? m.src
        : null
    : null;
};

/** One version opened: the post, and exactly what changed from the version it came from. */
export function VersionDrawer({
  step,
  parent,
  posts,
  accounts,
  placeholderSrcs,
  onClose,
}: {
  step: JourneyStep;
  parent: JourneyStep | null;
  posts: Map<string, Post>;
  accounts: Map<string, Account>;
  placeholderSrcs: Set<string>;
  onClose: () => void;
}) {
  const post = posts.get(step.firstPostId);
  const before = parent ? posts.get(parent.firstPostId) : undefined;
  const diff =
    post && before && before.text !== post.text
      ? wordDiff(before.text, post.text)
      : null;
  // A full rewrite reads better side by side than as a tangle of crossings-out.
  const rewritten =
    !!diff &&
    diff
      .filter((d) => d.op === "same")
      .reduce((n, d) => n + d.text.trim().length, 0) /
      Math.max(1, before?.text.length ?? 1) <
      0.3;
  const a = still(before);
  const b = still(post);
  const label = edgeLabel(step);
  return (
    <aside
      aria-labelledby="ver-h"
      className="fixed inset-0 z-50 flex flex-col bg-ink-900 md:static md:z-auto md:h-full md:w-[min(420px,100%)] md:shrink-0 md:border-l md:border-line md:bg-ink-900/60"
    >
      <header className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id="ver-h" className="text-[15px] font-medium text-text">
          {step.via.kind === "origin"
            ? "First post"
            : label
              ? `${label[0].toUpperCase()}${label.slice(1)}`
              : "Version"}
          <span className="ml-2 font-mono text-[12px] font-normal text-faint">
            {PLATFORM_NAME[step.platform]} · {clockIST(step.firstT)} ·{" "}
            {step.postIds.length} posts
          </span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close this version"
          className="grid size-8 place-items-center rounded-lg text-dim hover:bg-ink-800 hover:text-text"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
        {step.via.kind === "change" && (
          <ul className="space-y-1.5 text-[13px] text-dim">
            {step.via.labels.map((l) => (
              <li key={l}>{changeWhy(l, post?.lang)}</li>
            ))}
          </ul>
        )}
        {diff && (
          <section>
            <h3 className="mb-2 text-[12px] text-faint">
              {rewritten
                ? "The words, before and after"
                : "What the words changed from the version before"}
            </h3>
            {rewritten ? (
              <div className="space-y-2 text-[15px] leading-relaxed">
                <p
                  lang={before?.lang}
                  className="rounded-xl bg-void p-4 text-faint ring-1 ring-line"
                >
                  <span className="mb-1 block font-mono text-[11px]">
                    Before
                  </span>
                  {before?.text}
                </p>
                <p
                  lang={post?.lang}
                  className="rounded-xl bg-amber/10 p-4 text-text ring-1 ring-amber/40"
                >
                  <span className="mb-1 block font-mono text-[11px] text-amber">
                    This version
                  </span>
                  {post?.text}
                </p>
              </div>
            ) : (
              <p className="rounded-xl bg-void p-4 text-[15px] leading-relaxed text-text ring-1 ring-line">
                {diff.map((d, i) =>
                  d.op === "same" ? (
                    <span key={i}>{d.text}</span>
                  ) : d.op === "add" ? (
                    <ins
                      key={i}
                      className="rounded bg-amber/15 text-amber no-underline"
                    >
                      {d.text}
                    </ins>
                  ) : (
                    <del
                      key={i}
                      className="text-faint line-through decoration-blood/70"
                    >
                      {d.text}
                    </del>
                  ),
                )}
              </p>
            )}
          </section>
        )}
        {a &&
          b &&
          a !== b &&
          !placeholderSrcs.has(a) &&
          !placeholderSrcs.has(b) && (
            <section>
              <h3 className="mb-2 text-[12px] text-faint">
                The image, before and after
              </h3>
              <CompareSlider
                before={{ src: a, alt: "The image in the version before" }}
                after={{ src: b, alt: "The image in this version" }}
                beforeLabel="Before"
                afterLabel="This version"
              />
            </section>
          )}
        {post && (
          <PostCard
            post={post}
            author={accounts.get(post.authorId)}
            placeholderSrcs={placeholderSrcs}
          />
        )}
      </div>
    </aside>
  );
}
