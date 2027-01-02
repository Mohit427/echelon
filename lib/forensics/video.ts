/**
 * Video uploads, read in the browser: one keyframe a second (as JPEG blobs the
 * worker fingerprints like any image) and the soundtrack as 16 kHz mono WAV for
 * transcription. Nothing here leaves the browser except that audio, and only
 * through our own /api/transcribe route.
 */

export const VIDEO_LIMITS = { bytes: 50 * 1024 * 1024, seconds: 60 };
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

export interface VideoRead {
  duration: number;
  width: number;
  height: number;
  frames: Blob[];
  /** 16 kHz mono WAV, or null when the video has no sound track the browser can decode. */
  audio: Blob | null;
}

function once(el: HTMLMediaElement, ok: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      el.removeEventListener(ok, done);
      el.removeEventListener("error", fail);
      resolve();
    };
    const fail = () => {
      el.removeEventListener(ok, done);
      el.removeEventListener("error", fail);
      reject(new Error("This browser could not read the video."));
    };
    el.addEventListener(ok, done);
    el.addEventListener("error", fail);
  });
}

/** Duration in seconds, read before any heavy work so the limit can be enforced early. */
export async function videoDuration(file: Blob): Promise<number> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.src = url;
    await once(v, "loadedmetadata");
    return v.duration;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * One frame: the opening one, before any zoom or pan has moved the picture, or a second in when the opening is
 * blank (a fade-in). Null when the browser cannot read the video.
 */
export async function keyframe(file: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const take = (async () => {
      v.preload = "auto";
      v.muted = true;
      v.playsInline = true;
      v.src = url;
      await once(v, "loadeddata");
      const scale = Math.min(1, 1024 / Math.max(v.videoWidth, v.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
      const g = canvas.getContext("2d", { willReadFrequently: true })!;
      for (const at of [0.1, 1]) {
        v.currentTime = Math.min(at, v.duration / 2);
        await once(v, "seeked");
        g.drawImage(v, 0, 0, canvas.width, canvas.height);
        if (!blank(g.getImageData(0, 0, canvas.width, canvas.height).data)) break;
      }
      return new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.92));
    })();
    return await Promise.race([take, new Promise<null>((r) => (timer = setTimeout(() => r(null), 10_000)))]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    v.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export async function readVideo(file: Blob, onFrame?: (done: number, total: number) => void): Promise<VideoRead> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    await once(v, "loadeddata");
    const duration = v.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("this video reports no length");
    const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
    const g = canvas.getContext("2d")!;
    const total = Math.min(VIDEO_LIMITS.seconds, Math.max(1, Math.floor(duration)));
    const frames: Blob[] = [];
    for (let i = 0; i < total; i++) {
      // A hair past each whole second avoids black frames at exact boundaries.
      v.currentTime = Math.min(duration - 0.05, i + 0.1);
      await once(v, "seeked");
      g.drawImage(v, 0, 0, canvas.width, canvas.height);
      frames.push(await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("frame capture failed"))), "image/jpeg", 0.92)));
      onFrame?.(i + 1, total);
    }
    return { duration, width: v.videoWidth, height: v.videoHeight, frames, audio: await audioWav(file, duration).catch(() => null) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Decode the sound track straight to 16 kHz mono, then wrap it as 16-bit PCM WAV. */
async function audioWav(file: Blob, duration: number): Promise<Blob | null> {
  const RATE = 16_000;
  const ctx = new OfflineAudioContext(1, Math.ceil(Math.min(duration, VIDEO_LIMITS.seconds) * RATE), RATE);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const n = Math.min(buf.length, VIDEO_LIMITS.seconds * RATE);
  const mono = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += ch[i] / buf.numberOfChannels;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mono[i]));
  if (peak < 0.005) return null; // silent
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o: number, s: string) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  out.setUint32(4, 36 + n * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  str(36, "data");
  out.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mono[i])) * 0x7fff, true);
  return new Blob([out.buffer], { type: "audio/wav" });
}

/** Nearly one brightness all over. */
function blank(rgba: Uint8ClampedArray): boolean {
  let lo = 255;
  let hi = 0;
  for (let i = 1; i < rgba.length; i += 4 * 97) {
    lo = Math.min(lo, rgba[i]);
    hi = Math.max(hi, rgba[i]);
  }
  return hi - lo < 24;
}
