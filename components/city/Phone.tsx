"use client";
import { useEffect, useRef } from "react";
import type { Account, Platform } from "@/engine/contracts";
import { CALL_EN } from "@/engine/contracts/call";
import { PostCard } from "@/components/platform/PostCard";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { VERDICT } from "@/lib/verdict";
import { cn } from "@/lib/utils";
import { BEAT, type Round } from "./script";
import type { RoundResult } from "./useCity";
import { CALL_COLOR, strongest } from "./verdict";

export interface PhoneProps {
  platform: Platform;
  /** The latest round that ran on this app, if one has. */
  round?: Round;
  result?: RoundResult;
  /** How far that round has got. */
  beat: number;
  active: boolean;
  /** What this app will show when its turn comes. */
  upNext?: string;
  accounts: Map<string, Account>;
  placeholderSrcs: Set<string>;
  onOpen(): void;
}

export function Phone({ platform, round, result, beat, active, upNext, accounts, placeholderSrcs, onOpen }: PhoneProps) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bottom = () => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
    bottom();
    // Pictures and the verdict card change the height a moment later.
    const again = window.setTimeout(bottom, 500);
    return () => window.clearTimeout(again);
  }, [beat, round, result]);

  const post = result && beat >= BEAT.post ? result.post : undefined;
  const author = post ? accounts.get(post.authorId) : undefined;
  const sharers = result?.shares.slice(0, 3).map((p) => accounts.get(p.authorId)?.handle) ?? [];
  const media = post?.media[0];
  const decided = result && beat >= BEAT.verdict;
  const why = result && strongest(result.check.result.evidence)?.reason;

  return (
    <section
      aria-label={`${PLATFORM_NAME[platform]} on a phone`}
      data-app={platform}
      data-active={active || undefined}
      className="city-phone"
    >
      <div className="city-bar">
        <PlatformMark platform={platform} size={20} />
        <span className="text-[17px] font-semibold">{PLATFORM_NAME[platform]}</span>
        <span className="ml-auto text-[13px] opacity-80">{active ? "Live" : round ? "Done" : "Waiting"}</span>
      </div>
      {!round && (
        <div className="city-idle">
          <PlatformMark platform={platform} size={72} />
          {upNext && (
            <p>
              Up next
              <strong>{upNext}</strong>
            </p>
          )}
        </div>
      )}
      <div ref={list} className={cn("relative min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3", !round && "hidden")}>
        {round && (
          <>
            <p className="text-center text-[12px] text-faint">{round.topic}</p>
            {round.chats.slice(0, beat + 1).map((c) => (
              <div key={c.text} className="city-chat w-[88%] rounded-[5px_17px_17px_17px] bg-ink-800 px-3 py-2">
                <p className={cn("text-[12px] font-semibold", PLATFORM_TEXT[platform])}>{c.name}</p>
                <p className="mt-0.5 text-[14px] leading-snug text-text">{c.text}</p>
              </div>
            ))}
          </>
        )}
        {post && (
          <div
            data-post
            role="button"
            tabIndex={0}
            aria-label="Open post"
            onClick={onOpen}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen();
              }
            }}
            className="city-post cursor-pointer p-2.5"
          >
            {platform === "reel" && media?.type === "video" ? (
              <>
                <video src={media.src} poster={media.poster} autoPlay muted loop playsInline className="h-44 w-full rounded-md bg-ink-900 object-cover" />
                <p className="mt-1 text-[11px] text-dim">
                  @{author?.handle} · {clockIST(Date.parse(post.createdAt))}
                </p>
                <p className="text-[14px] leading-snug text-text">{post.text}</p>
              </>
            ) : (
              <PostCard post={post} author={author} placeholderSrcs={placeholderSrcs} />
            )}
          </div>
        )}
        {result && beat >= BEAT.shares && result.shares.length > 0 && (
          <p className="text-center text-[12px] text-amber">
            Also shared by {sharers.map((h) => `@${h}`).join(", ")}
            {result.shares.length > sharers.length ? ` and ${result.shares.length - sharers.length} more` : ""}
          </p>
        )}
        {result && beat >= BEAT.checks && !decided && <p className="text-center text-[13px] font-medium text-acid motion-safe:animate-pulse">Echelon is checking this post…</p>}
      </div>
      {/* The call sits below the scrolling chat, so it can never be left off screen. */}
      {decided && (
        <button type="button" onClick={onOpen} className="city-call" style={{ "--call": CALL_COLOR[result.check.call] } as React.CSSProperties}>
          <p className="font-display text-[26px] font-semibold leading-none" style={{ color: CALL_COLOR[result.check.call] }}>
            {CALL_EN[result.check.call]}
          </p>
          <p className="mt-1.5 text-[14px] text-text">{VERDICT[result.check.result.verdict.label].en}</p>
          {why && <p className="mt-1.5 line-clamp-4 text-[13px] leading-snug text-dim">{why}</p>}
          <p className="mt-2 text-[12px] text-faint">Tap to see the evidence</p>
        </button>
      )}
    </section>
  );
}
