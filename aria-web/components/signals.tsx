// Small visual pieces for scores, tiers, buying signals and the combined verdict.
import { cn } from "@/lib/utils";
import type { Verdict, VerdictTone } from "@/lib/verdict";

export const SIGNAL_LABELS: Record<string, string> = {
  funding: "Funding",
  hiring_surge: "Hiring surge",
  tech_gaps: "Enterprise SaaS",
  website_traffic: "Web traffic",
  news_mentions: "News",
  headcount_growth: "Headcount growth",
};
export const signalLabel = (s: string) => SIGNAL_LABELS[s] ?? s.replace(/_/g, " ");

// Tier letter with a colour: A green, B indigo, C amber, D grey.
const TIER_STYLE: Record<string, string> = {
  A: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  B: "bg-indigo-500/15 text-indigo-300 ring-indigo-500/30",
  C: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  D: "bg-zinc-700/40 text-zinc-300 ring-zinc-600/40",
};
export function TierBadge({ tier, size = "sm" }: { tier: string | null | undefined; size?: "sm" | "lg" }) {
  if (!tier) return <span className="text-xs text-zinc-600">—</span>;
  return (
    <span className={cn("inline-grid place-items-center rounded-md font-semibold ring-1 ring-inset", TIER_STYLE[tier] ?? TIER_STYLE.D, size === "lg" ? "h-10 w-10 text-lg" : "h-6 w-6 text-xs")}>
      {tier}
    </span>
  );
}

// Thin bar for a 0-100 score.
export function ScoreBar({ score }: { score: number | null | undefined }) {
  if (typeof score !== "number") return <span className="text-xs text-zinc-600">not scored</span>;
  const tone = score >= 80 ? "bg-emerald-400" : score >= 60 ? "bg-indigo-400" : score >= 40 ? "bg-amber-400" : "bg-zinc-500";
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-7 text-right font-mono text-sm tabular-nums text-zinc-100">{score}</span>
      <div className="h-1.5 w-24 rounded-full bg-zinc-800">
        <div className={cn("h-1.5 rounded-full", tone)} style={{ width: `${Math.max(2, Math.min(100, score))}%` }} />
      </div>
    </div>
  );
}

// Three dots for signal strength 0-3.
export function StrengthDots({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`strength ${value} of 3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={cn("h-1.5 w-1.5 rounded-full", i <= value ? "bg-indigo-400" : "bg-zinc-700")} />
      ))}
    </span>
  );
}

export function SignalChip({ name, strength }: { name: string; strength?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-800/80 px-1.5 py-0.5 text-[11px] text-zinc-200 ring-1 ring-inset ring-zinc-700/60">
      {signalLabel(name)}
      {typeof strength === "number" ? <StrengthDots value={strength} /> : null}
    </span>
  );
}

// Subtle coloured pill for the combined fit + timing verdict.
const VERDICT_TONE: Record<VerdictTone, string> = {
  positive: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25",
  wait: "bg-indigo-500/10 text-indigo-300 ring-indigo-500/25",
  mixed: "bg-amber-500/10 text-amber-300 ring-amber-500/25",
  unknown: "bg-zinc-800/70 text-zinc-300 ring-zinc-600/40",
  muted: "bg-zinc-800/40 text-zinc-400 ring-zinc-700/40",
};
export function VerdictPill({ verdict, size = "sm" }: { verdict: Verdict; size?: "sm" | "lg" }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center whitespace-nowrap rounded-full font-medium ring-1 ring-inset",
        VERDICT_TONE[verdict.tone],
        size === "lg" ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-[11px]",
      )}
    >
      {verdict.label}
    </span>
  );
}
