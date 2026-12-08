"use client";
import { useState } from "react";

/** Two images in one frame with a draggable divider. The range input carries keyboard and screen-reader use. */
export function CompareSlider({
  before,
  after,
  beforeLabel,
  afterLabel,
}: {
  before: { src: string; alt: string };
  after: { src: string; alt: string };
  beforeLabel: string;
  afterLabel: string;
}) {
  const [x, setX] = useState(50);
  return (
    <figure>
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-ink-900 ring-1 ring-line has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-acid">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={after.src} alt={after.alt} className="absolute inset-0 size-full object-contain" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={before.src}
          alt={before.alt}
          className="absolute inset-0 size-full bg-ink-900 object-contain"
          style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}
        />
        <div className="pointer-events-none absolute inset-y-0 w-px bg-acid" style={{ left: `${x}%` }} aria-hidden>
          <span className="absolute top-1/2 left-1/2 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-void ring-1 ring-acid">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="M5 3 1 7l4 4M9 3l4 4-4 4" fill="none" stroke="var(--acid)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
        <span className="absolute top-2 left-2 rounded bg-void/85 px-2 py-0.5 text-[12px] text-text">{beforeLabel}</span>
        <span className="absolute top-2 right-2 rounded bg-void/85 px-2 py-0.5 text-[12px] text-text">{afterLabel}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={x}
          onChange={(e) => setX(Number(e.target.value))}
          aria-label={`Divider between ${beforeLabel} and ${afterLabel}`}
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
        />
      </div>
    </figure>
  );
}
