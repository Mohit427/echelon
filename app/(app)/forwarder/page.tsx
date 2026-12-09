import type { Metadata } from "next";
import { Forwarder } from "@/components/forwarder/Forwarder";

export const metadata: Metadata = { title: "Play the Forwarder · Echelon" };

export default function ForwarderPage() {
  return <Forwarder />;
}
