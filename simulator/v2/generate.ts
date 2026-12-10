/**
 * Simulator v2: a deterministic feed generator. Given a world, a seed and templates, it
 * writes canonical FeedItems (what any feed becomes after the adapter), recipes for the
 * media they carry, archive entries for old photos, and the answer key. The engine never
 * reads the answer key; only the eval harness does.
 */
import type { FeedItem, FeedItemType } from "../../engine/feed/schema";
import type { Platform, VerdictLabel } from "../../engine/contracts";
import { mulberry32, pick, randInt, shuffle, type Rng } from "../../engine/util/rng";
import { NOISE_EN, NOISE_HI, TEMPLATES, type FakeType, type HardReal, type Template, type Truth } from "./templates";
import type { WorldSpec } from "./worlds";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/** How to render one media file (scripts/build-feed.ts does it with sharp and ffmpeg). */
export type MediaRecipe =
  | { kind: "photo"; base: string; ops: PhotoOp[] }
  | { kind: "card"; style: "notice" | "post"; title: string; body: string; ops: PhotoOp[] }
  | { kind: "placeholder"; media: "image" | "video" | "audio"; label: string; seed: string }
  | { kind: "video"; still: MediaRecipe; compressed: boolean };
export type PhotoOp = { op: "crop"; x: number; y: number; w: number; h: number } | { op: "overlay"; text: string } | { op: "jpeg"; quality: number } | { op: "blur"; sigma: number } | { op: "resize"; width: number };

export interface AnswerItem {
  story: string | null;
  truth: Truth;
  mediaType: FeedItemType;
  fakeType: FakeType | null;
  hardReal: HardReal | null;
  /** What made or edited the media, when known: a generator, an edit, or "pending" for placeholders. */
  generator: string | null;
  edit: string | null;
  /** Augmentations applied to this copy: recompress, crop, resize, screenshot. */
  augment: string[];
  /** The media is a labelled placeholder awaiting a generator or a consenting person. */
  placeholder: boolean;
}

export interface AnswerStory {
  id: string;
  template: string;
  truth: Truth;
  kind: VerdictLabel;
  fakeType: FakeType | null;
  hardReal: HardReal | null;
  claim: string;
  start: string;
  /** When someone first reported it; null for real stories. */
  reportedAt: string | null;
  itemIds: string[];
  /** Whether the builders have seen this template, generator and edit type (false only in heldout). */
  seen: boolean;
}

export interface AnswerKey {
  feed: string;
  world: string;
  seed: number;
  simStart: string;
  simEnd: string;
  items: Record<string, AnswerItem>;
  stories: AnswerStory[];
}

export interface ArchiveEntry {
  id: string;
  /** Media recipe key, rendered and hashed by the build script. */
  media: string;
  year: number;
  outlet: string;
  caption: string;
}

export interface GeneratedFeed {
  items: FeedItem[];
  key: AnswerKey;
  /** media path (relative to the feed folder) -> recipe */
  media: Record<string, MediaRecipe>;
  archive: ArchiveEntry[];
}

interface Acct {
  handle: string;
  createdAt: number;
  followers: number;
  verified: boolean;
}

const FIRST = ["arin", "bela", "cyrus", "dhruv", "elin", "farah", "gia", "hari", "ines", "jai", "kavya", "lev", "maya", "nikhil", "ola", "pia", "quinn", "ravi", "sia", "tomas", "uma", "vik", "wren", "yara", "zane", "anu", "bodhi", "chitra", "dani", "eshan"];
const NETWORK = ["truth", "wakeup", "real_news", "insider", "alert", "voice", "patriot", "awaaz", "khabar", "exposed"];

function fill(s: string, slots: Record<string, string>): string {
  return s.replace(/\{(\w+)\}/g, (_, k: string) => slots[k] ?? `{${k}}`);
}

