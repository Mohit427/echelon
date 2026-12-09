"use client";
import { useEffect, useMemo, useState } from "react";
import { getEngine } from "@/lib/engineClient";
import { nf } from "@/lib/format";
import { useWarRoom } from "@/lib/warRoom";
import { RELAY_GROUPS } from "@/simulator/groups";
import type { ForwarderPath } from "@/workers/protocol";

/** Play the Forwarder. (M1: the real path through the six groups; the Relay chat and counter-card arrive in M4.) */
export function Forwarder() {
  const stories = useWarRoom((s) => s.analysis?.stories ?? []);
  const fever = useMemo(() => stories.find((s) => /tidewell|tablet/i.test(s.claim)) ?? stories[0], [stories]);
  const [pick, setPick] = useState<string | null>(null);
  const storyId = pick ?? fever?.id ?? "";
  const [path, setPath] = useState<ForwarderPath | null>(null);

  useEffect(() => {
    if (!storyId) return;
    let gone = false;
    void getEngine()
      .forwarder(storyId, RELAY_GROUPS.map((g) => g.id))
      .then((p) => !gone && setPath(p));
    return () => {
      gone = true;
    };
  }, [storyId]);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[860px] px-6 py-8">
        <label className="text-[13px] text-dim" htmlFor="fw-pick">
          Message
        </label>
        <select id="fw-pick" value={storyId} onChange={(e) => setPick(e.target.value)} className="ml-3 max-w-[520px] rounded-lg bg-ink-900 px-3 py-2 text-[14px] text-text ring-1 ring-line">
          {stories.map((s) => (
            <option key={s.id} value={s.id}>
              {s.claim.slice(0, 80)}
            </option>
          ))}
        </select>
        {path && (
          <>
            <ol className="mt-6 space-y-2">
              {path.hops.map((h) => (
                <li key={h.hop} className="flex items-baseline gap-3 rounded-lg bg-ink-900 px-4 py-3 text-[14px] ring-1 ring-line">
                  <span className="font-mono text-[12px] text-faint tabular">HOP {h.hop}</span>
                  <span className="text-text">{h.group.name}</span>
                  <span className="text-dim tabular">+{nf.format(h.reach)} people</span>
                  {h.change && <span className="text-[13px] text-amber">changed in transit: {h.change.labels.join(", ")}</span>}
                  {path.catchHop === h.hop && <span className="ml-auto text-[13px] font-medium text-acid">Echelon catches it here</span>}
                </li>
              ))}
            </ol>
            <p className="mt-6 text-[16px] text-text">
              {path.catchHop
                ? `About ${nf.format(path.totalReach)} people in ${path.hops.length} hops. Echelon flagged it at hop ${path.catchHop}, ahead of ${nf.format(path.reachAfterCatch)} of them.`
                : `About ${nf.format(path.totalReach)} people in ${path.hops.length} hops. Echelon would not flag this story.`}
            </p>
            <p className="mt-2 text-[13px] text-faint">Group sizes are simulation assumptions.</p>
          </>
        )}
      </div>
    </main>
  );
}
