"use client";
/* eslint-disable @next/next/no-img-element -- seed media are static files of known size; next/image adds nothing here */
import { ArrowRight, BadgeCheck, Forward, Play, Quote, Repeat2 } from "lucide-react";
import type { Account, Media, Post } from "@/engine/contracts";
import { age } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PlatformMark, PLATFORM_TEXT } from "./PlatformMark";

export interface PostCardProps {
  post: Post;
  author?: Account;
  now: number;
  narrativeId?: string;
  joined?: "joined" | "created";
  active?: boolean;
  placeholderSrcs?: Set<string>;
  onNarrative?: (id: string) => void;
}

function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-700 text-[11px] font-semibold text-dim ring-1 ring-line"
    >
      {initials}
    </span>
  );
}

function PlaceholderTag() {
  return (
    <span className="absolute left-2 top-2 rounded-sm bg-void/85 px-1.5 py-0.5 font-mono text-[10px] text-amber ring-1 ring-amber/40">
      Placeholder image
    </span>
  );
}

function MediaThumb({ media, placeholder, tall }: { media: Media; placeholder: boolean; tall?: boolean }) {
  const src = media.type === "video" ? (media.poster ?? media.src) : media.src;
  return (
    <div className={cn("relative overflow-hidden rounded-md bg-ink-900 ring-1 ring-line", tall ? "aspect-[9/16] w-16 shrink-0" : "mt-2.5")}>
      <img
        src={src}
        alt={media.alt ?? ""}
        loading="lazy"
        decoding="async"
        width={media.width}
        height={media.height}
        className={cn("block w-full object-cover", tall ? "h-full" : "max-h-44")}
      />
      {media.type === "video" && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-6 place-items-center rounded-full bg-void/70 ring-1 ring-white/20">
            <Play className="size-3 fill-text text-text" aria-hidden />
          </span>
        </span>
      )}
      {placeholder && !tall && <PlaceholderTag />}
    </div>
  );
}

export function NarrativeChip({
  id,
  joined,
  active,
  onClick,
}: {
  id: string;
  joined?: "joined" | "created";
  active?: boolean;
  onClick?: (id: string) => void;
}) {
  const label = joined === "created" ? `started ${id}` : `joined ${id}`;
  return (
    <button
      type="button"
      onClick={() => onClick?.(id)}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] tabular transition-colors",
        active
          ? "bg-cyan/10 text-cyan ring-1 ring-cyan/35 hover:bg-cyan/20"
          : "text-faint ring-1 ring-line hover:text-dim",
      )}
      aria-label={`${label}${active ? "" : " (candidate)"}`}
    >
      <ArrowRight className="size-3" aria-hidden />
      {id}
      {!active && <span className="text-faint">· candidate</span>}
    </button>
  );
}

function Meta({ post, now }: { post: Post; now: number }) {
  return (
    <time dateTime={post.createdAt} className="font-mono text-[11px] text-faint tabular">
      {age(Date.parse(post.createdAt), now)}
    </time>
  );
}

export function PostCard({ post, author, now, narrativeId, joined, active, placeholderSrcs, onNarrative }: PostCardProps) {
  const name = author?.displayName ?? post.authorId;
  const handle = author?.handle ?? "";
  const isPlaceholder = (m: Media) => Boolean(placeholderSrcs?.has(m.type === "video" ? (m.poster ?? m.src) : m.src));
  const footer = narrativeId && (
    <div className="mt-2 flex items-center justify-between gap-2">
      <NarrativeChip id={narrativeId} joined={joined} active={active} onClick={onNarrative} />
      {post.fromJudge && <span className="font-mono text-[10px] text-magenta">Judge upload</span>}
    </div>
  );

  if (post.platform === "relay") {
    const many = post.forwardCount >= 5;
    return (
      <article className="group" aria-label={`Relay message from ${name}`}>
        <div className="flex items-start gap-2">
          <PlatformMark platform="relay" size={14} className={cn("mt-1 shrink-0", PLATFORM_TEXT.relay)} />
          <div className="min-w-0 flex-1 rounded-[4px_12px_12px_12px] bg-ink-800 px-3 py-2 ring-1 ring-line">
            {post.relation === "forward" && (
              <p className={cn("mb-1 flex items-center gap-1 text-[11px] italic", many ? "text-amber" : "text-dim")}>
                <Forward className="size-3" aria-hidden />
                {many ? "Forwarded many times" : "Forwarded"}
              </p>
            )}
            <p className="text-[12px] font-medium text-relay">{name}</p>
            <p lang={post.lang} className="mt-0.5 text-[13.5px] leading-snug text-text">
              {post.text}
            </p>
            {post.media[0] && <MediaThumb media={post.media[0]} placeholder={isPlaceholder(post.media[0])} />}
            <div className="mt-1 text-right">
              <Meta post={post} now={now} />
            </div>
          </div>
        </div>
        {footer && <div className="pl-[22px]">{footer}</div>}
      </article>
    );
  }

  if (post.platform === "reel") {
    const m = post.media[0];
    return (
      <article className="flex gap-3" aria-label={`Reel from ${name}`}>
        {m ? (
          <div className="relative">
            <MediaThumb media={m} placeholder={isPlaceholder(m)} tall />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <PlatformMark platform="reel" size={14} className={PLATFORM_TEXT.reel} />
            <span className="truncate text-[12px] font-medium text-text">@{handle}</span>
            <span className="text-faint">·</span>
            <Meta post={post} now={now} />
          </div>
          <p lang={post.lang} className="mt-1 line-clamp-3 text-[13px] leading-snug text-text">
            {post.text}
          </p>
          {m && isPlaceholder(m) && <p className="mt-1 font-mono text-[10px] text-amber">Placeholder image</p>}
          {footer}
        </div>
      </article>
    );
  }

  const RelIcon = post.relation === "repost" ? Repeat2 : post.relation === "quote" ? Quote : null;
  return (
    <article aria-label={`Chirp from ${name}`}>
      {RelIcon && (
        <p className="mb-1 flex items-center gap-1 pl-10 text-[11px] text-dim">
          <RelIcon className="size-3" aria-hidden />
          {post.relation === "repost" ? "Rechirped" : "Quoted"}
        </p>
      )}
      <div className="flex gap-2">
        <Avatar name={name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-text">{name}</span>
            {author?.verified && (
              <BadgeCheck className="size-3.5 shrink-0 text-chirp" aria-label="Verified (fictional)" />
            )}
            <span className="truncate text-[12px] text-faint">@{handle}</span>
            <span className="text-faint">·</span>
            <Meta post={post} now={now} />
            <PlatformMark platform="chirp" size={14} className={cn("ml-auto shrink-0", PLATFORM_TEXT.chirp)} />
          </div>
          <p lang={post.lang} className="mt-0.5 text-[13.5px] leading-snug text-text">
            {post.text}
          </p>
          {post.media[0] && <MediaThumb media={post.media[0]} placeholder={isPlaceholder(post.media[0])} />}
          {footer}
        </div>
      </div>
    </article>
  );
}
