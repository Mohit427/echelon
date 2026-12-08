"use client";
/** Your uploads, kept in this browser's IndexedDB. Nothing here leaves the device. */
import { createStore, del, entries, set } from "idb-keyval";
import type { Platform } from "@/engine/contracts";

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

export const LIMITS = { imageBytes: 10 * 1024 * 1024, textChars: 2000 } as const;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export { VIDEO_LIMITS, VIDEO_TYPES } from "@/lib/forensics/video";
