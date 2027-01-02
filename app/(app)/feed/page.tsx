import type { Metadata } from "next";
import { Feed } from "@/components/feed/Feed";

export const metadata: Metadata = { title: "Watch a feed · Echelon" };

export default function FeedPage() {
  return <Feed />;
}
