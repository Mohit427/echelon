"use client";
/* eslint-disable @next/next/no-img-element -- seed media are static files of known size */
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Account } from "@/engine/contracts";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { clockIST, PLATFORM_NAME } from "@/lib/format";
import { Evidence } from "./verdict";
import type { RoundResult } from "./useCity";

/** The post that went round, full size and playable, beside what the verdict rests on. */
export function Viewer({ result, author, onClose }: { result: RoundResult; author?: Account; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { post, check, at, original } = result;
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const m = post.media[0];

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label="Post"
      className="m-auto max-h-[90dvh] w-[min(920px,94vw)] overflow-y-auto rounded-lg border border-line bg-ink-900 p-0 text-text backdrop:bg-void/80"
    >
      <div className="grid gap-4 p-4 md:grid-cols-[1fr_320px]">
        <div>
          <div className="flex items-center gap-2">
            <PlatformMark platform={post.platform} size={16} className={PLATFORM_TEXT[post.platform]} />
            <span className="text-[13px] font-semibold">{author?.displayName}</span>
            <span className="font-mono text-[11px] text-faint">
              @{author?.handle} · {PLATFORM_NAME[post.platform]} · {clockIST(Date.parse(post.createdAt))}
            </span>
          </div>
          <p lang={post.lang} className="mt-2 text-[15px] leading-snug">
            {post.text}
          </p>
          {m?.type === "video" ? (
            <video key={m.src} src={m.src} poster={m.poster} controls autoPlay muted loop playsInline className="mt-3 max-h-[60dvh] w-full rounded-md bg-void object-contain" />
          ) : m ? (
            <img src={m.src} alt={m.alt ?? ""} className="mt-3 max-h-[60dvh] w-full rounded-md bg-void object-contain" />
          ) : null}
        </div>
        <div className="space-y-3">
          <div className="flex justify-end">
            <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="text-dim hover:text-text">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <Evidence check={check} at={at} post={post} original={original} />
        </div>
      </div>
    </dialog>
  );
}
