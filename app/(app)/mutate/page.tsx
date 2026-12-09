import type { Metadata } from "next";
import { Suspense } from "react";
import { Mutate } from "@/components/mutate/Mutate";

export const metadata: Metadata = { title: "Try to fool it · Echelon" };

export default function MutatePage() {
  return (
    <Suspense>
      <Mutate />
    </Suspense>
  );
}
