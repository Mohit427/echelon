"use client";
import { useMemo, useState } from "react";
import type { Post } from "@/engine/contracts";
import type { Journey } from "@/engine/lineage/journey";
import { JourneyTree } from "@/components/story/JourneyTree";
import { SpreadChart } from "@/components/story/SpreadChart";

/** A real journey from the demo feed, replayable in place. */
export function DemoPreview({ journey, posts }: { journey: Journey; posts: Post[] }) {
  const [playhead, setPlayhead] = useState<number | null>(null);
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  return (
    <div className="overflow-hidden rounded-2xl bg-ink-900 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)] ring-1 ring-line">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[12px] text-faint">
        <span className="size-2 rounded-full bg-line-strong" aria-hidden />
        <span className="size-2 rounded-full bg-line-strong" aria-hidden />
        <span className="size-2 rounded-full bg-line-strong" aria-hidden />
        <span className="ml-2">War Room · Orrin Market flood</span>
      </div>
      <div className="px-4 pb-3 pt-4 sm:px-5">
        <SpreadChart journey={journey} playhead={playhead} onPlayhead={setPlayhead} height={84} />
        <div className="mt-5 -mx-1">
          <JourneyTree journey={journey} posts={byId} playhead={playhead} rowHeight={56} />
        </div>
      </div>
    </div>
  );
}
