import { z } from "zod";

export const Platform = z.enum(["chirp", "relay", "reel"]);
export type Platform = z.infer<typeof Platform>;

export const Lang = z.enum(["en", "hi"]);
export type Lang = z.infer<typeof Lang>;

export const Relation = z.enum(["reply", "repost", "quote", "forward", "none"]);
export type Relation = z.infer<typeof Relation>;

/** 64-bit hashes travel as 16-char lowercase hex strings. */
export const Hash64 = z.string().regex(/^[0-9a-f]{16}$/);

export const Media = z.object({
  id: z.string(),
  type: z.enum(["image", "video", "audio"]),
  src: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Poster frame for video. */
  poster: z.string().optional(),
  alt: z.string().optional(),
  /** Speech in a video, transcribed; null when it could not be (see transcriptNote). */
  transcript: z.string().nullable().optional(),
  transcriptNote: z.string().nullable().optional(),
  /** Seconds, for video. */
  duration: z.number().positive().optional(),
});
export type Media = z.infer<typeof Media>;

export const Post = z.object({
  id: z.string(),
  platform: Platform,
  authorId: z.string(),
  /** ISO timestamp. */
  createdAt: z.string().datetime(),
  text: z.string().max(4000),
  lang: Lang,
  media: z.array(Media),
  parentId: z.string().nullable(),
  relation: Relation,
  forwardCount: z.number().int().nonnegative(),
  /** True for items a judge uploaded in their own browser. */
  fromJudge: z.boolean().optional(),
  /** True when the feed gave no time for it and createdAt only keeps the order it arrived in. */
  timeFromOrder: z.boolean().optional(),
});
export type Post = z.infer<typeof Post>;

export const Account = z.object({
  id: z.string(),
  platform: Platform,
  handle: z.string(),
  displayName: z.string(),
  createdAt: z.string().datetime(),
  followers: z.number().int().nonnegative(),
  postsTotal: z.number().int().nonnegative(),
  verified: z.boolean(),
  bio: z.string(),
});
export type Account = z.infer<typeof Account>;
