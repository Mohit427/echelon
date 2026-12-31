/**
 * The five verification agents. Each looks at one story and returns evidence
 * records; none of them decides the verdict (the judge does).
 */
import type { Evidence } from "../contracts";
import { coordinationScore } from "../coordination/score";
import { fromHex64, hamming64 } from "../fingerprint/hamming";
import { readStance, type StanceReading } from "../claims/stance";
import { CONTENT_CHANGES } from "../lineage/journey";
import { cosine } from "../narratives/features";
import { BM25 } from "../retrieval/bm25";
import { evidence, notChecked, type AgentRun, type StoryContext } from "./types";

const DAY = 86_400_000;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const hasImages = (ctx: StoryContext) => ctx.posts.some((p) => p.f.images.length > 0);

/** Unique images in a story, earliest appearance first. */
function storyImages(ctx: StoryContext) {
  const seen = new Map<string, { sha: string; src: string; postId: string; variants: bigint[]; t: number; count: number; still: boolean }>();
  for (const p of ctx.posts.slice().sort((a, b) => a.t - b.t))
    for (const img of p.f.images) {
      const m = p.post.media.find((x) => x.id === img.mediaId);
      const s = seen.get(img.sha256);
      if (s) s.count++;
      else if (m) seen.set(img.sha256, { sha: img.sha256, src: m.type === "video" ? (m.poster ?? m.src) : m.src, postId: p.post.id, variants: img.variants, t: p.t, count: 1, still: m.type === "image" });
    }
  return [...seen.values()];
}

/* ───────────────────────── Media forensics ───────────────────────── */

