"use client";
// Today (0.9.0 Monitor): who to reach out to now, what changed, and the watchlist Mule re-checks on a schedule.
// The alerts come from fixed DataWeave rules that compare each watched account with its last snapshot.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BellRing, Clock, ExternalLink, Eye, Plus, RefreshCw, Sparkles, Trash2, TrendingUp, Zap } from "lucide-react";
import { api } from "@/lib/client";
import type { Alert, AlertsResponse, ApiError, WatchCheckResponse, WatchEntry, WatchlistResponse } from "@/lib/types";
import type { Verdict, VerdictTone } from "@/lib/verdict";
import { cn, hostOf, isDomain, tidyDomain } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Skeleton, buttonClass } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/states";
import { CompanyLogo } from "@/components/company-logo";
import { TierBadge, VerdictPill } from "@/components/signals";

// The pill colour for a verdict label that came from Mule.
function toneOf(label: string | null): VerdictTone {
  const l = (label ?? "").toLowerCase();
  if (l.includes("reach out now")) return "positive";
  if (l.includes("hot signals")) return "mixed";
  if (l.includes("unknown")) return "unknown";
  if (l.includes("wait")) return "wait";
  return "muted";
}
const pill = (label: string | null): Verdict => ({ label: label ?? "Not checked yet", tone: toneOf(label), fit: "unknown", timing: "unknown" });

