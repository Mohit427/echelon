import type { Metadata } from "next";
import { Feed } from "@/components/feed/Feed";

export const metadata: Metadata = { title: "Feed · Echelon" };

export default function FeedPage() {
  return <Feed />;
}