export const mediaForensics: AgentRun = {
  name: "media_forensics",
  title: "Media Forensics",
  budgetMs: 6000,
  applies: hasImages,
  async run(ctx, log) {
    const out: Evidence[] = [];
    const images = storyImages(ctx);
    log(`${images.length} distinct ${images.length === 1 ? "image" : "images"} in ${ctx.posts.length} posts`);

    // Edits visible in the story's own family tree: a version that cropped or stamped the image.
    const edits = ctx.journey.steps.filter((s) => s.via.kind === "change" && s.via.labels.some((l) => l === "crop" || l === "overlay"));
    if (edits.length) {
      const labels = new Set(edits.flatMap((s) => (s.via.kind === "change" ? s.via.labels : [])));
      const overlay = labels.has("overlay");
      log(`image edited along the way: ${[...labels].filter((l) => l === "crop" || l === "overlay").join(", ")}`);
      out.push(
        evidence({
          id: "media_forensics:image_edit_lineage",
          agent: "media_forensics",
          signal: "image_edit_lineage",
          value: edits.length,
          direction: "supports_false",
          strength: overlay ? 0.85 : 0.6,
          status: "ok",
          reason: overlay
            ? "A later version stamped new text onto the original photo, turning it into a headline it never carried."
            : "A later version cropped the original photo, removing part of what it showed.",
          postIds: edits.map((s) => s.firstPostId),
        }),
      );
    } else log("no crop or stamped text between versions");

    // Error level analysis on the most shared image.
    const top = images.slice().sort((a, b) => b.count - a.count)[0];
    if (ctx.ela && top) {
      log("error level analysis on the most shared image");
      try {
        const r = await ctx.ela(top.src);
        const strong = r.ratio > 3.2;
        log(`compression error spread: ${r.ratio.toFixed(1)}x median${strong ? " (uneven)" : ""}`);
        out.push(
          evidence({
            id: "media_forensics:error_level",
            agent: "media_forensics",
            signal: "error_level",
            value: Math.round(r.ratio * 100) / 100,
            direction: strong ? "supports_false" : "neutral",
            strength: strong ? 0.25 : 0,
            status: "ok",
            reason: strong
              ? "Some regions re-compress very differently from the rest of the image, which often marks pasted or edited areas. A weak signal on its own."
              : "Compression error is fairly even across the image. A weak signal either way.",
            artifacts: { heatmap: r.heatmap, matchedItemId: top.sha },
            postIds: [top.postId],
          }),
        );
      } catch (e) {
        out.push({ ...notChecked("media_forensics", "error_level", `Error level analysis could not run: ${(e as Error).message}`), status: "error" });
      }
    }

    // Metadata, for uploads that carry it.
    if (ctx.exif) {
      const judgePosts = ctx.posts.filter((p) => p.post.fromJudge && p.post.media.length);
      for (const p of judgePosts) {
        const x = await ctx.exif(p.post);
        if (!x) continue;
        log(x.present ? `metadata: ${[x.camera, x.software].filter(Boolean).join(", ") || "present"}` : "no camera metadata in the upload");
        const edited = Boolean(x.software && /photoshop|gimp|snapseed|lightroom|canva|picsart/i.test(x.software));
        out.push(
          evidence({
            id: `media_forensics:exif:${p.post.id}`,
            agent: "media_forensics",
            signal: "exif",
            value: x.software ?? x.camera ?? (x.present ? "present" : "absent"),
            direction: edited ? "supports_false" : "neutral",
            strength: edited ? 0.2 : 0,
            status: "ok",
            reason: edited
              ? `The file's metadata names editing software (${x.software}).`
              : x.present
                ? "The file carries camera metadata and names no editing software. Metadata is easy to strip or forge, so this is weak."
                : "The file carries no camera metadata, which is normal for images saved from chat apps.",
            postIds: [p.post.id],
          }),
        );
      }
    }

    // Speech in uploaded videos: transcribed through our API, or recorded as not checked.
    for (const p of ctx.posts.filter((x) => x.post.fromJudge))
      for (const m of p.post.media.filter((x) => x.type === "video")) {
        const words = m.transcript ? m.transcript.trim().split(/\s+/).length : 0;
        log(words ? `video speech transcribed: ${words} words` : "video speech: not transcribed");
        out.push(
          words
            ? evidence({
                id: `media_forensics:transcript:${p.post.id}`,
                agent: "media_forensics",
                signal: "audio_transcript",
                value: words,
                direction: "neutral",
                strength: 0,
                status: "ok",
                reason: `The video’s speech was transcribed (${words} words) and compared with the stories by meaning and place names.`,
                postIds: [p.post.id],
              })
            : notChecked("media_forensics", "audio_transcript", m.transcriptNote ?? "The video’s speech was not transcribed."),
        );
      }

    // Measured and rejected (scripts/eval-ai-image.ts, data/ai-image-eval.json): the best open in-browser detector
    // flagged 37% of real photos in a public benchmark and called crops of real photos AI-made.
    log("AI-image detector: none accurate enough yet");
    out.push(notChecked("media_forensics", "ai_image_detector", "No AI-image detector is accurate enough yet: the best open one Echelon tested flagged over a third of real photos and called cropped real photos AI-made, so nothing was checked for AI generation."));
    out.push(notChecked("media_forensics", "face_swap", "Not run on the watched stories. Images and videos you upload on the Case File page do get a face-swap check."));
    return out;
  },
};

/* ───────────────────────── Provenance ───────────────────────── */

export const provenance: AgentRun = {
  name: "provenance",
  title: "Provenance",
  budgetMs: 3000,
  applies: hasImages,
  async run(ctx, log) {
    const images = storyImages(ctx);
    if (!ctx.archive.length) {
      log("no photo archive to search");
      return [notChecked("provenance", "archive_match", "This feed came with no photo archive, so older copies of its pictures from outside the feed were not looked for.")];
    }
    log(`searching ${ctx.archive.length} archive photos for ${images.length} ${images.length === 1 ? "image" : "images"}`);
    const archive = ctx.archive.map((a) => ({ ...a, v: a.variants.map(fromHex64) }));
    let best: { d: number; a: (typeof archive)[number]; img: (typeof images)[number] } | null = null;
    for (const img of images)
      for (const a of archive) {
        let d = 64;
        for (const x of img.variants) for (const y of a.v) d = Math.min(d, hamming64(x, y));
        // Ties go to a still image over a video frame: it shows the comparison better.
        if (!best || d < best.d || (d === best.d && img.still && !best.img.still)) best = { d, a, img };
      }
    if (best && best.d <= 6) {
      log(`match: ${best.a.outlet}, ${best.a.year} (distance ${best.d} of 64)`);
      return [
        evidence({
          id: "provenance:archive_match",
          agent: "provenance",
          signal: "archive_match",
          value: best.a.year,
          direction: "supports_false",
          strength: best.d <= 4 ? 0.9 : 0.75,
          status: "ok",
          reason: `The photo matches one published in ${best.a.year} by ${best.a.outlet}: "${best.a.caption}" It is being shared as if it were taken today.`,
          artifacts: { matchedItemId: best.a.id },
          postIds: [best.img.postId],
        }),
      ];
    }
    log("no earlier copy found");
    return [
      evidence({
        id: "provenance:archive_match",
        agent: "provenance",
        signal: "archive_match",
        value: null,
        direction: "neutral",
        strength: 0,
        status: "ok",
        reason: `No earlier copy of these images is in the known-image archive (${ctx.archive.length} photos). That does not prove they are new.`,
        postIds: [],
      }),
    ];
  },
};

