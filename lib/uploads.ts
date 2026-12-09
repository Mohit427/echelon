"use client";
/** Your uploads, kept in this browser's IndexedDB. Nothing here leaves the device. */
import { createStore, del, entries, set } from "idb-keyval";
import type { Platform } from "@/engine/contracts";
import type { BatchRow } from "@/lib/batch";

export interface StoredUpload {
  id: string;
  text: string;
  platform: Platform;
  createdAt: string;
  image?: { blob: Blob; name: string; type: string; size: number };
  /** Videos are kept as their keyframes and transcript, not the file itself. */
  video?: { name: string; size: number; type: string; duration: number; frames: Blob[]; transcript: string | null; transcriptNote: string | null };
  /** The meaning vector, so a reload does not need the model again. */
  embedding: number[] | null;
}

const store = () => createStore("echelon", "uploads");

export async function listUploads(): Promise<StoredUpload[]> {
  try {
    const all = await entries<string, StoredUpload>(store());
    return all.map(([, v]) => v).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export const saveUpload = (u: StoredUpload) => set(u.id, u, store()).catch(() => {});
export const forgetUpload = (id: string) => del(id, store()).catch(() => {});

/** A batch of posts with their accounts and times, kept parsed (see lib/batch.ts). */
export interface StoredBatch {
  id: string;
  name: string;
  createdAt: string;
  rows: BatchRow[];
  /** Meaning vectors row for row, so a reload does not need the model again. */
  embeddings: (number[] | null)[];
}
// A database of its own: idb-keyval cannot add a second store to an existing database.
const batchStore = () => createStore("echelon-batches", "batches");

export async function listBatches(): Promise<StoredBatch[]> {
  try {
    const all = await entries<string, StoredBatch>(batchStore());
    return all.map(([, v]) => v).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}
export const saveBatch = (b: StoredBatch) => set(b.id, b, batchStore()).catch(() => {});
export const forgetBatch = (id: string) => del(id, batchStore()).catch(() => {});

export const LIMITS = { imageBytes: 10 * 1024 * 1024, textChars: 2000 } as const;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export { VIDEO_LIMITS, VIDEO_TYPES } from "@/lib/forensics/video";
