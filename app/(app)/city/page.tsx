import type { Metadata } from "next";
import { City } from "@/components/city/City";

export const metadata: Metadata = { title: "Live city · Echelon" };

export default function CityPage() {
  return <City />;
}
