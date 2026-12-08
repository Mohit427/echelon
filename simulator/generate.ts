/**
 * Deterministic seed-feed generator. Same seed + same manifest = byte-identical output.
 * Produces the public feed (accounts + posts) and, separately, the ground truth.
 */
import type { Account, Lang, Media, MutationLabel, Platform, Post } from "../engine/contracts";
import { expSample, mulberry32, pick, randInt, shuffle, type Rng } from "../engine/util/rng";
import type { MediaManifest } from "./assets";
import {
  NOISE_CLOSERS_EN,
  NOISE_CLOSERS_HI,
  NOISE_EN,
  NOISE_HI,
  NOISE_OPENERS_EN,
  STORIES,
  type MutationStory,
  type Story,
  type TemplateStory,
} from "./stories";
import {
  BIO_CAMPAIGN,
  BIO_ORGANIC,
  FIRST_NAMES,
  MIN,
  NAMED_ACCOUNTS,
  SIM_HOURS,
  SIM_START,
  SURNAME_INITIALS,
} from "./world";

export const TARGET_POSTS = 1500;
const DAY = 24 * 60 * MIN;

export interface GroundTruth {
  seed: number;
  storyOf: Record<string, string | null>;
  stories: {
    id: string;
    kind: Story["kind"];
    label: Story["label"];
    claim: string;
    start: string;
    postIds: string[];
    campaignAccounts: string[];
  }[];
  /** Known parent relations (forwards, reposts, mutations) with their true labels. */
  edges: { childId: string; parentId: string; labels: MutationLabel[] }[];
  /** For mutation stories: which stage each post belongs to. */
  stageOf: Record<string, { story: string; stage: number }>;
}

export interface SeedFeed {
  version: 1;
  seed: number;
  simStart: string;
  simEnd: string;
  accounts: Account[];
  posts: Post[];
}

interface Draft {
  tmp: number;
  t: number;
  platform: Platform;
  authorId: string;
  text: string;
  lang: Lang;
  media: string[]; // asset ids
  parentTmp: number | null;
  /** Whether the platform exposes the parent (repost/quote) or hides it (chat forward). */
  parentVisible: boolean;
  relation: Post["relation"];
  story: string | null;
  stage?: number;
  gtParent?: number;
  gtLabels?: MutationLabel[];
}

