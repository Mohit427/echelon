import type { Metadata } from "next";
import { Briefing } from "@/components/briefing/Briefing";

export const metadata: Metadata = {
  title: "Briefing · Echelon",
};

export default function WarRoomPage() {
  return <Briefing />;
}