function slotsFor(world: WorldSpec, rng: Rng, place: { en: string; hi: string }): Record<string, string> {
  const o = world.org;
  const ev = pick(rng, world.events);
  const ex = pick(rng, world.experts);
  return {
    city: world.city.en, city_hi: world.city.hi,
    place: place.en, place_hi: place.hi,
    water: o.water.en, water_hi: o.water.hi,
    power: o.power.en, power_hi: o.power.hi,
    council: o.council.en, council_hi: o.council.hi,
    hospital: o.hospital.en, hospital_hi: o.hospital.hi,
    transit: o.transit.en, transit_hi: o.transit.hi,
    port: o.port.en, port_hi: o.port.hi,
    pharma: o.pharma.en, pharma_hi: o.pharma.hi,
    schools: o.schools.en, schools_hi: o.schools.hi,
    event: ev.en, event_hi: ev.hi,
    expert: ex.en, expert_hi: ex.hi,
  };
}

export interface FeedOptions {
  feed: string;
  world: WorldSpec;
  seed: number;
  /** ISO start of the simulated morning. */
  simStart: string;
  hours?: number;
  templates?: Template[];
  noise?: number;
  /** Mark every story as seen by the builders (false for heldout templates). */
  seen?: boolean;
  /** The generated image for the AI-image story: a file, its generator, and what it shows. */
  generated?: { file: string; generator: string; subject: string; subject_hi: string };
  /** Camera photos (CC0) for real stories, used in order. */
  realPhotos?: string[];
}

