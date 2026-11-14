"use client";
// The little API status indicator. It asks OUR server (/api/health), which asks aria-mule GET /health.
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { HealthInfo, HealthState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useSampleMode } from "./sample-mode";

const LOOK: Record<HealthState | "loading", { dot: string; label: string }> = {
  loading: { dot: "bg-zinc-500", label: "Checking API…" },
  up: { dot: "bg-emerald-400", label: "API online" },
  not_configured: { dot: "bg-amber-400", label: "Credentials needed" },
  unauthorized: { dot: "bg-red-400", label: "Credentials rejected" },
  down: { dot: "bg-red-400", label: "API unreachable" },
  sample: { dot: "bg-amber-400", label: "Sample mode" },
};

export function HealthIndicator({ compact = false }: { compact?: boolean }) {
  const [sample] = useSampleMode();
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await api<HealthInfo>("/api/health");
      if (!alive) return;
      setHealth(r.ok ? r.data : { state: "down", message: r.error.message ?? "Health check failed." });
    };
    void load();
    // Re-check every minute.
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [sample]);

  const look = LOOK[health?.state ?? "loading"];
  const dot = (
    <span className="relative flex h-2 w-2">
      {health?.state === "up" ? <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", look.dot)} /> : null}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", look.dot)} />
    </span>
  );

  if (compact) {
    return (
      <span title={health?.message ?? look.label} className="flex items-center gap-1.5 text-[11px] text-zinc-400">
        {dot}
        {look.label}
      </span>
    );
  }
  return (
    <div title={health?.message} className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 px-3 py-2.5">
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
        {dot}
        {look.label}
      </div>
      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-zinc-500">{health?.message ?? "ARIA backend"}</p>
    </div>
  );
}
