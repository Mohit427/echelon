import type { Metadata } from "next";
import { Sparks } from "@/components/fx/Sparks";
import { WarRoomShell } from "@/components/war-room/WarRoomShell";

export const metadata: Metadata = {
  title: "War Room · Echelon",
};

export default function WarRoomPage() {
  return (
    <Sparks>
      <WarRoomShell />
    </Sparks>
  );
}