/* ───────────────────────── Claim check ───────────────────────── */

export const claimCheck: AgentRun = {
  name: "claim_check",
  title: "Claim Check",
  budgetMs: 3000,
  applies: () => true,
  async run(ctx, log) {
    const out: Evidence[] = [];
    // One representative post per version of the story.
    // Only posts under check count: a branch check sees its parent for context, not as evidence.
    const reps = ctx.journey.steps
      .filter((s) => s.versionId === s.firstPostId)
      .map((s) => ctx.posts.find((p) => p.post.id === s.firstPostId))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    const storyEntities = new Set(ctx.posts.flatMap((p) => p.f.entities));
    log(`${reps.length} ${reps.length === 1 ? "version" : "versions"} against ${ctx.factChecks.length} fact-checks`);

    const bm = new BM25(ctx.factChecks.map((f) => `${f.claim} ${f.summary}`));
    type Best = { fc: (typeof ctx.factChecks)[number]; score: number; cos: number; matched: string[]; postId: string; stance: StanceReading };
    // Posts that repeat or ask about a claim and posts that dispute it are matched separately: a debunk
    // names the same places and words as its fake, and must not count as spreading it.
    let spread: Best | null = null;
    let disputed: Best | null = null;
    const stances = reps.map((p) => ({ p, s: ctx.stance ?? readStance(p.post.text) }));
    for (const { p, s } of stances) {
      const lex = bm.search(p.post.text);
      ctx.factChecks.forEach((fc, i) => {
        if (!fc.entities.some((e) => storyEntities.has(e))) return;
        const cos = cosine(p.f.embedding, Float32Array.from(fc.embedding));
        const sem = Math.min(1, Math.max(0, (cos - 0.82) / 0.12));
        const kw = lex[i].score / (lex[i].score + 4);
        const score = 0.65 * sem + 0.35 * kw;
        const b: Best = { fc, score, cos, matched: lex[i].matched, postId: p.post.id, stance: s };
        if (s.stance === "refutes") {
          if (!disputed || score > disputed.score) disputed = b;
        } else if (!spread || score > spread.score) spread = b;
      });
    }
    const sp = spread as Best | null;
    const dp = disputed as Best | null;
    const b = sp && sp.score >= 0.5 ? sp : dp && dp.score >= 0.5 ? dp : (sp ?? dp);
    const disputes = stances.filter((x) => x.s.stance === "refutes");
    if (disputes.length) log(`${disputes.length} ${disputes.length === 1 ? "version disputes" : "versions dispute"} the claim ("${disputes[0].s.cue}")`);
    if (b && b.score >= 0.5) {
      const refutes = b.stance.stance === "refutes";
      const asks = b.stance.stance === "discusses";
      // A post agrees with the fact-check when it repeats a true claim or disputes a false one.
      const agrees = (b.fc.rating === "true") !== refutes;
      log(`match: ${b.fc.id}, rated ${b.fc.rating} (similarity ${b.cos.toFixed(2)})${refutes ? `; the post disputes it ("${b.stance.cue}")` : asks ? "; the post only asks about it" : ""}`);
      const base = Math.min(0.9, 0.35 + 0.6 * b.score) * (b.fc.rating === "misleading" ? 0.8 : 1);
      out.push(
        evidence({
          id: "claim_check:fact_check_match",
          agent: "claim_check",
          signal: "fact_check_match",
          value: b.fc.id,
          direction: agrees ? "supports_true" : "supports_false",
          // Asking whether a rumour is true still carries it, but less than telling it.
          strength: asks ? base * 0.5 : base,
          status: "ok",
          reason: refutes
            ? `${b.fc.outlet} rated a matching claim ${b.fc.rating}: ${b.fc.summary} This post disputes that claim ("${b.stance.cue}"), so it ${agrees ? "agrees with" : "contradicts"} the fact-check.`
            : asks
              ? `${b.fc.outlet} rated a matching claim ${b.fc.rating}: ${b.fc.summary} This post asks about the claim ("${b.stance.cue}") rather than stating it, so it counts for less.`
              : `${b.fc.outlet} rated a matching claim ${b.fc.rating}: ${b.fc.summary} The post states the claim; no words in it dispute it.`,
          artifacts: { matchedItemId: b.fc.id, graphNodeIds: b.matched, stance: b.stance.stance },
          postIds: [b.postId],
        }),
      );
    } else {
      log(b ? `closest: ${b.fc.id}, too weak to count` : "no fact-check on these places or organisations");
      out.push(
        evidence({
          id: "claim_check:fact_check_match",
          agent: "claim_check",
          signal: "fact_check_match",
          value: null,
          direction: "neutral",
          strength: 0,
          status: "ok",
          reason: disputes.length
            ? `No fact-check in the archive matches this claim. ${disputes.length === stances.length ? "The post disputes" : "Some versions dispute"} the claim ("${disputes[0].s.cue}"), which on its own proves nothing either way.`
            : "No fact-check in the archive matches this claim. That says nothing either way.",
          postIds: [],
        }),
      );
    }

    // Fact-checkers worldwide, for an upload: published reviews found by searching its text.
    if (ctx.live) out.push(liveEvidence(ctx.live, ctx.posts.find((p) => p.post.id === ctx.live!.postId)?.post.text ?? "", log, ctx.stance));

    // A date that changed between versions of the same story.
    const dated = ctx.journey.steps.filter((s) => s.via.kind === "change" && s.via.labels.includes("date_edit"));
    if (dated.length) {
      log(`date or time changed in ${dated.length} ${dated.length === 1 ? "version" : "versions"}`);
      out.push(
        evidence({
          id: "claim_check:date_changed",
          agent: "claim_check",
          signal: "date_changed",
          value: dated.length,
          direction: "supports_false",
          strength: 0.6,
          status: "ok",
          reason: "Later versions changed a date or time from the original post, which can stretch or move a real event.",
          postIds: dated.map((s) => s.firstPostId),
        }),
      );
    }
    const rewrites = ctx.journey.steps.filter((s) => s.via.kind === "change" && s.via.labels.some((l) => CONTENT_CHANGES.includes(l)));
    log(`${rewrites.length} content ${rewrites.length === 1 ? "change" : "changes"} between versions`);
    out.push(notChecked("claim_check", "claim_extraction", "Claims were not extracted by the language model in this build; matching used the posts' full text, and stance was read from explicit words such as \"fake\" or \"फर्जी\"."));
    return out;
  },
};

