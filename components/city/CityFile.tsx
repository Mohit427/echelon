"use client";
import { BadgeCheck } from "lucide-react";
import type { CitySources } from "@/engine/city/run";
import { nf } from "@/lib/format";

/** Who the agents may lean on, stated before the feed runs. */
export function CityFile({ sources }: { sources: CitySources }) {
  return (
    <aside aria-label="City file" className="city-side min-h-0 space-y-4 overflow-y-auto border-line p-3 xl:border-r">
      <div>
        <h2 className="font-display text-[15px] font-semibold text-text">Velmora</h2>
        <p className="mt-0.5 text-[12px] text-dim">A made-up city on three made-up apps. Nothing here is real or scraped.</p>
      </div>
      <div>
        <h3 className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-acid">Official sources</h3>
        <ul className="mt-1.5 space-y-2">
          {sources.official.map((s) => (
            <li key={s.handle}>
              <p className="flex items-center gap-1 text-[12.5px] text-text">
                {s.name}
                <BadgeCheck className="size-3.5 shrink-0 text-chirp" aria-label="Verified (fictional)" />
              </p>
              <p className="font-mono text-[10.5px] text-faint">
                @{s.handle} · {s.years} {s.years === 1 ? "year" : "years"}
              </p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-amber">Everyone else: unproven</h3>
        <p className="mt-1 text-[12px] leading-snug text-dim">
          {nf.format(sources.accounts - sources.official.length)} accounts, {nf.format(sources.recent)} of them opened in the last 90 days. No account is marked as a liar in advance; the agents
          have to show why.
        </p>
      </div>
      <div>
        <h3 className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-faint">Rules</h3>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] leading-snug text-dim">
          <li>One app at a time. The opening chats set the scene; the agents check the post that starts going round.</li>
          <li>Each check reads only what had been posted by then.</li>
          <li>No prepared fact-checks: the agents get no answer key.</li>
          <li>A check that did not run says so and counts for nothing.</li>
          <li>If the evidence does not settle it, a person decides.</li>
          <li>Videos are short clips made from still pictures. The agents read their first frame and the post text. No voice or face-swap check runs.</li>
        </ul>
      </div>
    </aside>
  );
}
