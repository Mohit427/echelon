/** Small drawn diagrams for the four steps. Strokes only, one weight, palette colours. */
const S = { stroke: "var(--line-strong)", strokeWidth: 1.5, fill: "none" } as const;

export function StepArt({ step }: { step: 1 | 2 | 3 | 4 }) {
  const common = { width: "100%", height: 96, viewBox: "0 0 200 96", "aria-hidden": true } as const;
  if (step === 1)
    return (
      <svg {...common}>
        {[
          ["var(--p-chirp)", 12],
          ["var(--p-relay)", 40],
          ["var(--p-reel)", 68],
        ].map(([c, y]) => (
          <g key={String(y)}>
            <rect x="8" y={Number(y)} width="16" height="16" rx="4" fill="none" stroke={String(c)} strokeWidth="1.5" />
            <rect x="34" y={Number(y) + 3} width={110 - Number(y)} height="4" rx="2" fill="var(--line-strong)" />
            <rect x="34" y={Number(y) + 10} width={70 + Number(y) / 2} height="4" rx="2" fill="var(--line)" />
          </g>
        ))}
      </svg>
    );
  if (step === 2)
    return (
      <svg {...common}>
        {[
          [14, 14, "var(--p-chirp)"],
          [30, 70, "var(--p-relay)"],
          [8, 46, "var(--p-reel)"],
          [52, 30, "var(--p-chirp)"],
          [44, 84, "var(--p-reel)"],
          [62, 58, "var(--p-relay)"],
        ].map(([x, y, c]) => (
          <g key={`${x}-${y}`}>
            <path d={`M${x},${y} C${Number(x) + 60},${y} 110,48 142,48`} {...S} strokeOpacity={0.8} />
            <circle cx={Number(x)} cy={Number(y)} r="4" fill={String(c)} />
          </g>
        ))}
        <circle cx="160" cy="48" r="18" fill="none" stroke="var(--acid)" strokeWidth="1.5" />
        <circle cx="160" cy="48" r="5" fill="var(--acid)" />
      </svg>
    );
  if (step === 3)
    return (
      <svg {...common}>
        <path d="M24,14 V82 M24,34 H58 M58,34 V66 M58,52 H96 M24,74 H120" {...S} />
        <path d="M58,52 H96" stroke="var(--signal-amber)" strokeWidth="1.5" fill="none" />
        <circle cx="24" cy="14" r="8" fill="var(--acid-glow)" />
        <circle cx="24" cy="14" r="5" fill="var(--acid)" />
        <circle cx="58" cy="34" r="4" fill="var(--p-relay)" />
        <circle cx="96" cy="52" r="4" fill="var(--signal-amber)" />
        <circle cx="58" cy="66" r="4" fill="var(--p-chirp)" />
        <circle cx="120" cy="74" r="4" fill="var(--p-reel)" />
      </svg>
    );
  return (
    <svg {...common}>
      {[16, 36, 56, 76].map((y) => (
        <path key={y} d={`M64,48 C100,48 104,${y} 140,${y}`} {...S} />
      ))}
      <circle cx="48" cy="48" r="16" fill="none" stroke="var(--acid)" strokeWidth="1.5" />
      <path d="M41,48 l5,5 l9,-10" fill="none" stroke="var(--acid)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {[16, 36, 56, 76].map((y) => (
        <circle key={y} cx="148" cy={y} r="5" fill="none" stroke="var(--acid)" strokeWidth="1.5" />
      ))}
    </svg>
  );
}
