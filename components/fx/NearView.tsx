"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Mounts its children only while the box is within about a screen of the
 * viewport, and unmounts them again when it leaves, so heavy WebGL backdrops
 * never run (or hold GPU memory) while they are out of sight.
 */
export function NearView({ className, children, margin = "80% 0px" }: { className?: string; children: React.ReactNode; margin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return (
    <div ref={ref} className={className} data-heavy-fx aria-hidden>
      {near ? children : null}
    </div>
  );
}
