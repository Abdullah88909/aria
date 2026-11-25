"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

// Animate a score once it is visible. Its true width is also the static fallback.
export function ScoreFill({ percent, className }: { percent: number; className?: string }) {
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = fill.current;
    if (!node || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    node.dataset.phase = "waiting";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      node.dataset.phase = "shown";
      observer.disconnect();
    });
    observer.observe(node.parentElement ?? node);
    return () => { observer.disconnect(); delete node.dataset.phase; };
  }, []);
  return <span ref={fill} aria-hidden className={cn("score-fill", className)} style={{ width: Math.min(100, Math.max(0, percent)) + "%" }} />;
}
