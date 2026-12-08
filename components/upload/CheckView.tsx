"use client";
import { useEffect, useId, useMemo, useState } from "react";
import { ImagePlus, Loader, X } from "lucide-react";
import type { Platform } from "@/engine/contracts";
import { PlatformMark, PLATFORM_TEXT } from "@/components/platform/PlatformMark";
import { PLATFORM_NAME } from "@/lib/format";
import { IMAGE_TYPES, LIMITS, VIDEO_LIMITS, VIDEO_TYPES } from "@/lib/uploads";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";

const MB = 1024 * 1024;

/** Checks a file before it goes anywhere; returns the problem in plain words, or null. */
export function fileProblem(f: File): string | null {
  if (f.type.startsWith("video/")) {
    if (!VIDEO_TYPES.includes(f.type)) return "That video is not MP4, WebM or MOV.";
    if (f.size > VIDEO_LIMITS.bytes) return `That video is ${(f.size / MB).toFixed(0)} MB; the limit is 50 MB.`;
    return null;
  }
  if (!IMAGE_TYPES.includes(f.type)) return "That file is not a JPEG, PNG or WebP image, or an MP4, WebM or MOV video.";
  if (f.size > LIMITS.imageBytes) return `That image is ${(f.size / MB).toFixed(1)} MB; the limit is 10 MB.`;
  return null;
}

const SAMPLES: { label: string; text: string; image?: string; platform: Platform }[] = [
  { label: "A forward about the bridge", text: "Kastrel Bay Bridge has collapsed this morning! Avoid the bay road and forward to everyone.", platform: "relay" },
  { label: "A photo from the archive", text: "", image: "/media/seed/bridge.jpg", platform: "chirp" },
  { label: "A twist on a real story", text: "A leopard was seen near the new Ashvali library this evening, keep children indoors.", platform: "chirp" },
];

