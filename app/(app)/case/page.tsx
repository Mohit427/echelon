import type { Metadata } from "next";
import { CaseIndex } from "@/components/case/CaseIndex";

export const metadata: Metadata = { title: "Case File · Echelon" };

export default function CasePage() {
  return <CaseIndex />;
}
