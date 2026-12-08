import type { Metadata } from "next";
import { WarRoomShell } from "@/components/war-room/WarRoomShell";

export const metadata: Metadata = {
  title: "War Room · Echelon",
};

export default function WarRoomPage() {
  return <WarRoomShell />;
}
