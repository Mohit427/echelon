/**
 * From feed items to the engine: each FeedItem becomes a Post (and its author an Account),
 * gets its features (meaning vector, text fingerprint, names, image fingerprints) from tools
 * the host supplies, and is placed into a story by the clusterer. Hosts: the browser worker
 * (meaning model in the browser, canvas for images) and Node (the same model, sharp).
 */
import type { Account, Post } from "../contracts";
import { simhash64 } from "../fingerprint/simhash";
import type { Assignment } from "../narratives/cluster";
import type { ImageFeature, PostFeatures } from "../narratives/features";
import type { EchelonEngine } from "../runtime/engine";
import type { FeedItem } from "./schema";

export interface FeatureTools {
  dim: number;
  /** Meaning vector of the words, or null when the model cannot run (the post still gets fingerprints and names). */
  embed(text: string): Promise<Float32Array | null>;
  /** Place, organisation, event and topic names in the words. */
  link(text: string): string[];
  /** Fingerprints of one image, or null when its bytes cannot be read. */
  image?(src: string, mediaId: string): Promise<ImageFeature | null>;
  /** Fingerprints of a video's keyframe, or null when it cannot be decoded. */
  video?(src: string, mediaId: string): Promise<ImageFeature | null>;
}

export interface Ingested {
  item: FeedItem;
  post: Post;
  assignment: Assignment;
  /** Why something could not be read, per item, in plain words. */
  notes: string[];
}

const accountId = (item: FeedItem) => `acct:${item.platform}:${item.author.handle.toLowerCase()}`;

/** The engine's view of a feed item. Media without readable bytes is listed but has no fingerprint. */
/** Set in an item's extra by the adapter when the feed gave it no time. */
export const TIME_FROM = "_timeFrom";

export function toPost(item: FeedItem, images: ImageFeature[], knownIds: (id: string) => boolean): Post {
  const parent = item.replyTo && knownIds(item.replyTo) ? item.replyTo : null;
  return {
    id: item.id,
    platform: item.platform,
    authorId: accountId(item),
    createdAt: new Date(item.t).toISOString(),
    text: item.text.slice(0, 4000),
    lang: item.lang === "hi" ? "hi" : "en",
    media: item.media.map((m, i) => {
      const f = images.find((x) => x.mediaId === `${item.id}-m${i}`);
      return {
        id: `${item.id}-m${i}`,
        type: m.type,
        src: m.src,
        // Without the bytes, the address stands in as the identity of the file (same address, same file).
        sha256: f?.sha256 ?? hexOf(m.src),
        alt: m.src.split(/[\\/]/).pop(),
      };
    }),
    parentId: parent,
    relation: item.type === "forward" ? "forward" : parent ? "reply" : "none",
    forwardCount: item.forwardCount ?? 0,
    ...(item.extra[TIME_FROM] === "arrival order" ? { timeFromOrder: true } : {}),
  };
}

/** The author as an Account, when the feed says when the account was made (without it, account age is not checked). */
export function toAccount(item: FeedItem): Account | null {
  if (!item.author.createdAt) return null;
  return {
    id: accountId(item),
    platform: item.platform,
    handle: item.author.handle,
    displayName: item.author.handle,
    createdAt: new Date(item.author.createdAt).toISOString(),
    followers: item.author.followers ?? 0,
    postsTotal: 0,
    verified: item.author.verified ?? false,
    bio: "",
  };
}

export async function ingestItems(engine: EchelonEngine, items: FeedItem[], tools: FeatureTools): Promise<Ingested[]> {
  const out: Ingested[] = [];
  const have = new Set(engine.posts.map((p) => p.id));
  for (const item of items.slice().sort((a, b) => Date.parse(a.t) - Date.parse(b.t))) {
    const notes: string[] = [];
    const images: ImageFeature[] = [];
    for (const [i, m] of item.media.entries()) {
      const read = m.type === "image" ? tools.image : m.type === "video" ? tools.video : undefined;
      if (!read) {
        notes.push(`The ${m.type} ${m.src} is not fingerprinted yet (${m.type === "audio" ? "voice checks come with the tool service" : "no reader on this host"}).`);
        continue;
      }
      const f = await read(m.src, `${item.id}-m${i}`).catch(() => null);
      if (f) images.push(f);
      else notes.push(`Could not read the ${m.type} ${m.src}, so it has no fingerprint.`);
    }
    let embedding = item.text.trim() ? await tools.embed(item.text).catch(() => null) : null;
    if (item.text.trim() && !embedding) notes.push("The meaning model could not run, so only fingerprints and names were compared.");
    embedding ??= new Float32Array(tools.dim);
    const post = toPost(item, images, (id) => have.has(id));
    const acct = toAccount(item);
    if (acct && !engine.accounts.has(acct.id)) engine.accounts.set(acct.id, acct);
    const f: PostFeatures = { postId: post.id, embedding, simhash: simhash64(post.text), images, entities: tools.link(item.text) };
    const { assignment } = engine.ingestExternal(post, f);
    have.add(post.id);
    out.push({ item, post, assignment, notes });
  }
  return out;
}

/** A stable 64-hex id for a string (FNV-1a, four lanes). Not a content hash: used only when the bytes are unavailable. */
function hexOf(s: string): string {
  let out = "";
  for (let lane = 0; lane < 8; lane++) {
    let h = 0x811c9dc5 ^ lane;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out;
}

/** A post the engine already holds (the seed feed), seen as a feed item, so it is read and counted like any other. */
export function feedItemFromPost(post: Post, account: Account | undefined): FeedItem {
  const kind = post.media[0]?.type;
  return {
    id: post.id,
    platform: post.platform,
    type: post.relation === "forward" ? "forward" : kind === "video" ? "video" : kind === "audio" ? "audio" : kind === "image" ? "image" : "text",
    author: { handle: account?.handle ?? post.authorId, createdAt: account?.createdAt ?? null, followers: account?.followers ?? null, verified: account?.verified ?? null },
    text: post.text,
    media: post.media.map((m) => ({ src: m.src, type: m.type })),
    t: post.createdAt,
    forwardCount: post.forwardCount,
    replyTo: post.parentId,
    lang: post.text.trim() ? post.lang : null,
    extra: {},
  };
}
