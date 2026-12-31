/**
 * The canonical feed item: what the agent reads, whatever shape a feed arrives in.
 * The adapter (adapter.ts) maps any feed's own fields onto this; fields it does not
 * map are kept in `extra`, never dropped.
 */
import { z } from "zod";
import { Platform } from "../contracts/post";

export const FeedItemType = z.enum(["text", "image", "video", "audio", "forward"]);
export type FeedItemType = z.infer<typeof FeedItemType>;

export const FeedItem = z.object({
  /** The feed's own id for the item, or one the adapter made from its position when the feed has none. */
  id: z.string().min(1),
  /** Which of the sandbox apps it came from: Chirp (social), Relay (messaging) or Reel (video). */
  platform: Platform,
  type: FeedItemType,
  author: z.object({
    handle: z.string().min(1),
    /** ISO time the account was made, when the feed says. */
    createdAt: z.string().datetime({ offset: true }).nullable(),
    followers: z.number().int().nonnegative().nullable(),
    verified: z.boolean().nullable(),
  }),
  text: z.string(),
  /** Media as the feed gives it: URLs, or paths inside a media folder. */
  media: z.array(z.object({ src: z.string(), type: z.enum(["image", "video", "audio"]) })),
  /** ISO time it was posted. */
  t: z.string().datetime({ offset: true }),
  forwardCount: z.number().int().nonnegative().nullable(),
  /** The id of the item this one replies to, quotes or forwards, when the feed says. */
  replyTo: z.string().nullable(),
  /** As the feed gives it, or read from the script when it does not; null when there are no words. */
  lang: z.string().nullable(),
  /** Every field of the source item that was not mapped, under its original path. */
  extra: z.record(z.string(), z.unknown()),
});
export type FeedItem = z.infer<typeof FeedItem>;

/** The canonical fields a feed's own fields can be mapped onto. */
export const FEED_FIELDS = [
  "id",
  "platform",
  "type",
  "author",
  "authorCreated",
  "followers",
  "verified",
  "text",
  "media",
  "t",
  "forwardCount",
  "replyTo",
  "lang",
] as const;
export type FeedField = (typeof FEED_FIELDS)[number];

/** Which source path feeds each canonical field. Saved as feed-mappings/<name>.json. */
export interface FeedMapping {
  name: string;
  fields: Partial<Record<FeedField, string>>;
  /** Defaults for fields the feed does not carry, e.g. every item is from Relay. */
  defaults?: { platform?: Platform };
  /**
   * How the time field reads, when it is not a full date and time: a clock time of day ("14:30"),
   * or an offset from the start of the feed (seconds, or minutes). Dates written day first or
   * month first ("25/12/2026 14:30") say which here. With no time field at all, items keep the order
   * they arrive in. `base` is the start date for clock times, offsets and arrival order (ISO; default:
   * the start of today, UTC).
   */
  time?: { kind: "absolute" | "clock" | "offset"; dateOrder?: "dmy" | "mdy"; unit?: "s" | "min"; base?: string };
}
