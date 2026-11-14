"use client";
// Shared loading and error displays, so every screen handles slow calls and failures the same way.
import { useEffect, useState } from "react";
import { CircleCheck, Circle, KeyRound, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import type { ApiError } from "@/lib/types";
import { cn, formatElapsed } from "@/lib/utils";
import { Button, Card } from "./ui";
import { useSampleMode } from "./sample-mode";

// Friendly titles for the error codes Mule and our routes can return.
const TITLES: Record<string, string> = {
  UNAUTHORIZED: "The backend rejected the credentials",
  UPSTREAM_TIMEOUT: "ARIA took too long",
  UPSTREAM_UNREACHABLE: "Couldn't reach the ARIA backend",
  NETWORK: "Couldn't reach this app's server",
  RATE_LIMITED: "Too many requests",
  CLAY_NOT_CONFIGURED: "Clay isn't set up on the backend",
  SEARCH_NOT_CONFIGURED: "Web search isn't set up on the backend",
  AI_NOT_CONFIGURED: "The AI gateway isn't set up on the backend",
  CLAY_FAILED: "The Clay lookup failed",
  SEARCH_FAILED: "The web search failed",
  AI_PROVIDER_ERROR: "The AI provider returned an error",
  AI_PROVIDER_TIMEOUT: "The AI took too long",
  TOOL_ROUNDS_EXCEEDED: "The AI was stopped after too many tool rounds",
  INVALID_REQUEST: "Request not accepted",
  INVALID_DOMAIN: "Some entries aren't domains",
  INVALID_ICP: "This profile wasn't accepted",
  INVALID_PROFILE_NAME: "Invalid profile name",
  ICP_PROFILE_NOT_FOUND: "Profile not found",
  ICP_PROFILE_RESERVED: "That profile is read-only",
  ICP_PROFILE_LIMIT: "Profile limit reached",
  ICP_CONFLICT: "Profile conflict",
  INTERNAL_ERROR: "The backend hit an unexpected error",
  ICP_DRAFT_INVALID: "The AI's draft ICP didn't pass validation",
  AI_PROVIDER_UNREACHABLE: "Couldn't reach the AI provider",
  AI_PROVIDER_RATE_LIMITED: "The AI provider is rate-limiting requests",
  EMPTY_MODEL_ANSWER: "The AI returned an empty answer",
  CLAY_BUDGET_EXHAUSTED: "The Clay budget for this period is used up",
  CLAY_QUOTA: "Clay's quota is used up",
  PROVIDER_QUERY_REJECTED: "Clay rejected the search query",
};

export function ErrorState({ error, onRetry, title, compact = false }: { error: ApiError; onRetry?: () => void; title?: string; compact?: boolean }) {
  const [, setSample] = useSampleMode();

  // Not configured yet: a friendly setup message instead of a scary error.
  if (error.error === "NOT_CONFIGURED") {
    return (
      <Card className="border-amber-500/30 bg-amber-500/[0.04] p-5">
        <div className="flex gap-3">
          <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
          <div className="min-w-0 text-sm">
            <p className="font-medium text-amber-100">ARIA isn't connected to its backend yet</p>
            <p className="mt-1 text-zinc-300">{error.message}</p>
            {!compact ? (
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-zinc-400">
                <li>Open <code className="rounded bg-zinc-800 px-1">aria-web/.env.local</code> on this Mac.</li>
                <li>Paste the backend client ID and secret into the blank lines.</li>
                <li>Restart <code className="rounded bg-zinc-800 px-1">npm run dev</code> and reload this page.</li>
              </ol>
            ) : null}
            {error.missing?.length ? <p className="mt-2 font-mono text-[11px] text-zinc-500">blank: {error.missing.join(", ")}</p> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setSample(true)}>View with sample data</Button>
              {onRetry ? <Button size="sm" variant="ghost" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Retry</Button> : null}
            </div>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/[0.05] p-4">
      <div className="flex gap-3">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-300" />
        <div className="min-w-0 text-sm">
          <p className="font-medium text-red-100">{title ?? TITLES[error.error] ?? (/QUOTA/.test(error.error) ? "A provider quota is used up" : /^AI_PROVIDER_/.test(error.error) ? "The AI provider had a problem" : "Something went wrong")}</p>
          {error.message ? <p className="mt-1 text-zinc-300">{error.message}</p> : null}
          {error.reasons?.length ? (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-zinc-400">
              {error.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          ) : null}
          {error.invalid?.length ? <p className="mt-2 text-zinc-400">Not domains: {error.invalid.join(", ")}</p> : null}
          {error.reason ? <p className="mt-1 text-zinc-400">Reason: {error.reason}</p> : null}
          <p className="mt-2 font-mono text-[11px] text-zinc-500">
            {error.error}
            {error.status ? ` · HTTP ${error.status}` : ""}
            {error.correlation_id ? ` · correlation ${error.correlation_id}` : ""}
          </p>
          {onRetry ? (
            <Button size="sm" variant="outline" className="mt-3" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// Elapsed-time counter that ticks every quarter second.
export function useElapsed(startedAt: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? now - startedAt : 0;
}

// A loading panel for slow Mule calls: step text that moves on over time, plus an elapsed timer.
export function LoadingState({ steps, startedAt, stepMs = 6000, hint, className }: { steps: string[]; startedAt: number; stepMs?: number; hint?: string; className?: string }) {
  const elapsed = useElapsed(startedAt);
  const current = Math.min(steps.length - 1, Math.floor(elapsed / stepMs));
  return (
    <Card className={cn("p-5", className)} aria-live="polite">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <LoaderCircle className="h-5 w-5 animate-spin text-indigo-400" />
          <p className="text-sm font-medium text-zinc-100">{steps[current]}</p>
        </div>
        <span className="rounded-md bg-zinc-800/80 px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-300">{formatElapsed(elapsed)}</span>
      </div>
      <ol className="mt-4 space-y-1.5 pl-1">
        {steps.map((s, i) => (
          <li key={s} className={cn("flex items-center gap-2 text-xs", i < current ? "text-zinc-400" : i === current ? "text-zinc-200" : "text-zinc-600")}>
            {i < current ? <CircleCheck className="h-3.5 w-3.5 text-emerald-400" /> : i === current ? <LoaderCircle className="h-3.5 w-3.5 animate-spin text-indigo-400" /> : <Circle className="h-3.5 w-3.5" />}
            {s}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[11px] text-zinc-500">{hint ?? "Live calls usually take 5-60 seconds and can take up to 5 minutes. You can leave this tab open."}</p>
    </Card>
  );
}
