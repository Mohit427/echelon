import type { Metadata } from "next";
import { CaseFile } from "@/components/case/CaseFile";

export const metadata: Metadata = { title: "Case File · Echelon" };

export default function CaseStoryPage() {
  return <CaseFile />;
}
