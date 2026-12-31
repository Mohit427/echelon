/**
 * The edited picture of Attack the city: the port office's photo of the boats with the lie stamped across it. The worker
 * stamps the file the agents check, and the scene draws the same thing on its billboards.
 */
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function stampLie(ctx: Ctx, w: number, h: number, lie: string, font = "Arial, sans-serif") {
  const top = h * 0.62;
  const band = h * 0.3;
  ctx.save();
  ctx.fillStyle = "#d3121c";
  ctx.fillRect(0, top, w, band);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const words = lie.trim().split(/\s+/);
  let lines: string[] = [];
  let size = band * 0.42;
  for (; size > 6; size *= 0.92) {
    ctx.font = `800 ${size}px ${font}`;
    lines = [];
    for (const word of words) {
      const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && ctx.measureText(joined).width <= w * 0.92) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    if (lines.length * size * 1.1 <= band * 0.9 && lines.every((l) => ctx.measureText(l).width <= w * 0.94)) break;
  }
  lines.forEach((l, i) => ctx.fillText(l, w / 2, top + band / 2 + (i - (lines.length - 1) / 2) * size * 1.1));
  ctx.restore();
}