export function generateSeed(seed: number, manifest: MediaManifest): { feed: SeedFeed; truth: GroundTruth } {
  const rng = mulberry32(seed);
  const accounts: Account[] = [];
  const drafts: Draft[] = [];
  let tmp = 0;
  const end = SIM_START + SIM_HOURS * 60 * MIN;

  // ── Accounts ─────────────────────────────────────────────
  const usedHandles = new Set<string>();
  const handle = (base: string) => {
    let h = base;
    while (usedHandles.has(h)) h = base + randInt(rng, 2, 99);
    usedHandles.add(h);
    return h;
  };
  const named = new Map<string, string>();
  for (const n of NAMED_ACCOUNTS) {
    const id = `A-${n.handle}`;
    named.set(n.key, id);
    accounts.push({
      id,
      platform: "chirp",
      handle: handle(n.handle),
      displayName: n.name,
      createdAt: new Date(SIM_START - randInt(rng, 4, 9) * 365 * DAY).toISOString(),
      followers: n.followers,
      postsTotal: randInt(rng, 3000, 20000),
      verified: n.verified,
      bio: n.bio,
    });
  }

  const organicByPlatform: Record<Platform, string[]> = { chirp: [], relay: [], reel: [] };
  const platforms: Platform[] = ["chirp", "relay", "reel"];
  for (let i = 0; i < 540; i++) {
    const platform = i % 10 < 5 ? "chirp" : i % 10 < 8 ? "relay" : "reel";
    const first = pick(rng, FIRST_NAMES);
    const initial = pick(rng, SURNAME_INITIALS);
    const id = `A-${String(i + 1).padStart(4, "0")}`;
    const ageDays = Math.floor(200 + rng() * 3000);
    accounts.push({
      id,
      platform,
      handle: handle(platform === "relay" ? `${first}.${initial.toLowerCase()}` : `${first}_${initial.toLowerCase()}${randInt(rng, 1, 99)}`),
      displayName: `${cap(first)} ${initial}.`,
      createdAt: new Date(SIM_START - ageDays * DAY).toISOString(),
      followers: Math.floor(Math.exp(3 + rng() * 5.5)),
      postsTotal: Math.floor(ageDays * (0.2 + rng() * 3)),
      verified: false,
      bio: pick(rng, BIO_ORGANIC),
    });
    organicByPlatform[platform].push(id);
  }

  const campaignAccounts = new Map<string, Record<Platform, string[]>>();
  for (const s of STORIES.filter((x) => x.kind === "campaign")) {
    const pool: Record<Platform, string[]> = { chirp: [], relay: [], reel: [] };
    // All created within the same six-day window, two to three weeks before.
    const windowStart = SIM_START - randInt(rng, 14, 21) * DAY;
    for (let i = 0; i < 24; i++) {
      const platform = platforms[i % 3 === 0 ? 1 : i % 5 === 0 ? 2 : 0];
      const first = pick(rng, FIRST_NAMES);
      const id = `A-${s.id}-${String(i + 1).padStart(2, "0")}`;
      accounts.push({
        id,
        platform,
        handle: handle(`${first}${randInt(rng, 1000, 9999)}`),
        displayName: `${cap(first)} ${pick(rng, SURNAME_INITIALS)}.`,
        createdAt: new Date(windowStart + rng() * 6 * DAY).toISOString(),
        followers: randInt(rng, 0, 60),
        postsTotal: randInt(rng, 3, 40),
        verified: false,
        bio: pick(rng, BIO_CAMPAIGN),
      });
      pool[platform].push(id);
    }
    campaignAccounts.set(s.id, pool);
  }

  const organicAuthor = (platform: Platform) => pick(rng, organicByPlatform[platform]);
  const weightedPlatform = (w: Partial<Record<Platform, number>>): Platform => {
    const entries = Object.entries(w) as [Platform, number][];
    const total = entries.reduce((a, [, v]) => a + v, 0);
    let r = rng() * total;
    for (const [p, v] of entries) if ((r -= v) <= 0) return p;
    return entries[entries.length - 1][0];
  };

  const add = (d: Omit<Draft, "tmp">) => {
    const draft = { ...d, tmp: tmp++, t: Math.min(end - MIN, Math.max(SIM_START, Math.round(d.t))) };
    drafts.push(draft);
    return draft;
  };

  const mediaFor = (platform: Platform, asset: string | undefined, force = false): string[] => {
    if (!asset) return [];
    if (platform === "reel") return [`video:${asset}`];
    return force ? [asset] : [];
  };

  // ── Stories ──────────────────────────────────────────────
  for (const story of STORIES) {
    const t0 = SIM_START + story.start * MIN;
    if (story.kind === "mutation") generateMutation(story, t0);
    else if (story.kind === "campaign") generateCampaign(story, t0);
    else generateTemplated(story, t0);
  }

  function generateTemplated(s: TemplateStory, t0: number) {
    const own: Draft[] = [];
    const reelAsset = s.image ?? `card-${s.id.slice(2).toLowerCase()}`;
    for (let i = 0; i < s.count; i++) {
      const isOrigin = i === 0;
      const platform: Platform = isOrigin ? (s.originAccount ? "chirp" : weightedPlatform(s.platforms)) : weightedPlatform(s.platforms);
      const t = isOrigin ? t0 : t0 + triangular(rng, 0.22) * s.span * MIN;
      const author = isOrigin && s.originAccount ? named.get(s.originAccount)! : organicAuthor(platform);
      const hasImage = s.image ? isOrigin || rng() < (s.imageShare ?? 0) : false;
      const earlier = own.filter((d) => d.t <= t && d.platform !== "reel");

      // Some shares are straight copies: reposts on Chirp, forwards on Relay.
      if (!isOrigin && platform !== "reel" && earlier.length && rng() < (s.kind === "organic" ? 0.18 : 0.5)) {
        const parent = pick(rng, earlier);
        own.push(
          add({
            t,
            platform,
            authorId: author,
            text: parent.text,
            lang: parent.lang,
            media: parent.media,
            parentTmp: parent.tmp,
            parentVisible: platform === "chirp",
            relation: platform === "chirp" ? "repost" : "forward",
            story: s.id,
            gtParent: parent.tmp,
            gtLabels: ["copy"],
          }),
        );
        continue;
      }
      const lang: Lang = rng() < s.hiShare && !isOrigin ? "hi" : "en";
      const base = lang === "hi" ? pick(rng, s.hi) : isOrigin ? s.en[0] : pick(rng, s.en);
      own.push(
        add({
          t,
          platform,
          authorId: author,
          text: s.kind === "organic" ? lightVariation(rng, base, lang) : base,
          lang,
          media: platform === "reel" ? mediaFor("reel", reelAsset) : hasImage ? [s.image!] : [],
          parentTmp: null,
          parentVisible: false,
          relation: "none",
          story: s.id,
        }),
      );
    }
  }

  function generateCampaign(s: TemplateStory, t0: number) {
    const pool = campaignAccounts.get(s.id)!;
    const own: Draft[] = [];
    const nAmplify = Math.round(s.count * 0.18);
    const nCoord = s.count - nAmplify;
    // Bursts: Chirp first, then a hop to Relay, then everything including Reel.
    const bursts = [
      { at: 0, platforms: ["chirp"] as Platform[] },
      { at: 0.28, platforms: ["relay", "relay", "chirp"] as Platform[] },
      { at: 0.55, platforms: ["chirp", "relay", "reel"] as Platform[] },
      { at: 0.8, platforms: ["relay", "reel", "chirp"] as Platform[] },
    ];
    let made = 0;
    bursts.forEach((b, bi) => {
      const n = bi === bursts.length - 1 ? nCoord - made : Math.round(nCoord / bursts.length);
      const templateBias = bi % s.en.length;
      for (let i = 0; i < n; i++, made++) {
        const platform = pick(rng, b.platforms);
        const authors = pool[platform].length ? pool[platform] : pool.chirp;
        const author = made === 0 ? pool.chirp[0] : pick(rng, authors);
        // Synchronised: the whole burst lands within about three minutes.
        const t = t0 + b.at * s.span * MIN + (made === 0 ? 0 : rng() * 3 * MIN);
        const lang: Lang = made > 0 && rng() < s.hiShare ? "hi" : "en";
        const base =
          lang === "hi" ? pick(rng, s.hi) : rng() < 0.7 ? s.en[templateBias] : pick(rng, s.en);
        const withCard = platform === "reel" || rng() < (s.imageShare ?? 0);
        own.push(
          add({
            t,
            platform,
            authorId: author,
            text: perturb(rng, base, platform, lang),
            lang,
            media: platform === "reel" ? mediaFor("reel", s.image) : withCard ? [s.image!] : [],
            parentTmp: null,
            parentVisible: false,
            relation: platform === "relay" ? "forward" : "none",
            story: s.id,
          }),
        );
      }
    });
    for (let i = 0; i < nAmplify; i++) {
      const platform: Platform = rng() < 0.6 ? "chirp" : "relay";
      const lang: Lang = rng() < 0.35 ? "hi" : "en";
      add({
        t: t0 + (10 + rng() * (s.span + 20)) * MIN,
        platform,
        authorId: organicAuthor(platform),
        text: lang === "hi" ? pick(rng, s.amplifyHi!) : pick(rng, s.amplifyEn!),
        lang,
        media: [],
        parentTmp: null,
        parentVisible: false,
        relation: "none",
        story: s.id,
      });
    }
    void own;
  }

  function generateMutation(s: MutationStory, t0: number) {
    const byStage: Draft[][] = s.stages.map(() => []);
    s.stages.forEach((stage, k) => {
      const n = Math.max(2, Math.round(s.count * stage.weight));
      const stageStart = t0 + stage.at * MIN;
      const nextAt = k + 1 < s.stages.length ? s.stages[k + 1].at : stage.at + 60;
      for (let i = 0; i < n; i++) {
        const first = i === 0;
        const platform: Platform = first
          ? stage.platform
          : stage.image
            ? weightedPlatform(s.platforms)
            : weightedPlatform({ relay: 0.75, chirp: 0.25 });
        const t = first ? stageStart : stageStart + (2 + rng() * (nextAt - stage.at + 40)) * MIN;
        const author = first && k === 0 && s.originAccount ? named.get(s.originAccount)! : organicAuthor(platform);

        let parent: Draft | undefined;
        let labels: MutationLabel[] = ["copy"];
        if (first && k > 0) {
          const prev = byStage[k - 1].filter((d) => d.t <= t);
          parent = prev.length ? pick(rng, prev) : byStage[k - 1][0];
          labels = stage.labels;
        } else if (!first) {
          const same = byStage[k].filter((d) => d.t <= t);
          parent = same.length ? pick(rng, same) : byStage[k][0];
        }

        let image = stage.image;
        if (k === 0 && !first && s.reencodedImage && platform === "relay" && rng() < 0.5) {
          image = s.reencodedImage;
          // A copy of an already re-encoded forward is just a copy.
          if (!parent?.media.includes(s.reencodedImage)) labels = ["reencode"];
        }
        // Forwarding across a language boundary is a translation, whatever else changed.
        if (parent && parent.lang !== stage.lang && !labels.includes("translation"))
          labels = [...labels.filter((l) => l !== "copy"), "translation"];

        byStage[k].push(
          add({
            t,
            platform,
            authorId: author,
            text: stage.text,
            lang: stage.lang,
            media: platform === "reel" ? mediaFor("reel", stage.image) : image ? [image] : [],
            parentTmp: parent ? parent.tmp : null,
            parentVisible: Boolean(parent) && platform === "chirp",
            relation: parent ? (platform === "chirp" ? (first ? "quote" : "repost") : "forward") : "none",
            story: s.id,
            stage: k,
            gtParent: parent?.tmp,
            gtLabels: parent ? labels : undefined,
          }),
        );
      }
    });
  }

  // ── Noise ────────────────────────────────────────────────
  const storyPosts = drafts.length;
  const noiseCombos = shuffle(
    rng,
    [
      ...NOISE_EN.flatMap((s) => NOISE_OPENERS_EN.flatMap((o) => NOISE_CLOSERS_EN.map((c) => ({ lang: "en" as Lang, text: o + lowerFirst(s, o) + c })))),
      ...NOISE_HI.flatMap((s) => NOISE_CLOSERS_HI.map((c) => ({ lang: "hi" as Lang, text: s + c }))),
    ].filter((v, i, a) => a.findIndex((x) => x.text === v.text) === i),
  );
  for (let i = 0; storyPosts + i < TARGET_POSTS; i++) {
    const platform: Platform = rng() < 0.65 ? "chirp" : "relay";
    const c = noiseCombos[i % noiseCombos.length];
    add({
      t: SIM_START + rng() * SIM_HOURS * 60 * MIN,
      platform,
      authorId: organicAuthor(platform),
      text: c.text,
      lang: c.lang,
      media: [],
      parentTmp: null,
      parentVisible: false,
      relation: "none",
      story: null,
    });
  }

  // ── Finalise: order by time, assign ids, resolve parents ──
  drafts.sort((a, b) => a.t - b.t || a.tmp - b.tmp);
  // A child must never precede its parent after clamping.
  const tmpToDraft = new Map(drafts.map((d) => [d.tmp, d]));
  for (const d of drafts)
    if (d.parentTmp !== null) {
      const p = tmpToDraft.get(d.parentTmp)!;
      if (d.t < p.t) d.t = p.t + 1000;
    }
  drafts.sort((a, b) => a.t - b.t || a.tmp - b.tmp);
  const idOf = new Map(drafts.map((d, i) => [d.tmp, `P-${String(i + 1).padStart(4, "0")}`]));
  const forwardCounts = new Map<number, number>();

  const posts: Post[] = drafts.map((d) => {
    let forwardCount = 0;
    if (d.platform === "relay") {
      const base = d.parentTmp !== null ? (forwardCounts.get(d.parentTmp) ?? 0) + 1 : d.relation === "forward" ? randInt(rng, 1, 4) : 0;
      forwardCount = base;
      forwardCounts.set(d.tmp, base);
    }
    const media: Media[] = d.media.map((assetId, mi) => {
      const m = manifest[assetId];
      if (!m) throw new Error(`Missing media asset in manifest: ${assetId}`);
      return {
        id: `${idOf.get(d.tmp)}-m${mi}`,
        type: m.type,
        src: m.src,
        sha256: m.sha256,
        width: m.width,
        height: m.height,
        ...(m.poster ? { poster: m.poster } : {}),
      };
    });
    return {
      id: idOf.get(d.tmp)!,
      platform: d.platform,
      authorId: d.authorId,
      createdAt: new Date(d.t).toISOString(),
      text: d.text,
      lang: d.lang,
      media,
      parentId: d.parentVisible && d.parentTmp !== null ? idOf.get(d.parentTmp)! : null,
      relation: d.relation,
      forwardCount,
    };
  });

  const truth: GroundTruth = {
    seed,
    storyOf: Object.fromEntries(drafts.map((d) => [idOf.get(d.tmp)!, d.story])),
    stories: STORIES.map((s) => ({
      id: s.id,
      kind: s.kind,
      label: s.label,
      claim: s.claim,
      start: new Date(SIM_START + s.start * MIN).toISOString(),
      postIds: drafts.filter((d) => d.story === s.id).map((d) => idOf.get(d.tmp)!),
      campaignAccounts: s.kind === "campaign" ? Object.values(campaignAccounts.get(s.id)!).flat() : [],
    })),
    edges: drafts
      .filter((d) => d.gtParent !== undefined)
      .map((d) => ({ childId: idOf.get(d.tmp)!, parentId: idOf.get(d.gtParent!)!, labels: d.gtLabels ?? ["copy"] })),
    stageOf: Object.fromEntries(
      drafts.filter((d) => d.stage !== undefined).map((d) => [idOf.get(d.tmp)!, { story: d.story!, stage: d.stage! }]),
    ),
  };

  return {
    feed: {
      version: 1,
      seed,
      simStart: new Date(SIM_START).toISOString(),
      simEnd: new Date(end).toISOString(),
      accounts,
      posts,
    },
    truth,
  };
}