function liveEvidence(live: NonNullable<StoryContext["live"]>, text: string, log: (l: string) => void, stance?: StanceReading): Evidence {
  if (live.status !== "ok") {
    log(`fact-checkers worldwide: not searched (${live.note ?? live.status})`);
    return notChecked("claim_check", "live_fact_check", live.note ?? "The live fact-check search did not run.");
  }
  const rated = live.matches.filter((m) => m.verdict !== null);
  const b = rated[0];
  if (!b) {
    const unrated = live.matches[0];
    log(`fact-checkers worldwide: ${live.searched} reviews found, ${unrated ? "none with a clear rating" : "none about this claim"}`);
    return evidence({
      id: "claim_check:live_fact_check",
      agent: "claim_check",
      signal: "live_fact_check",
      value: unrated?.url ?? null,
      direction: "neutral",
      strength: 0,
      status: "ok",
      reason: unrated
        ? `${unrated.publisher} reviewed a claim like this ("${unrated.claim.slice(0, 160)}") and rated it "${unrated.rating}", which is neither true nor false. That does not count either way.`
        : `Searched published fact-checks from fact-checkers worldwide (${live.searched} reviews came back for these words); none is about this claim. That says nothing either way.`,
      artifacts: unrated ? { source: { publisher: unrated.publisher, url: unrated.url, rating: unrated.rating, claim: unrated.claim, reviewDate: unrated.reviewDate, site: unrated.site } } : {},
      postIds: [],
    });
  }
  const s = stance ?? readStance(text);
  const refutes = s.stance === "refutes";
  const agrees = (b.verdict === "true") !== refutes;
  const base = Math.min(0.9, 0.4 + 0.5 * b.relevance) * (b.verdict === "misleading" ? 0.8 : 1) * (s.stance === "discusses" ? 0.5 : 1);
  const when = b.reviewDate ? ` on ${b.reviewDate.slice(0, 10)}` : "";
  const how = b.by === "meaning" ? "matched by meaning" : "matched by shared words only, which is weaker";
  log(`fact-checkers worldwide: ${b.publisher} rated a matching claim "${b.rating}" (${how})`);
  return evidence({
    id: "claim_check:live_fact_check",
    agent: "claim_check",
    signal: "live_fact_check",
    value: b.url,
    direction: agrees ? "supports_true" : "supports_false",
    strength: Math.round(base * 1000) / 1000,
    status: "ok",
    reason:
      `${b.publisher} reviewed the claim "${b.claim.slice(0, 200)}"${when} and rated it "${b.rating}" (${how}).` +
      (refutes ? ` This post disputes that claim ("${s.cue}"), so it ${agrees ? "agrees with" : "contradicts"} the fact-check.` : s.stance === "discusses" ? ` This post asks about the claim rather than stating it, so it counts for less.` : ""),
    artifacts: { stance: s.stance, source: { publisher: b.publisher, url: b.url, rating: b.rating, claim: b.claim, reviewDate: b.reviewDate, site: b.site } },
    postIds: [live.postId],
  });
}

