/**
 * Regression guard for the core engine. Runs the whole seed feed through the
 * monitor (clustering, lineage), then every story through the five agents and
 * the judge, and snapshots what comes out: which posts form which story, each
 * story's verdict, and every piece of evidence (coordination included).
 *
 * The four feature tabs are layers on top of this engine. This snapshot must
 * stay green and unchanged through every milestone: if it fails, the core
 * changed, and that is a bug, not a snapshot to update.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildJourney } from "../lineage/journey";
import { verifyStory } from "../router/router";
import { EchelonEngine } from "../runtime/engine";
import { loadSeedData, ROOT } from "../../scripts/lib/load";

const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
const digest = (xs: string[]) => createHash("sha256").update(xs.join(",")).digest("hex").slice(0, 16);

describe("core engine on the seed feed", () => {
  it("produces the same stories, verdicts and evidence", { timeout: 180_000 }, async () => {
    const { seed, features, embeddings } = loadSeedData();
    const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
    const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
    const e = new EchelonEngine(seed, features, embeddings);
    e.runAll();
    const simStart = Date.parse(seed.simStart);

    // Monitoring: every narrative the clusterer formed, active or candidate.
    const narratives = e.narratives(true).map((n) => {
      const ids = e.clusterer.narratives.get(n.id)!.members.map((m) => m.post.id).sort();
      return { id: n.id, size: n.size, members: digest(ids), entities: [...n.entities].sort() };
    });

    // Verification: the same set of stories the verdict evaluation scores.
    const stories = [];
    for (const s of e.narratives().filter((n) => n.entities.length && n.size >= 8)) {
      const st = e.clusterer.narratives.get(s.id)!;
      const journey = buildJourney(e.lineage(s.id)!, st.members.map((m) => m.post));
      const r = await verifyStory({ storyId: s.id, posts: st.members, journey, accounts: e.accounts, simStart, archive, factChecks });
      stories.push({
        id: s.id,
        steps: journey.steps.length,
        verdict: { label: r.verdict.label, probability: r6(r.verdict.probability), abstained: r.verdict.abstained },
        evidence: r.evidence.map((ev) => ({
          agent: ev.agent,
          signal: ev.signal,
          status: ev.status,
          direction: ev.direction,
          strength: r6(ev.strength),
          value: typeof ev.value === "number" ? r6(ev.value) : ev.value,
          suspects: ev.artifacts.graphNodeIds?.length ?? 0,
        })),
      });
    }

    expect({ posts: seed.posts.length, narratives, stories }).toMatchSnapshot();
  });
});
