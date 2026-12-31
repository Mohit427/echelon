/**
 * The meaning model for uploads: the same multilingual-e5-small the seed feed was
 * embedded with, so an upload's vector lives in the same space as every story.
 * Loaded lazily, only when someone uploads text, and cached by the browser after: from the
 * app's own copy when it has one (offline), otherwise from Hugging Face.
 */
import type { FeatureExtractionPipeline } from "@huggingface/transformers";

export const EMBED_MODEL = "Xenova/multilingual-e5-small";
let loading: Promise<FeatureExtractionPipeline> | null = null;
let ready = false;
/** True once the model is in memory, so using it downloads nothing. */
export const embedLoaded = () => ready;

/** True when an earlier visit already downloaded the model, so loading it downloads nothing. */
export async function embedCached(): Promise<boolean> {
  if (ready) return true;
  try {
    if (!(await caches.has("transformers-cache"))) return false;
    const keys = await (await caches.open("transformers-cache")).keys();
    return keys.some((r) => r.url.includes(EMBED_MODEL) && r.url.includes(".onnx"));
  } catch {
    return false;
  }
}

export interface ModelProgress {
  /** 0..1 of the download, when the size is known. */
  progress: number;
  loadedMB: number;
  totalMB: number;
}

/** Whether this server carries the model under /models/ (a laptop set up for offline use; not the live site). */
async function bundled(): Promise<boolean> {
  try {
    const r = await fetch(`/models/${EMBED_MODEL}/config.json`, { method: "HEAD" });
    return r.ok && !/text\/html/.test(r.headers.get("content-type") ?? "");
  } catch {
    return false;
  }
}

function load(onProgress: (p: ModelProgress) => void) {
  loading ??= (async () => {
    const { pipeline, env } = await import("@huggingface/transformers");
    // A copy inside the app (scripts/bundle-model.ts) works with no internet; without one, Hugging Face serves it.
    const local = await bundled();
    env.allowLocalModels = local;
    env.localModelPath = "/models/";
    // The runtime's engine too, or it would be fetched from a CDN.
    if (local && env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = "/models/ort/";
    const files = new Map<string, { loaded: number; total: number }>();
    const p = await pipeline("feature-extraction", EMBED_MODEL, {
      dtype: "q8",
      progress_callback: (e: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status !== "progress" || !e.file) return;
        files.set(e.file, { loaded: e.loaded ?? 0, total: e.total ?? 0 });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        onProgress({ progress: total ? loaded / total : 0, loadedMB: loaded / 1e6, totalMB: total / 1e6 });
      },
    });
    ready = true;
    return p as FeatureExtractionPipeline;
  })();
  loading.catch(() => (loading = null));
  return loading;
}

/** L2-normalised 384-d embedding, with the "query: " prefix the seed used. */
export async function embed(text: string, onProgress: (p: ModelProgress) => void): Promise<Float32Array> {
  const extractor = await load(onProgress);
  const out = await extractor("query: " + text, { pooling: "mean", normalize: true });
  return Float32Array.from(out.data as Float32Array);
}