/* ───────────────────────── Source reputation ───────────────────────── */

/**
 * How much a trusted account vouches for its story, and how much when its own first post carries somebody's photo
 * with new words stamped on it. Officials do caption photos and accounts do get hacked, so the smaller credit is set
 * by hand to leave that edit undecided, for a person, rather than excused or called fake. An edit someone else makes
 * later, or a plain crop, takes nothing away from the account.
 */
export const TRUST = { full: 0.55, stamped: 0.3 } as const;

export const sourceReputation: AgentRun = {
  name: "source_reputation",
  title: "Source Reputation",
  budgetMs: 2000,
  applies: () => true,
  async run(ctx, log) {
    const out: Evidence[] = [];
    const root = ctx.posts.find((p) => p.post.id === ctx.journey.rootPostId) ?? ctx.posts[0];
    const acct = ctx.accounts.get(root.post.authorId);
    if (!acct) {
      log("the post is your upload; no account history");
      out.push(notChecked("source_reputation", "patient_zero", "This post is your upload, which has no account history to weigh."));
    } else {
      const years = (ctx.simStart - Date.parse(acct.createdAt)) / (365 * DAY);
      log(`first post: @${acct.handle}, ${acct.verified ? "verified, " : ""}${years >= 1 ? `${Math.floor(years)} y old` : `${Math.round(years * 365)} days old`}`);
      const trusted = acct.verified && years >= 1;
      const fresh = years * 365 < 30;
      const stamped = trusted && ctx.journey.steps.some((s) => s.via.kind === "change" && s.via.labels.includes("overlay") && s.postIds.includes(root.post.id));
      if (stamped) log("its own picture has new words stamped on it, so its standing counts for less");
      out.push(
        evidence({
          id: "source_reputation:patient_zero",
          agent: "source_reputation",
          signal: "patient_zero",
          value: acct.handle,
          direction: trusted ? "supports_true" : fresh ? "supports_false" : "neutral",
          strength: trusted ? (stamped ? TRUST.stamped : TRUST.full) : fresh ? 0.35 : 0,
          status: "ok",
          reason: trusted
            ? `The story started with @${acct.handle} (${acct.displayName}), a verified account with ${Math.floor(years)} years of history.${stamped ? " Its own picture has new words stamped on it, so that counts for less." : ""}`
            : fresh
              ? `The story started with @${acct.handle}, an account created ${Math.round(years * 365)} days ago.`
              : `The story started with @${acct.handle}, an ordinary account with no special standing.`,
          postIds: [root.post.id],
        }),
      );
    }

    const authors = [...new Set(ctx.posts.map((p) => p.post.authorId))].map((id) => ctx.accounts.get(id)).filter(Boolean);
    const young = authors.filter((a) => ctx.simStart - Date.parse(a!.createdAt) < 90 * DAY).length;
    const share = authors.length ? young / authors.length : 0;
    log(`${young} of ${authors.length} accounts are under 90 days old`);
    out.push(
      evidence({
        id: "source_reputation:new_accounts",
        agent: "source_reputation",
        signal: "new_accounts",
        value: Math.round(share * 100) / 100,
        direction: share >= 0.3 ? "supports_false" : "neutral",
        strength: share >= 0.3 ? Math.min(0.6, share) : 0,
        status: "ok",
        reason: `${pct(share)} of the accounts spreading it are under 90 days old.`,
        postIds: [],
      }),
    );
    return out;
  },
};

