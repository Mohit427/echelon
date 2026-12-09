"use client";
import { forwardRef } from "react";
import { ShieldAlert } from "lucide-react";
import type { VerdictLabel } from "@/engine/contracts";
import { VERDICT } from "@/lib/verdict";

/** The card Echelon sends into a group: verdict, one-line reason, and the ask. Bilingual. */
export const CounterCard = forwardRef<HTMLDivElement, { label: VerdictLabel; reason: string; lang: "en" | "hi" }>(function CounterCard({ label, reason, lang }, ref) {
  const m = VERDICT[label];
  return (
    <div ref={ref} lang={lang} className="w-[260px] overflow-hidden rounded-2xl bg-[#0b100c] text-left ring-1" style={{ boxShadow: `0 0 0 1px ${m.color}, 0 10px 40px -12px ${m.color}` }}>
      <div className="flex items-center gap-2 px-3.5 py-2 text-[12px] font-semibold text-[#050805]" style={{ background: m.color }}>
        <ShieldAlert className="size-4" aria-hidden />
        {lang === "en" ? "Echelon checked this" : "Echelon ने इसकी जाँच की"}
      </div>
      <div className="space-y-2 px-3.5 py-3">
        <p className="font-display text-[16px] font-semibold" style={{ color: m.color }}>
          {lang === "en" ? m.en : m.hi}
        </p>
        <p className="text-[13px] leading-snug text-[#dfe8dc]">{reason}</p>
        <p className="border-t border-white/10 pt-2 text-[13px] font-medium text-white">{lang === "en" ? "Forward this before you forward that." : "वह आगे भेजने से पहले, यह आगे भेजें।"}</p>
      </div>
    </div>
  );
});