// "3 hours ago" style text.
function ago(iso: string | null | undefined): string {
  if (!iso) return "never";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "unknown";
  const m = Math.round(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

const KIND: Record<Alert["kind"], { label: string; icon: typeof Zap; tone: string }> = {
  ready_now: { label: "Ready now", icon: Zap, tone: "text-emerald-300" },
  signal_up: { label: "Signal up", icon: TrendingUp, tone: "text-indigo-300" },
  new_funding: { label: "New funding", icon: Sparkles, tone: "text-indigo-300" },
  verdict_changed: { label: "Verdict changed", icon: RefreshCw, tone: "text-amber-300" },
};

export default function TodayPage() {
  const [list, setList] = useState<WatchlistResponse | null>(null);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [domain, setDomain] = useState("");
  const [addErr, setAddErr] = useState<string | null>(null);
  const [checkAt, setCheckAt] = useState<number | null>(null);
  const [lastRun, setLastRun] = useState<WatchCheckResponse | null>(null);

  async function load() {
    setErr(null);
    const [w, a] = await Promise.all([api<WatchlistResponse>("/api/watchlist"), api<AlertsResponse>("/api/alerts")]);
    if (!w.ok) return setErr(w.error);
    setList(w.data);
    setAlerts(a.ok ? a.data.alerts : []);
  }
  useEffect(() => {
    void load();
  }, []);

  async function add() {
    const d = tidyDomain(domain);
    if (!isDomain(d)) return setAddErr("Enter a web domain like stripe.com.");
    setAddErr(null);
    const r = await api("/api/watchlist", { method: "POST", body: { domain: d } });
    if (!r.ok) return setAddErr(r.error.message ?? r.error.error);
    setDomain("");
    void load();
  }

  async function remove(d: string) {
    await api(`/api/watchlist/${encodeURIComponent(d)}`, { method: "DELETE" });
    void load();
  }

  async function checkNow() {
    setCheckAt(Date.now());
    setLastRun(null);
    const r = await api<WatchCheckResponse>("/api/watchlist/check", { method: "POST" });
    setCheckAt(null);
    if (!r.ok) return setErr(r.error);
    setLastRun(r.data);
    void load();
  }

  const rows = list?.watchlist ?? [];
  // Ready now first, then the rest by fit score; never-checked last.
  const ranked = [...rows].sort((a, b) => rank(b) - rank(a));
  const ready = ranked.filter((w) => toneOf(w.last?.verdict ?? null) === "positive");

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Monitor"
        title="Today"
        description="Who to reach out to now, and what changed. Mule re-checks your watchlist on a schedule, compares each account with its last snapshot, and raises an alert when timing turns."
        actions={
          <Button onClick={checkNow} disabled={Boolean(checkAt) || !rows.length}>
            <RefreshCw className={cn("h-4 w-4", checkAt ? "animate-spin" : "")} />
            {checkAt ? "Checking…" : "Check now"}
          </Button>
        }
      />

      {err ? <ErrorState error={err} onRetry={load} /> : null}
      {checkAt ? (
        <LoadingState
          steps={["Rebuilding each account's brief (fit + timing)…", "AI is reading the news; Mule verifies its quotes…", "Comparing with the last snapshot…"]}
          startedAt={checkAt}
          stepMs={9000}
          hint={`Up to ${list?.max_per_run ?? "5"} accounts per run, oldest check first.`}
        />
      ) : null}
      {lastRun ? (
        <p className="text-xs text-zinc-400 animate-fade-up">
          Checked {lastRun.checked.length} account{lastRun.checked.length === 1 ? "" : "s"}: {lastRun.alerts.length ? `${lastRun.alerts.length} new alert${lastRun.alerts.length === 1 ? "" : "s"}.` : "no changes since the last check."}
          {lastRun.checked.some((c) => c.error) ? ` ${lastRun.checked.filter((c) => c.error).length} could not be verified (nothing was guessed).` : ""}
        </p>
      ) : null}

      {/* Reach out now. */}
      {ready.length ? (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Zap className="h-4 w-4 text-emerald-300" /> Reach out now
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {ready.map((w) => (
              <Link key={w.domain} href={`/accounts/${encodeURIComponent(w.domain)}${w.profile ? `?profile=${encodeURIComponent(w.profile)}` : ""}`} className="group">
                <Card className="h-full p-4 ring-emerald-500/20 transition-colors group-hover:bg-zinc-900/70">
                  <div className="flex items-center gap-3">
                    <CompanyLogo domain={w.domain} name={w.last?.company} size={36} className="rounded-lg" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-100">{w.last?.company ?? w.domain}</p>
                      <p className="truncate font-mono text-[11px] text-zinc-500">{w.domain}</p>
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                      <span className="font-mono text-lg tabular-nums text-zinc-100">{w.last?.score ?? "—"}</span>
                      <TierBadge tier={w.last?.tier} />
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <VerdictPill verdict={pill(w.last?.verdict ?? null)} />
                    <span className="inline-flex items-center gap-1 text-xs text-indigo-300 opacity-0 transition-opacity group-hover:opacity-100">
                      Draft outreach <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* What changed. */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-indigo-300" />
              <CardTitle>What changed</CardTitle>
            </div>
            <CardDescription>Alerts from the monitor. Decided by fixed rules, each with its evidence.</CardDescription>
          </CardHeader>
          <CardContent>
            {alerts === null ? <Skeleton className="h-32" /> : null}
            {alerts && !alerts.length ? (
              <p className="text-sm text-zinc-500">No alerts yet. Add accounts to the watchlist and run a check. You&rsquo;ll see an alert when an account becomes ready or a signal gets stronger.</p>
            ) : null}
            <ol className="space-y-3">
              {(alerts ?? []).slice(0, 12).map((a) => {
                const k = KIND[a.kind] ?? KIND.verdict_changed;
                const Icon = k.icon;
                return (
                  <li key={a.id} className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                    <div className="flex items-center gap-2">
                      <Icon className={cn("h-3.5 w-3.5 shrink-0", k.tone)} />
                      <Link href={`/accounts/${encodeURIComponent(a.domain)}`} className="truncate text-sm font-medium text-zinc-100 hover:text-indigo-200">{a.title}</Link>
                      <span className="ml-auto shrink-0 text-[11px] text-zinc-600">{ago(a.at)}</span>
                    </div>
                    {a.detail ? <p className="mt-1 text-xs leading-relaxed text-zinc-400">{a.detail}</p> : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{k.label}</Badge>
                      {a.source_url ? (
                        <a href={a.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200">
                          {hostOf(a.source_url)} <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>

        {/* The watchlist. */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-indigo-300" />
              <CardTitle>Watchlist</CardTitle>
              {list ? <Badge variant="outline">{list.count}/{list.max}</Badge> : null}
            </div>
            <CardDescription>
              {list?.scheduler_enabled ? "A Mule Scheduler re-checks these every day at 8 AM New York time" : "The daily schedule is off; use Check now"}
              {list ? ` (up to ${list.max_per_run} per run, oldest check first, to stay inside the free data budgets).` : "."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <Input placeholder="Add a company domain, e.g. ramp.com" value={domain} onChange={(e) => setDomain(e.target.value)} aria-label="Company domain to watch" />
              <Button type="submit" variant="secondary" disabled={!domain.trim()}>
                <Plus className="h-4 w-4" /> Watch
              </Button>
            </form>
            {addErr ? <p className="text-xs text-amber-300">{addErr}</p> : null}
            {list === null && !err ? <Skeleton className="h-40" /> : null}
            {list && !rows.length ? (
              <div className="rounded-lg border border-dashed border-zinc-800 p-6 text-center">
                <p className="text-sm text-zinc-300">Nothing on your watchlist yet.</p>
                <p className="mt-1 text-xs text-zinc-500">Add a domain above, or press Watch on any company you research.</p>
                <Link href="/" className={buttonClass("outline", "sm", "mt-3")}>Find companies</Link>
              </div>
            ) : null}
            <ul className="divide-y divide-zinc-800/70">
              {ranked.map((w) => (
                <WatchRow key={w.domain} w={w} onRemove={() => remove(w.domain)} />
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// Sort key: ready now first, then by score; never-checked last.
function rank(w: WatchEntry): number {
  if (!w.last) return -1;
  return (toneOf(w.last.verdict) === "positive" ? 1000 : 0) + (w.last.score ?? 0);
}

function WatchRow({ w, onRemove }: { w: WatchEntry; onRemove: () => void }) {
  const s = w.last;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <CompanyLogo domain={w.domain} name={s?.company} size={28} className="rounded-md" />
      <div className="min-w-0 flex-1">
        <Link href={`/accounts/${encodeURIComponent(w.domain)}${w.profile ? `?profile=${encodeURIComponent(w.profile)}` : ""}`} className="truncate text-sm text-zinc-100 hover:text-indigo-200">
          {s?.company ?? w.domain}
        </Link>
        <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
          <span className="font-mono">{w.domain}</span>
          <span>·</span>
          <Clock className="h-3 w-3" />
          {s ? `checked ${ago(s.checked_at)}` : "not checked yet"}
        </p>
      </div>
      {s ? (
        <>
          <div className="hidden items-center gap-1.5 sm:flex" title="Funding · Hiring · News strength (0-3)">
            {(["funding", "hiring_surge", "news_mentions"] as const).map((k) => (
              <span key={k} className={cn("rounded px-1.5 py-0.5 font-mono text-[10px]", s.strengths[k] >= 2 ? "bg-emerald-500/10 text-emerald-300" : s.strengths[k] === 1 ? "bg-zinc-800 text-zinc-300" : "bg-zinc-900 text-zinc-600")}>
                {k === "funding" ? "F" : k === "hiring_surge" ? "H" : "N"}
                {s.strengths[k]}
              </span>
            ))}
          </div>
          <span className="w-8 text-right font-mono text-sm tabular-nums text-zinc-200">{s.score ?? "—"}</span>
          <VerdictPill verdict={pill(s.verdict)} />
        </>
      ) : (
        <Badge variant="outline">waiting for first check</Badge>
      )}
      <button type="button" onClick={onRemove} aria-label={`Stop watching ${w.domain}`} className="rounded-md p-1.5 text-zinc-600 transition-colors hover:bg-zinc-800 hover:text-red-300">
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}