// ── helpers ────────────────────────────────────────────────
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const lowerFirst = (s: string, opener: string) => (opener ? s[0].toLowerCase() + s.slice(1) : s);

/** Triangular sample in [0, 1] with the given mode: stories ramp up fast and tail off. */
function triangular(rng: Rng, mode: number): number {
  const u = rng();
  return u < mode ? Math.sqrt(u * mode) : 1 - Math.sqrt((1 - u) * (1 - mode));
}

/** Organic posters phrase things a little differently each time. */
function lightVariation(rng: Rng, text: string, lang: Lang): string {
  const r = rng();
  if (lang === "hi") return r < 0.2 ? text + " 🙏" : r < 0.3 ? "अपडेट: " + text : text;
  if (r < 0.12) return "Heads up: " + text[0].toLowerCase() + text.slice(1);
  if (r < 0.22) return text + " 👍";
  if (r < 0.3) return "FYI " + text[0].toLowerCase() + text.slice(1);
  return text;
}

/** Campaign copy-paste with the tiny edits that templated accounts make. */
function perturb(rng: Rng, text: string, platform: Platform, lang: Lang): string {
  let out = text;
  const r = rng();
  if (r < 0.25) out = out + pick(rng, [" 🚨", " ‼️", " 🙏🙏", " ⚠️"]);
  else if (r < 0.4) out = out.replace(/!$/, "!!!");
  else if (r < 0.5 && lang === "en") out = out.replace(/\bnow\b/i, "NOW");
  if (platform === "relay" && rng() < 0.35) out = (lang === "hi" ? "जैसा मिला वैसा फ़ॉरवर्ड: " : "Forwarded as received: ") + out;
  if (rng() < 0.15) out = out + (lang === "hi" ? " #सावधान" : " #StaySafe");
  return out;
}

export { expSample };
