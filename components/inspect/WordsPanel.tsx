"use client";
import { useState } from "react";
import type { OcrReading } from "@/lib/inspect/ocr";

/** The words read in an image, for the person to correct, or a place to type them when they could not be read. */
export function WordsPanel({ ocr, busy, onCheck }: { ocr: OcrReading; busy: boolean; onCheck: (words: string) => void }) {
  const [words, setWords] = useState(ocr.text);
  const read = ocr.status === "ok";
  const changed = words.trim() !== ocr.text.trim();
  return (
    <form
      className="mt-6 rounded-2xl bg-ink-900 p-5 ring-1 ring-line"
      onSubmit={(e) => {
        e.preventDefault();
        if (words.trim()) onCheck(words.trim().slice(0, 2000));
      }}
    >
      <label htmlFor="image-words" className="text-[14px] font-medium text-text">
        {read ? "The words in the image" : "What does the image say?"}
      </label>
      <p className="mt-1 text-[13px] leading-relaxed text-dim">
        {!read
          ? ocr.status === "failed"
            ? "Echelon could not read this image. Type or paste its message here."
            : "Echelon found no words in this image. If it has a message, type or paste it here."
          : ocr.edited
            ? "Checked as you wrote them."
            : `Read automatically${ocr.confidence < 75 ? ", and some of it was hard to make out" : ""}. Fix anything it got wrong, then check again.`}
      </p>
      <textarea
        id="image-words"
        value={words}
        onChange={(e) => setWords(e.target.value.slice(0, 2000))}
        rows={Math.min(8, Math.max(3, words.split("\n").length + 1))}
        className="mt-3 w-full resize-y rounded-xl bg-void px-3 py-2.5 text-[15px] leading-relaxed text-text ring-1 ring-line focus:outline-none focus:ring-acid/60"
      />
      <button type="submit" disabled={busy || !words.trim() || !changed} className="mt-2 inline-flex h-10 items-center rounded-xl bg-acid px-4 text-[14px] font-semibold text-void hover:brightness-110 disabled:opacity-40">
        Check these words
      </button>
    </form>
  );
}
