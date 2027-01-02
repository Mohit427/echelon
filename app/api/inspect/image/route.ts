/**
 * Inspects one uploaded image: AI-generated or not, and face-swap deepfake, by Sightengine.
 * A second AI-image detector, Community Forensics, also scores it on this server.
 * The image goes to Sightengine for this check only (the page says so before upload).
 */
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";
import { checkImage, hasSightengine, whyNot } from "@/lib/server/sightengine";
import { localAiImage } from "@/lib/server/localImage";
import type { ImageInspection } from "@/lib/inspect/types";

export const maxDuration = 60;
const MAX = 4.4 * 1024 * 1024;
const cache = new Cache<ImageInspection>(200);
const off = (note: string): ImageInspection => ({ kind: "image", aiGenerated: { status: "not_checked", score: null, note }, deepfake: { status: "not_checked", score: null, note }, generators: [], provider: null });

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const form = await req.formData().catch(() => null);
  const file = form?.get("media");
  if (!(file instanceof Blob)) return json(req, { error: "Send the image as form field 'media'." }, { status: 400 });
  if (file.size > MAX) return json(req, { error: "The image must be under 4.4 MB (the page shrinks larger ones first)." }, { status: 413 });
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return json(req, { error: "That is not a JPEG, PNG or WebP image." }, { status: 415 });
  const key = sha256(new Uint8Array(await file.arrayBuffer()));
  const hit = cache.get(key);
  if (hit) return json(req, hit);
  // The second detector runs on this machine, so it answers even when Sightengine has no key or no quota left.
  const own = await localAiImage(file);
  if (!hasSightengine()) return json(req, { ...off("The image check is not available on this server."), own });
  try {
    const r = await checkImage(file, "upload." + file.type.split("/")[1]);
    const out: ImageInspection = {
      kind: "image",
      aiGenerated: { status: r.aiGenerated === null ? "not_checked" : "ok", score: r.aiGenerated, note: null },
      own,
      deepfake: { status: r.deepfake === null ? "not_checked" : "ok", score: r.deepfake, note: null },
      generators: r.generators.filter((g) => g.score >= 0.05).slice(0, 4),
      provider: "sightengine",
    };
    cache.set(key, out);
    return json(req, out);
  } catch (e) {
    return json(req, { ...off(`The image detector could not check it: ${whyNot(e)}.`), own });
  }
}
