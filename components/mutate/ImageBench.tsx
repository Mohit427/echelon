"use client";
import { useEffect, useRef, useState } from "react";
import { Crop, Palette, RotateCcw, Type } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ImageOps {
  crop: boolean;
  caption: boolean;
  recolour: boolean;
}
export const NO_OPS: ImageOps = { crop: false, caption: false, recolour: false };

/** Draws the story's image with the judge's edits on a canvas, and hands back the edited file. */
export function ImageBench({ src, ops, onOps, onBlob }: { src: string; ops: ImageOps; onOps: (o: ImageOps) => void; onBlob: (b: Blob | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const i = new Image();
    i.decoding = "async";
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);

  useEffect(() => {
    const c = canvas.current;
    if (!img || !c) return;
    const sx = ops.crop ? img.naturalWidth * 0.18 : 0;
    const sy = ops.crop ? img.naturalHeight * 0.12 : 0;
    const sw = img.naturalWidth - sx * 2;
    const sh = img.naturalHeight - sy * 2;
    const scale = Math.min(1, 640 / sw);
    c.width = Math.round(sw * scale);
    c.height = Math.round(sh * scale);
    const g = c.getContext("2d")!;
    g.filter = ops.recolour ? "hue-rotate(160deg) saturate(1.6)" : "none";
    g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    g.filter = "none";
    if (ops.caption) {
      const h = Math.round(c.height * 0.16);
      g.fillStyle = "#d4002a";
      g.fillRect(0, c.height - h, c.width, h);
      g.fillStyle = "#fff";
      g.font = `700 ${Math.round(h * 0.5)}px system-ui, sans-serif`;
      g.textBaseline = "middle";
      g.fillText("BREAKING · HAPPENING NOW", Math.round(h * 0.4), c.height - h / 2);
    }
    c.toBlob((b) => onBlob(b), "image/jpeg", 0.9);
  }, [img, ops, onBlob]);

  const tool = (key: keyof ImageOps, label: string, Icon: typeof Crop) => (
    <button
      type="button"
      aria-pressed={ops[key]}
      onClick={() => onOps({ ...ops, [key]: !ops[key] })}
      className={cn("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] ring-1 transition-colors", ops[key] ? "bg-acid/10 text-acid ring-acid/50" : "text-dim ring-line hover:text-text")}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </button>
  );
  return (
    <div className="flex gap-4">
      <canvas ref={canvas} role="img" aria-label="The story's image with your edits" className="h-[132px] w-auto max-w-[220px] rounded-lg object-contain ring-1 ring-line" />
      <div className="flex flex-col items-start gap-2">
        <p className="text-[12px] text-faint">Edit the image</p>
        <div className="flex flex-wrap gap-2">
          {tool("crop", "Crop", Crop)}
          {tool("caption", "Add a banner", Type)}
          {tool("recolour", "Recolour", Palette)}
        </div>
        {(ops.crop || ops.caption || ops.recolour) && (
          <button type="button" onClick={() => onOps(NO_OPS)} className="inline-flex items-center gap-1 text-[12px] text-dim hover:text-text">
            <RotateCcw className="size-3" aria-hidden />
            Original image
          </button>
        )}
      </div>
    </div>
  );
}