/* ───────────────────────── Coordination ───────────────────────── */

export const coordination: AgentRun = {
  name: "coordination",
  title: "Coordination",
  budgetMs: 2000,
  applies: () => true,
  async run(ctx, log) {
    // One new account is "all of the accounts, made in the same week": a group needs three to be one.
    const accounts = new Set(ctx.posts.map((p) => p.post.authorId)).size;
    if (accounts < 3) {
      log(`${accounts} ${accounts === 1 ? "account" : "accounts"}: too few to act as a group`);
      return [evidence({ id: "coordination:score", agent: "coordination", signal: "coordination_score", value: 0, direction: "neutral", strength: 0, status: "ok", reason: `Only ${accounts} ${accounts === 1 ? "account has" : "accounts have"} posted it, too few to look for a coordinated group.`, postIds: [] })];
    }
    const r = coordinationScore(ctx.posts, ctx.accounts, ctx.simStart);
    const out: Evidence[] = r.signals.map((s) =>
      s.value === null
        ? notChecked("coordination", s.name, `${s.label}: ${s.detail}.`)
        : evidence({
            id: `coordination:${s.name}`,
            agent: "coordination",
            signal: s.name,
            value: Math.round(s.value * 100) / 100,
            direction: "neutral",
            strength: 0,
            status: "ok",
            reason: `${s.label}: ${s.detail}.`,
            postIds: [],
          }),
    );
    for (const s of r.signals) if (s.value !== null) log(`${s.label.toLowerCase()}: ${pct(s.value)}${s.fired ? " (fired)" : ""}`);
    log(`coordination score ${pct(r.score)}${r.placeholder ? " (placeholder weights)" : ""}`);
    out.unshift(
      evidence({
        id: "coordination:score",
        agent: "coordination",
        signal: "coordination_score",
        value: Math.round(r.score * 100) / 100,
        direction: r.score >= 0.5 ? "supports_false" : "neutral",
        // Timing and wording alone cannot tell a campaign from a crowd, so without a second sign it only asks for a person.
        strength: r.score < 0.5 ? 0 : r.secondSign ? r.score : 0.2,
        status: "ok",
        reason:
          r.score >= 0.5
            ? `Spread looks coordinated (${pct(r.score)}): ${r.signals
                .filter((s) => s.fired)
                .map((s) => s.label.toLowerCase())
                .join(", ")}.${r.secondSign ? ` A second sign agrees: ${r.secondSign}.` : " Nothing else ties the accounts together, and a crowd reacting to one event looks the same, so this alone does not make it a campaign."}`
            : `No sign of coordination (${pct(r.score)}).`,
        artifacts: r.score >= 0.5 ? { graphNodeIds: r.suspects } : {},
        postIds: [],
      }),
    );
    return out;
  },
};

export const AGENTS: AgentRun[] = [mediaForensics, provenance, claimCheck, sourceReputation, coordination];
