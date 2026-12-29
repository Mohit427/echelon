"use client";
import { useRef, useState } from "react";
import { FileImage, Loader2, Paperclip, X } from "lucide-react";
import type { Platform } from "@/engine/contracts";
import { fileProblem } from "@/components/upload/CheckView";
import { PLATFORM_NAME } from "@/lib/format";
import { useCaseDrop, type BatchOutcome } from "@/lib/caseDrop";
import { useWarRoom } from "@/lib/warRoom";
import { cn } from "@/lib/utils";
import type { UploadResult } from "@/workers/protocol";

const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.csv,text/csv,.json,application/json";
const SAMPLE_FILES = [
  { file: "coordinated-campaign.csv", label: "a coordinated campaign" },
  { file: "genuine-news.csv", label: "genuine local news" },
];
/** A spreadsheet or JSON list of posts is a batch, not a forward. */
const isBatch = (f: File) => /\.(csv|json)$/i.test(f.name) || f.type === "text/csv" || f.type === "application/json";

/**
 * Where a judge drops a forward, an image or a video. Everything goes through
 * the engine's own upload path; the scanning line is the engine's progress.
 */
export function DropZone({ big, onResult, onBatch, onInspect, className }: {
  big?: boolean;
  onResult: (r: UploadResult) => void;
  onBatch?: (b: BatchOutcome) => void;
  /** When given, a single item is inspected (AI image, deepfake, voice clone, claims) instead of only placed in a story. */
  onInspect?: (input: { text: string; file: File | null; platform: Platform }) => void;
  className?: string;
}) {
  const drop = useCaseDrop((s) => s.drop);
  const dropBatch = useCaseDrop((s) => s.dropBatch);
  const busy = useWarRoom((s) => s.uploadBusy);
  const lines = useWarRoom((s) => s.uploadLines);
  const modelProgress = useWarRoom((s) => s.modelProgress);
  const engineError = useWarRoom((s) => s.uploadError);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [platform, setPlatform] = useState<Platform>("relay");
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const take = (f: File | undefined | null) => {
    if (!f) return;
    if (isBatch(f)) {
      setProblem(null);
      if (busy) return;
      void dropBatch(f).then((b) => b && onBatch?.(b));
      return;
    }
    const p = fileProblem(f);
    setProblem(p);
    if (!p) setFile(f);
  };
  const submit = async () => {
    if (busy || (!text.trim() && !file)) return;
    if (onInspect) {
      onInspect({ text: text.trim(), file, platform });
      setText("");
      setFile(null);
      return;
    }
    const r = await drop({ text: text.trim(), file, platform });
    if (r) {
      setText("");
      setFile(null);
      onResult(r);
    }
  };
  const status = lines[lines.length - 1];
  const runSample = async (name: string) => {
    setProblem(null);
    const res = await fetch(`/samples/${name}`).catch(() => null);
    if (!res?.ok) return setProblem("The sample could not be loaded. Try again.");
    take(new File([await res.blob()], name, { type: "text/csv" }));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) take(f);
        else {
          const t = e.dataTransfer.getData("text/plain");
          if (t) setText(t.slice(0, 2000));
        }
      }}
      aria-busy={busy}
      className={cn(
        "relative rounded-2xl bg-ink-900 ring-1 transition-[box-shadow,background-color]",
        over ? "bg-ink-800 ring-2 ring-acid" : "ring-line-strong",
        big ? "p-6" : "p-3",
        className,
      )}
    >
      {big && (
        <>
          <p className="font-display text-[clamp(1.3rem,2vw,1.7rem)] font-semibold text-text">Drop a forward, image or video.</p>
          <p className="mt-1 text-[15px] text-dim">{onInspect ? "Echelon checks it for AI generation, face swaps, cloned voices and false claims, and shows you the evidence." : "Echelon will find its story."}</p>
        </>
      )}
      <div className={cn("flex gap-2", big ? "mt-5 flex-col" : "flex-col md:flex-row md:items-center")}>
        <label htmlFor={big ? "drop-big" : "drop-small"} className="sr-only">
          Text of the forward
        </label>
        <textarea
          id={big ? "drop-big" : "drop-small"}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 2000))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
          }}
          rows={big ? 3 : 1}
          disabled={busy}
          placeholder={big ? "Paste the message you received, or drop a file anywhere in this box" : "Drop a new version here, or paste its text"}
          className={cn("w-full min-w-0 resize-none rounded-xl bg-void px-3 py-2.5 text-[15px] text-text ring-1 ring-line placeholder:text-faint focus:outline-none focus:ring-acid/60", !big && "h-11 shrink-0 md:w-auto md:flex-1 md:shrink")}
        />
        <div className="flex flex-wrap items-center gap-2">
          {file ? (
            <span className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg bg-ink-800 px-2.5 py-2 text-[13px] text-text">
              <FileImage className="size-4 shrink-0 text-acid" aria-hidden />
              <span className="truncate">{file.name}</span>
              <button type="button" onClick={() => setFile(null)} aria-label="Remove the file" className="text-dim hover:text-text">
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => input.current?.click()} disabled={busy} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-[13px] text-dim ring-1 ring-line hover:text-text">
              <Paperclip className="size-4" aria-hidden />
              Image or video
            </button>
          )}
          <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => take(e.target.files?.[0])} />
          <label className="sr-only" htmlFor={big ? "plat-big" : "plat-small"}>
            Where you saw it
          </label>
          <select id={big ? "plat-big" : "plat-small"} value={platform} onChange={(e) => setPlatform(e.target.value as Platform)} disabled={busy} className="h-11 rounded-xl bg-void px-2 text-[13px] text-dim ring-1 ring-line">
            {(["relay", "chirp", "reel"] as Platform[]).map((p) => (
              <option key={p} value={p}>
                Seen on {PLATFORM_NAME[p]}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || (!text.trim() && !file)}
            className={cn("inline-flex h-11 items-center gap-2 rounded-xl bg-acid px-4 text-[14px] font-semibold text-void transition hover:brightness-110 disabled:opacity-40 max-md:ml-auto", big && "ml-auto")}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {busy ? "Checking" : onInspect ? "Check it" : "Find its story"}
          </button>
        </div>
      </div>
      <p role="status" aria-live="polite" className={cn("font-mono text-[12px] empty:hidden", big ? "mt-3 min-h-[1.4em]" : "mt-2", problem || (engineError && !busy) ? "text-blood" : "text-dim")}>
        {problem ??
          (busy
            ? `${status ?? "Fingerprinting"}${modelProgress !== null && modelProgress < 1 ? ` (${Math.round(modelProgress * 100)}%)` : ""}…`
            : engineError
              ? `Could not check that: ${engineError}`
              : "")}
      </p>
      {big && (
        <p className="mt-1 text-[13px] leading-relaxed text-faint">
          Have many posts with their accounts and times? Drop a CSV or JSON file to check how they spread, coordination included. Or check a sample now:{" "}
          {SAMPLE_FILES.map((s, i) => (
            <span key={s.file}>
              {i > 0 && " or "}
              <button type="button" disabled={busy} onClick={() => void runSample(s.file)} className="text-text underline decoration-line-strong underline-offset-2 hover:text-acid disabled:opacity-50">
                {s.label}
              </button>{" "}
              (
              <a href={`/samples/${s.file}`} download className="underline decoration-line-strong underline-offset-2 hover:text-text">
                file
              </a>
              )
            </span>
          ))}
          . Columns: text, account, time, platform, and optionally account_created, followers, verified, type.
        </p>
      )}
    </form>
  );
}
