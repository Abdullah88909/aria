"use client";
// A company's icon (through our /api/logo proxy), lazy-loaded. If there's no icon, a letter avatar instead.
import { useState } from "react";
import { cn } from "@/lib/utils";

const TINTS = [
  "from-indigo-500/25 to-violet-500/25 text-indigo-200",
  "from-emerald-500/25 to-indigo-500/20 text-emerald-200",
  "from-amber-500/25 to-red-500/20 text-amber-200",
  "from-violet-500/25 to-red-500/20 text-violet-200",
];

export function CompanyLogo({ domain, name, size = 28, className }: { domain: string; name?: string | null; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const label = (name || domain).replace(/^www\./, "");
  const letter = label.charAt(0).toUpperCase() || "?";
  const tint = TINTS[[...domain].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];
  const box = { width: size, height: size };
  if (failed) {
    return (
      <span aria-hidden style={box} className={cn("grid shrink-0 place-items-center rounded-lg bg-gradient-to-br font-semibold ring-1 ring-inset ring-zinc-700/50", tint, className)}>
        <span style={{ fontSize: Math.round(size * 0.45) }}>{letter}</span>
      </span>
    );
  }
  return (
    <span style={box} className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg bg-white ring-1 ring-inset ring-zinc-700/40", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/logo?domain=${encodeURIComponent(domain)}`}
        alt=""
        loading="lazy"
        decoding="async"
        width={Math.round(size * 0.7)}
        height={Math.round(size * 0.7)}
        onError={() => setFailed(true)}
        style={{ width: Math.round(size * 0.7), height: Math.round(size * 0.7) }}
      />
    </span>
  );
}