export function CheckView() {
  const draft = useWarRoom((s) => s.draft);
  const setDraft = useWarRoom((s) => s.setDraft);
  const busy = useWarRoom((s) => s.uploadBusy);
  const lines = useWarRoom((s) => s.uploadLines);
  const modelProgress = useWarRoom((s) => s.modelProgress);
  const error = useWarRoom((s) => s.uploadError);
  const submit = useWarRoom((s) => s.submitUpload);
  const stop = useWarRoom((s) => s.stopChecking);
  const [fileError, setFileError] = useState<string | null>(null);
  const preview = useMemo(() => (draft.file ? URL.createObjectURL(draft.file) : null), [draft.file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const ids = { file: useId(), text: useId(), count: useId() };
  const ready = !busy && (draft.file || draft.text.trim().length > 0);

  const pick = (f: File | undefined) => {
    if (!f) return;
    const p = fileProblem(f);
    setFileError(p);
    if (!p) setDraft({ file: f });
  };

  const loadSample = async (s: (typeof SAMPLES)[number]) => {
    setFileError(null);
    let file: File | null = null;
    if (s.image) {
      const blob = await (await fetch(s.image)).blob();
      file = new File([blob], s.image.split("/").pop()!, { type: blob.type || "image/jpeg" });
    }
    setDraft({ text: s.text, platform: s.platform, file });
  };

  return (
    <section aria-labelledby="check-h" className="h-full overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-[720px] px-6 pb-16 pt-8 lg:px-10">
        <div className="flex items-start justify-between gap-4">
          <h1 id="check-h" className="font-display text-[clamp(1.5rem,2.4vw,2rem)] font-medium text-text">
            Check your own evidence
          </h1>
          <button type="button" onClick={stop} className="mt-1 inline-flex items-center gap-1 text-[13px] text-dim hover:text-text">
            <X className="size-4" aria-hidden />
            Back to the story
          </button>
        </div>
        <p className="mt-3 max-w-[64ch] text-[15px] leading-relaxed text-dim">
          Add an image or a video, some text, or both. Echelon runs it through the same engine as the morning feed: it joins the story it belongs to or starts a new one, and the
          agents check it. Images and text are checked in this browser and stay here; your first text check downloads a 135 MB meaning model, once. A video is read here too, one keyframe a second, but its sound track goes to our server to be transcribed.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-faint">Try:</span>
          {SAMPLES.map((s) => (
            <button key={s.label} type="button" disabled={busy} onClick={() => void loadSample(s)} className="rounded-full px-3 py-1 text-dim ring-1 ring-line hover:text-text disabled:opacity-50">
              {s.label}
            </button>
          ))}
        </div>

        <form
          className="mt-6 space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void submit();
          }}
        >
          <div>
            <p className="mb-2 text-[14px] font-medium text-text">Image or video</p>
            {draft.file && preview ? (
              <div className="flex items-center gap-4 rounded-lg bg-ink-800 p-3 ring-1 ring-line">
                {draft.file.type.startsWith("video/") ? (
                  <video src={preview} muted preload="metadata" className="size-20 rounded bg-void object-cover" aria-label="Your video" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="Your image" className="size-20 rounded object-cover" />
                )}
                <div className="min-w-0 flex-1 text-[13px]">
                  <p className="truncate text-text">{draft.file.name}</p>
                  <p className="text-dim tabular">{(draft.file.size / MB).toFixed(2)} MB</p>
                </div>
                <button type="button" disabled={busy} onClick={() => setDraft({ file: null })} className="rounded-md p-1.5 text-dim hover:text-text" aria-label="Remove the file">
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <label
                htmlFor={ids.file}
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong px-6 py-8 text-center hover:border-acid/60 has-[input:focus-visible]:border-acid"
              >
                <ImagePlus className="size-6 text-dim" aria-hidden />
                <span className="text-[14px] text-text">Drop an image or video anywhere, or choose one</span>
                <span className="text-[12px] text-faint">Images: JPEG, PNG or WebP, up to 10 MB. Videos: MP4, WebM or MOV, up to 60 seconds and 50 MB.</span>
                <input id={ids.file} type="file" accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(",")} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
              </label>
            )}
            {fileError && <p className="mt-2 text-[13px] text-blood-text">{fileError}</p>}
          </div>

          <div>
            <label htmlFor={ids.text} className="mb-2 block text-[14px] font-medium text-text">
              Text or caption
            </label>
            <textarea
              id={ids.text}
              value={draft.text}
              maxLength={LIMITS.textChars}
              disabled={busy}
              onChange={(e) => setDraft({ text: e.target.value })}
              aria-describedby={ids.count}
              rows={4}
              placeholder="Paste a forward, a post or a caption, in English or Hindi"
              className="w-full resize-y rounded-lg bg-ink-800 px-3.5 py-3 text-[15px] leading-relaxed text-text ring-1 ring-line placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-acid"
            />
            <p id={ids.count} className="mt-1 text-right text-[12px] text-faint tabular">
              {draft.text.length.toLocaleString("en-IN")} / 2,000
            </p>
          </div>

          <fieldset>
            <legend className="mb-2 text-[14px] font-medium text-text">Where did you see it?</legend>
            <div className="flex flex-wrap gap-2">
              {(["chirp", "relay", "reel"] as const).map((p) => (
                <label
                  key={p}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-[14px] ring-1 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-acid",
                    draft.platform === p ? "bg-ink-800 text-text ring-acid/50" : "text-dim ring-line hover:text-text",
                  )}
                >
                  <input type="radio" name="platform" value={p} checked={draft.platform === p} onChange={() => setDraft({ platform: p })} className="sr-only" />
                  <PlatformMark platform={p} size={15} className={PLATFORM_TEXT[p]} />
                  {PLATFORM_NAME[p]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex items-center gap-4">
            <button
              type="submit"
              disabled={!ready}
              className="inline-flex items-center gap-2 rounded-lg bg-acid px-5 py-2.5 text-[15px] font-medium text-void hover:bg-acid/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy && <Loader className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
              {busy ? "Checking" : "Check it"}
            </button>
          </div>
        </form>

        {(busy || lines.length > 0 || error) && (
          <div className="mt-8 border-t border-line pt-5" aria-live="polite">
            {modelProgress !== null && modelProgress < 1 && busy && (
              <div className="mb-3 h-[3px] max-w-sm overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-label="Meaning model download" aria-valuenow={Math.round(modelProgress * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-acid transition-[width] duration-200" style={{ width: `${modelProgress * 100}%` }} />
              </div>
            )}
            <ul className="space-y-1 font-mono text-[12px] text-dim">
              {lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
            {error && <p className="mt-3 text-[14px] text-blood-text">Echelon could not check that: {error}. Try again, or try a different file.</p>}
          </div>
        )}
      </div>
    </section>
  );
}
