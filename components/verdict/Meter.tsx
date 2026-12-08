"use client";
import { pct } from "@/lib/verdict";

/**
 * The judge's meter: the chance the story misleads, on a half dial. The band in
 * the middle is where the judge abstains rather than guess.
 */
export function Meter({ value, band, color, size = 220 }: { value: number | null; band: [number, number]; color: string; size?: number }) {
  const r = size / 2 - 14;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const at = (t: number) => {
    const a = Math.PI * (1 - t);
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const;
  };
  const arc = (t0: number, t1: number) => {
    const [x0, y0] = at(t0);
    const [x1, y1] = at(t1);
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
  };
  const v = value ?? 0;
  return (
    <div className="relative" style={{ width: size, height: size / 2 + 26 }}>
      <svg width={size} height={size / 2 + 12} viewBox={`0 0 ${size} ${size / 2 + 12}`} aria-hidden>
        <path d={arc(0, 1)} fill="none" stroke="var(--line)" strokeWidth={10} strokeLinecap="round" />
        <path d={arc(band[0], band[1])} fill="none" stroke="var(--line-strong)" strokeWidth={10} />
        {value !== null && v > 0.002 && (
          <path
            d={arc(0, v)}
            fill="none"
            stroke={color}
            strokeWidth={10}
            strokeLinecap="round"
            className="transition-[d] duration-300 ease-out motion-reduce:transition-none"
          />
        )}
        {[band[0], band[1]].map((t) => {
          const [x0, y0] = at(t);
          const k = (r - 14) / r;
          return <line key={t} x1={x0} y1={y0} x2={cx + (x0 - cx) * k} y2={cy + (y0 - cy) * k} stroke="var(--text-faint)" strokeWidth={1} />;
        })}
      </svg>
      <div
        className="absolute inset-x-0 bottom-0 text-center"
        role="meter"
        aria-label="Chance the story misleads"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value === null ? undefined : Math.round(v * 100)}
      >
        <p className="font-display text-[34px] font-medium leading-none text-text tabular">{value === null ? "–" : pct(v)}</p>
        <p className="mt-1 text-[12px] text-dim">chance it misleads</p>
      </div>
    </div>
  );
}
