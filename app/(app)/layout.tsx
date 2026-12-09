import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";

// The shell reads the URL (active tab, story id), so it renders on the client inside Suspense.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="h-dvh bg-void" />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
