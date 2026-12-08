"use client";
/* eslint-disable @next/next/no-img-element -- seed media are static files of known size */
import { useMemo } from "react";
import { ArrowDown } from "lucide-react";
import type { Media, Post } from "@/engine/contracts";
import { PostCard } from "@/components/platform/PostCard";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { changeWhy, duration, stepTitle } from "@/lib/story";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";

const still = (m: Media) => (m.type === "video" ? (m.poster ?? m.src) : m.src);

function Picture({ media, label, placeholder }: { media: Media; label: string; placeholder: boolean }) {
  return (
    <figure className="m-0 min-w-0 flex-1">
      <div className="relative overflow-hidden rounded-md bg-ink-900 ring-1 ring-line">
        <img src={still(media)} alt={media.alt ?? ""} width={media.width} height={media.height} className="block aspect-[4/3] w-full object-contain" />
        {placeholder && (
          <span className="absolute left-1.5 top-1.5 rounded-sm bg-void/85 px-1.5 py-0.5 text-[10px] text-amber ring-1 ring-amber/40">
            Placeholder image
          </span>
        )}
      </div>
      <figcaption className="mt-1 text-[12px] text-faint">{label}</figcaption>
    </figure>
  );
}

/** What happened at the selected step: the post, what changed from its parent, and who posted it. */
export function StepDetail() {
  const story = useWarRoom((s) => s.story);
  const stepId = useWarRoom((s) => s.stepId);
  const accounts = useWarRoom((s) => s.accounts);
  const placeholders = useWarRoom((s) => s.placeholderSrcs);
  const posts = useMemo(() => new Map<string, Post>(story?.posts.map((p) => [p.id, p])), [story]);

  const step = story?.journey.steps.find((s) => s.id === stepId);
  if (!story || !step) return <aside className="h-full" aria-busy="true" />;
  const parent = step.parent ? story.journey.steps.find((s) => s.id === step.parent) : undefined;
  const first = posts.get(step.firstPostId)!;
  const before = parent ? posts.get(parent.firstPostId) : undefined;
  const span = step.lastT - step.firstT;

  return (
    <aside aria-labelledby="step-h" className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-5">
        <h2
          id="step-h"
          className={cn(
            "font-display text-[20px] font-medium leading-tight",
            step.via.kind === "origin" ? "text-acid" : step.via.kind === "change" ? "text-amber" : "text-text",
          )}
        >
          {stepTitle(step)}
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-dim">
          {step.via.kind === "origin" && "The earliest post Echelon found for this story. Everything else descends from it."}
          {step.via.kind === "jump" &&
            parent &&
            `The same version moved from ${PLATFORM_NAME[step.via.from]} to ${PLATFORM_NAME[step.platform]}, ${duration(step.firstT - parent.firstT)} after it appeared there.`}
          {step.via.kind === "change" && step.via.labels.map((l) => changeWhy(l, step.langs[0])).join(" ")}
        </p>

        {step.via.kind === "change" && before && (
          <div className="mt-5">
            {before.media[0] && first.media[0] && before.media[0].sha256 !== first.media[0].sha256 ? (
              <div className="mb-4 flex gap-3">
                <Picture media={before.media[0]} label="Before" placeholder={placeholders.has(still(before.media[0]))} />
                <Picture media={first.media[0]} label="After" placeholder={placeholders.has(still(first.media[0]))} />
              </div>
            ) : null}
            <p className="text-[12px] text-faint">Before, on {PLATFORM_NAME[before.platform]} at {clockIST(Date.parse(before.createdAt))}</p>
            <blockquote lang={before.lang} className="mt-1 rounded-md bg-ink-900 px-3 py-2.5 text-[13.5px] leading-snug text-dim ring-1 ring-line">
              {before.text}
            </blockquote>
            <ArrowDown className="mx-auto my-2 size-4 text-amber" aria-label="became" />
          </div>
        )}

        <div className={cn("rounded-lg bg-ink-900 p-3 ring-1 ring-line", step.via.kind !== "change" && "mt-5")}>
          <PostCard post={first} author={accounts.get(first.authorId)} placeholderSrcs={placeholders} />
        </div>

        <section aria-labelledby="who-h" className="mt-7">
          <h3 id="who-h" className="flex items-baseline justify-between text-[14px] font-semibold text-text">
            Posted by {step.accounts} {step.accounts === 1 ? "account" : "accounts"}
            <span className="text-[12px] font-normal text-faint">{span > 0 ? `over ${duration(span)}` : "at once"}</span>
          </h3>
          <ol className="mt-2 divide-y divide-line">
            {step.postIds.map((id) => {
              const p = posts.get(id)!;
              const a = accounts.get(p.authorId);
              return (
                <li key={id} className="flex items-center gap-2.5 py-2 text-[13px]">
                  <PlatformMark platform={p.platform} size={13} className={PLATFORM_TEXT[p.platform]} />
                  <span className="min-w-0 flex-1 truncate text-text">
                    {a?.displayName ?? p.authorId} <span className="text-faint">@{a?.handle}</span>
                  </span>
                  <span className="text-[12px] text-faint">{p.relation === "none" ? "posted" : p.relation === "forward" ? "forwarded" : p.relation === "repost" ? "reposted" : p.relation === "quote" ? "quoted" : "replied"}</span>
                  <time className="font-mono text-[12px] text-faint tabular">{clockIST(Date.parse(p.createdAt))}</time>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </aside>
  );
}