export function generateFeed(o: FeedOptions): GeneratedFeed {
  const rng = mulberry32(o.seed);
  const start = Date.parse(o.simStart);
  const end = start + (o.hours ?? 6) * 60 * MIN;
  const templates = o.templates ?? TEMPLATES;
  const p = o.feed.slice(0, 3).toUpperCase();
  const items: (FeedItem & { _t: number })[] = [];
  const answers: Record<string, AnswerItem> = {};
  const media: Record<string, MediaRecipe> = {};
  const archive: ArchiveEntry[] = [];
  const stories: AnswerStory[] = [];
  let n = 0;
  const nextId = () => `${p}-${String(++n).padStart(4, "0")}`;

  // ── People ──
  const organic: Acct[] = Array.from({ length: 320 }, (_, i) => ({
    handle: `${pick(rng, FIRST)}${pick(rng, ["", "_", "."])}${pick(rng, FIRST).slice(0, 3)}${randInt(rng, 1, 99)}`.slice(0, 24) + (i % 7 === 0 ? "x" : ""),
    createdAt: start - randInt(rng, 200, 3000) * DAY,
    followers: Math.round(Math.exp(3 + rng() * 5)),
    verified: false,
  }));
  const official = (h: string): Acct => ({ handle: h, createdAt: start - randInt(rng, 1500, 4000) * DAY, followers: randInt(rng, 9000, 180000), verified: true });
  const officials = Object.fromEntries(Object.entries(o.world.org).filter(([, v]) => "handle" in v).map(([k, v]) => [k, official((v as { handle: string }).handle)])) as Record<string, Acct>;
  const outlets = o.world.outlets.map((x) => official(x.handle));
  const newcomer = (): Acct => ({ handle: `${pick(rng, FIRST)}_new${randInt(rng, 10, 99)}`, createdAt: start - randInt(rng, 2, 20) * DAY, followers: randInt(rng, 3, 90), verified: false });

  const push = (it: Omit<FeedItem, "id" | "extra" | "lang" | "t"> & { lang: string | null }, t: number, a: AnswerItem): FeedItem & { _t: number } => {
    const id = nextId();
    const item = { ...it, id, t: new Date(t).toISOString(), extra: {}, _t: t };
    items.push(item);
    answers[id] = a;
    return item;
  };
  const author = (a: Acct) => ({ handle: a.handle, createdAt: new Date(a.createdAt).toISOString(), followers: a.followers, verified: a.verified });
  const platformOf = (t: Template) => {
    const r = rng();
    let acc = 0;
    for (const [k, v] of Object.entries(t.platforms)) if ((acc += v!) >= r) return k as Platform;
    return Object.keys(t.platforms)[0] as Platform;
  };

  // Places are dealt out so two stories rarely share one.
  const places = shuffle(rng, o.world.places.slice());
  const realPhotos = (o.realPhotos ?? ["bridge", "substation", "tower", "landslide"]).slice();
  // Real stories show real camera photos; a made-up scene would rightly look synthetic to the AI-image probe.
  const realBase = () => `cc0:${realPhotos.shift() ?? "landslide"}`;

  templates.forEach((tpl, si) => {
    const sid = `${p}-S${String(si + 1).padStart(2, "0")}`;
    const place = places[si % places.length];
    const slots = { ...slotsFor(o.world, rng, place), subject: o.generated?.subject ?? "something strange", subject_hi: o.generated?.subject_hi ?? "कुछ अजीब" };
    const sStart = start + randInt(rng, 10, Math.max(20, (o.hours ?? 6) * 60 - tpl.span - 30)) * MIN;
    const count = randInt(rng, tpl.count[0], tpl.count[1]);
    const ids: string[] = [];
    const mediaType = (m: { type: FeedItemType }) => m.type;

    // ── The story's media ──
    const tag = `${sid.toLowerCase()}`;
    const procBase = `proc:${o.seed}-${si}`;
    const plan = tpl.media;
    let mainMedia: { src: string; type: "image" | "video" | "audio" } | null = null;
    let originalMedia: { src: string; type: "image" } | null = null;
    const variants: { src: string; type: "image" | "video" | "audio"; augment: string[] }[] = [];
    let generator: string | null = null;
    let edit: string | null = null;
    let placeholder = false;
    const photo = (name: string, base: string, ops: PhotoOp[] = []) => ((media[`media/${name}.jpg`] = { kind: "photo", base, ops }), `media/${name}.jpg`);
    const addRecompressed = (src: string, recipe: MediaRecipe) => {
      if (recipe.kind !== "photo" && recipe.kind !== "card") return;
      const q = `media/${tag}-q.jpg`;
      media[q] = { ...recipe, ops: [...recipe.ops, { op: "jpeg", quality: 35 }] };
      const s = `media/${tag}-s.jpg`;
      media[s] = { ...recipe, ops: [...recipe.ops, { op: "resize", width: 480 }, { op: "jpeg", quality: 60 }] };
      variants.push({ src: q, type: "image", augment: ["recompress"] }, { src: s, type: "image", augment: ["resize", "recompress"] });
    };
    if (plan.kind === "photo") {
      mainMedia = { src: photo(tag, tpl.truth === "real" ? realBase() : procBase), type: "image" };
    } else if (plan.kind === "old_photo") {
      const base = "cc0:flood";
      const src = photo(`${tag}-old`, base);
      mainMedia = { src, type: "image" };
      addRecompressed(src, media[src]);
      archive.push({ id: `${p}-K${si}`, media: src, year: randInt(rng, 2017, 2023), outlet: `${o.world.outlets[0].name} archive`, caption: `Flooding in ${pick(rng, o.world.elsewhere)}.` });
      edit = "new caption on an old photo";
    } else if (plan.kind === "crop_overlay") {
      const orig = photo(`${tag}-orig`, "cc0:boats");
      originalMedia = { src: orig, type: "image" };
      const ops: PhotoOp[] = [{ op: "crop", x: 0.12, y: 0.08, w: 0.7, h: 0.8 }, { op: "overlay", text: plan.overlay }];
      const fake = photo(`${tag}-edit`, "cc0:boats", ops);
      mainMedia = { src: fake, type: "image" };
      addRecompressed(fake, media[fake]);
      edit = "crop and text overlay";
    } else if (plan.kind === "edited_screenshot") {
      const o1 = `media/${tag}-orig.jpg`;
      media[o1] = { kind: "card", style: "post", title: fill(o.world.org.power.en, slots), body: fill(plan.original, slots), ops: [] };
      originalMedia = { src: o1, type: "image" };
      const e1 = `media/${tag}-edit.jpg`;
      media[e1] = { kind: "card", style: "post", title: fill(o.world.org.power.en, slots), body: fill(plan.edited, slots), ops: [] };
      mainMedia = { src: e1, type: "image" };
      addRecompressed(e1, media[e1]);
      edit = "words changed in a screenshot";
    } else if (plan.kind === "notice_card") {
      const c = `media/${tag}-notice.jpg`;
      media[c] = { kind: "card", style: "notice", title: fill(plan.title, slots), body: fill(plan.body, slots), ops: [] };
      mainMedia = { src: c, type: "image" };
      addRecompressed(c, media[c]);
      edit = "made-up notice";
    } else if (plan.kind === "placeholder") {
      const ext = plan.media === "image" ? "jpg" : plan.media === "video" ? "mp4" : "wav";
      const ph = `media/${tag}-placeholder.${ext}`;
      media[ph] = { kind: "placeholder", media: plan.media, label: `PLACEHOLDER · ${tpl.fakeType!.replace(/_/g, " ").toUpperCase()}`, seed: `${o.seed}-${si}` };
      mainMedia = { src: ph, type: plan.media };
      generator = plan.generator;
      placeholder = true;
    } else if (plan.kind === "generated") {
      if (!o.generated) throw new Error(`${tpl.id} needs FeedOptions.generated`);
      const src = photo(`${tag}-gen`, `file:${o.generated.file}`);
      mainMedia = { src, type: "image" };
      addRecompressed(src, media[src]);
      generator = o.generated.generator;
    } else if (plan.kind === "blurry_photo") {
      mainMedia = { src: photo(tag, realBase(), [{ op: "blur", sigma: 6 }, { op: "jpeg", quality: 50 }]), type: "image" };
    } else if (plan.kind === "real_video") {
      const v = `media/${tag}.mp4`;
      media[v] = { kind: "video", still: { kind: "photo", base: realBase(), ops: [] }, compressed: plan.compressed };
      mainMedia = { src: v, type: "video" };
    }
    const share = "share" in plan ? plan.share : 0;

    const answer = (truth: Truth, m: { src: string; type: FeedItemType; augment?: string[] } | null, isTrueVersion = false): AnswerItem => ({
      story: sid,
      truth,
      mediaType: m ? (m.type as FeedItemType) : "text",
      fakeType: isTrueVersion ? null : tpl.fakeType,
      hardReal: tpl.hardReal,
      generator: m && !isTrueVersion ? generator : null,
      edit: m && !isTrueVersion ? edit : null,
      augment: m?.augment ?? [],
      placeholder: Boolean(m && placeholder && !isTrueVersion),
    });
    const textOf = (hi: boolean, pool: string[], poolHi: string[]) => fill(hi && poolHi.length ? pick(rng, poolHi) : pick(rng, pool), slots);

    // ── The true version, or the official notice, comes first ──
    let tFirst = sStart;
    if (tpl.trueEn) {
      const org = tpl.officialOrg ? officials[tpl.officialOrg] : outlets[0];
      const acct = org ?? outlets[0];
      const m = originalMedia;
      const it = push({ platform: "chirp", type: m ? "image" : "text", author: author(acct), text: fill(tpl.trueEn, slots), media: m ? [m] : [], forwardCount: randInt(rng, 5, 60), replyTo: null, lang: "en" }, tFirst, answer("real", m, true));
      ids.push(it.id);
      tFirst += randInt(rng, 12, 35) * MIN;
    } else if (tpl.officialEn && tpl.truth === "real") {
      const acct = officials[tpl.officialOrg!];
      const it = push({ platform: "chirp", type: "text", author: author(acct), text: fill(tpl.officialEn, slots), media: [], forwardCount: randInt(rng, 20, 200), replyTo: null, lang: "en" }, tFirst, answer("real", null, true));
      ids.push(it.id);
      tFirst += randInt(rng, 3, 15) * MIN;
    }

    // ── The spread ──
    const truthOfCopy: Truth = tpl.truth;
    const network = tpl.spread === "coordinated" ? Array.from({ length: randInt(rng, 10, 16) }, () => ({ handle: `${pick(rng, NETWORK)}_${pick(rng, FIRST)}${randInt(rng, 10, 99)}`, createdAt: start - randInt(rng, 2, 14) * DAY, followers: randInt(rng, 0, 60), verified: false })) : [];
    const times: number[] = [];
    if (tpl.spread === "coordinated") {
      // Bursts: a few accounts post the same words within a minute or two, again and again.
      let t = tFirst;
      while (times.length < count * 0.8) {
        const burst = randInt(rng, 4, 7);
        for (let k = 0; k < burst; k++) times.push(t + randInt(rng, 0, 100) * 1000);
        t += randInt(rng, 4, 14) * MIN;
      }
      while (times.length < count) times.push(tFirst + rng() * tpl.span * MIN);
    } else {
      for (let k = 0; k < count; k++) times.push(tFirst + Math.min(-Math.log(1 - rng() * 0.98) / 2.2, 1.6) * tpl.span * MIN);
    }
    times.sort((a, b) => a - b);
    const asks = tpl.askEn ?? [];
    times.forEach((t, k) => {
      if (t >= end) return;
      const hi = rng() < tpl.hiShare;
      const ask = asks.length && k > 3 && rng() < (tpl.spread === "coordinated" ? 0.18 : 0.12);
      const isNetwork = tpl.spread === "coordinated" && !ask && k < times.length * 0.85;
      const acct = isNetwork ? pick(rng, network) : tpl.hardReal === "real_from_new_accounts" ? newcomer() : pick(rng, organic);
      let text = ask ? textOf(hi, asks, tpl.askHi ?? []) : textOf(hi, tpl.en, tpl.hi);
      if (isNetwork && rng() < 0.3) text = `${pick(rng, ["BREAKING: ", "URGENT: ", "", "⚠️ "])}${text}${pick(rng, ["", " 🚨", " !!", " Share now."])}`;
      const platform = platformOf(tpl);
      let m: { src: string; type: "image" | "video" | "audio"; augment: string[] } | null = null;
      if (mainMedia && !ask && rng() < share) m = variants.length && rng() < 0.35 ? pick(rng, variants) : { ...mainMedia, augment: [] };
      const forwarded = platform === "relay" && !ask && rng() < 0.55;
      const type: FeedItemType = forwarded ? "forward" : m ? (m.type as FeedItemType) : "text";
      const it = push(
        { platform, type, author: author(acct), text, media: m ? [{ src: m.src, type: m.type }] : [], forwardCount: forwarded ? randInt(rng, 1, isNetwork ? 60 : 12) : randInt(rng, 0, 8), replyTo: null, lang: text.trim() ? (hi ? "hi" : "en") : null },
        t,
        answer(ask ? "real" : truthOfCopy, m),
      );
      // Asking about a rumour is not spreading it: those posts are real, and labelled so.
      if (ask) answers[it.id].fakeType = null;
      ids.push(it.id);
    });

    // ── An official denial, for fakes that name an official source ──
    if (tpl.officialEn && tpl.truth !== "real") {
      const acct = officials[tpl.officialOrg!];
      const t = sStart + randInt(rng, Math.round(tpl.span * 0.5), tpl.span) * MIN;
      if (t < end) {
        const it = push({ platform: "chirp", type: "text", author: author(acct), text: fill(tpl.officialEn, slots), media: [], forwardCount: randInt(rng, 10, 90), replyTo: null, lang: "en" }, t, { ...answer("real", null, true) });
        ids.push(it.id);
      }
    }

    const reportedAt = tpl.reportAfter ? new Date(sStart + randInt(rng, tpl.reportAfter[0], tpl.reportAfter[1]) * MIN).toISOString() : null;
    stories.push({
      id: sid,
      template: tpl.id,
      truth: tpl.truth,
      kind: tpl.kind,
      fakeType: tpl.fakeType,
      hardReal: tpl.hardReal,
      claim: fill(tpl.en[0], slots),
      start: new Date(sStart).toISOString(),
      reportedAt,
      itemIds: ids,
      seen: o.seen ?? true,
    });
    void mediaType;
  });

  // ── Everyday chatter: real, in no story ──
  for (let k = 0; k < (o.noise ?? 260); k++) {
    const hi = rng() < 0.25;
    const slots = slotsFor(o.world, rng, pick(rng, o.world.places));
    const text = fill(hi ? pick(rng, NOISE_HI) : pick(rng, NOISE_EN), slots);
    push({ platform: pick(rng, ["chirp", "chirp", "relay", "reel"] as Platform[]), type: "text", author: author(pick(rng, organic)), text, media: [], forwardCount: randInt(rng, 0, 3), replyTo: null, lang: hi ? "hi" : "en" }, start + rng() * (end - start), {
      story: null, truth: "real", mediaType: "text", fakeType: null, hardReal: null, generator: null, edit: null, augment: [], placeholder: false,
    });
  }

  items.sort((a, b) => a._t - b._t || a.id.localeCompare(b.id));
  return {
    items: items.map(({ _t, ...it }) => (void _t, it)),
    key: { feed: o.feed, world: o.world.id, seed: o.seed, simStart: new Date(start).toISOString(), simEnd: new Date(end).toISOString(), items: answers, stories },
    media,
    archive,
  };
}
