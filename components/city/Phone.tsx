"use client";
/* eslint-disable @next/next/no-img-element -- seed media are static files of known size */
import { Play } from "lucide-react";
import type { Account, Platform, Post } from "@/engine/contracts";
import type { CityCheck } from "@/engine/city/run";
import { PostCard } from "@/components/platform/PostCard";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CallTag } from "./verdict";

export interface PhoneProps {
  platform: Platform;
  /** Newest first. */
  posts: Post[];
  accounts: Map<string, Account>;
  placeholderSrcs: Set<string>;
  clock: number;
  checkOf(postId: string): CityCheck | undefined;
  onOpen(postId: string): void;
}

/** A Reel post is mostly its video; only the newest one plays, so the phone stays quiet. */
function ReelCard({ post, author, playing }: { post: Post; author?: Account; playing: boolean }) {
  const m = post.media[0];
  return (
    <div>
      <div className="relative aspect-[9/11] overflow-hidden rounded-md bg-ink-900 ring-1 ring-line">
        {m?.type === "video" && playing ? (
          <video src={m.src} poster={m.poster} autoPlay muted loop playsInline className="h-full w-full object-cover" />
        ) : m ? (
          <img src={m.type === "video" ? (m.poster ?? m.src) : m.src} alt={m.alt ?? ""} loading="lazy" className="h-full w-full object-cover" />
        ) : null}
        {m?.type === "video" && !playing && (
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid size-9 place-items-center rounded-full bg-void/70 ring-1 ring-white/20">
              <Play className="size-4 fill-text text-text" aria-hidden />
            </span>
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] text-dim">
        @{author?.handle} · {clockIST(Date.parse(post.createdAt))}
      </p>
      <p lang={post.lang} className="line-clamp-3 text-[12.5px] leading-snug text-text">
        {post.text}
      </p>
    </div>
  );
}

export function Phone({ platform, posts, accounts, placeholderSrcs, clock, checkOf, onOpen }: PhoneProps) {
  const playingId = platform === "reel" ? posts.find((p) => p.media[0]?.type === "video")?.id : undefined;
  return (
    <section aria-label={`${PLATFORM_NAME[platform]} on a phone`} className="flex min-h-0 w-full max-w-[320px] flex-col rounded-[28px] border border-line bg-ink-900 p-2">
      <div className="flex items-center justify-between px-3 pb-1 font-mono text-[10px] text-faint">
        <span>{clockIST(clock)}</span>
        <span className="h-3 w-16 rounded-full bg-void" aria-hidden />
        <span>sim</span>
      </div>
      <div className="flex items-center gap-2 border-b border-line px-2 py-1.5">
        <PlatformMark platform={platform} size={16} className={PLATFORM_TEXT[platform]} />
        <span className="text-[13px] font-semibold text-text">{PLATFORM_NAME[platform]}</span>
      </div>
      <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-b-[20px] bg-void px-2 py-2">
        {posts.map((p) => {
          const check = checkOf(p.id);
          const flagged = check && (check.call === "fake" || check.call === "misleading");
          return (
            <li key={p.id}>
              <div
                role="button"
                tabIndex={0}
                aria-label="Open post"
                onClick={() => onOpen(p.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpen(p.id);
                  }
                }}
                className={cn("cursor-pointer rounded-md border border-transparent p-1 hover:border-line focus-visible:border-acid", flagged && "border-line bg-ink-900")}
              >
                {platform === "reel" ? (
                  <ReelCard post={p} author={accounts.get(p.authorId)} playing={p.id === playingId} />
                ) : (
                  <PostCard post={p} author={accounts.get(p.authorId)} placeholderSrcs={placeholderSrcs} />
                )}
                {check && (
                  <p className="mt-1 text-right">
                    <CallTag call={check.call} />
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
