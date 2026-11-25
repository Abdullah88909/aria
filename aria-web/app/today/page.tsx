"use client";
// Today (0.9.0 Monitor): who to reach out to now, what changed, and the watchlist Mule re-checks on a schedule.
// The alerts come from fixed DataWeave rules that compare each watched account with its last snapshot.
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, Clock, ExternalLink, Plus, RefreshCw, Sparkles, Trash2, TrendingUp, Zap } from "lucide-react";
import { api } from "@/lib/client";
import type { Alert, AlertsResponse, ApiError, WatchCheckResponse, WatchEntry, WatchlistResponse } from "@/lib/types";
import type { VerdictTone } from "@/lib/verdict";
import { hostOf, isDomain, tidyDomain } from "@/lib/utils";
import { Skeleton } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/states";
import { CompanyLogo } from "@/components/company-logo";

// The pill colour for a verdict label that came from Mule.
function toneOf(label: string | null): VerdictTone {
  const l = (label ?? "").toLowerCase();
  if (l.includes("reach out now")) return "positive";
  if (l.includes("hot signals")) return "mixed";
  if (l.includes("unknown")) return "unknown";
  if (l.includes("wait")) return "wait";
  return "muted";
}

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

const KIND: Record<Alert["kind"], { label: string; icon: typeof Zap }> = {
  ready_now: { label: "Ready now", icon: Zap },
  signal_up: { label: "Signal up", icon: TrendingUp },
  new_funding: { label: "New funding", icon: Sparkles },
  verdict_changed: { label: "Verdict changed", icon: RefreshCw },
};

export default function TodayPage() {
  const [list, setList] = useState<WatchlistResponse | null>(null);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [alertErr, setAlertErr] = useState<ApiError | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [domain, setDomain] = useState("");
  const [panel, setPanel] = useState<"accounts" | "changes">("accounts");
  const [readyOnly, setReadyOnly] = useState(false);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addErr, setAddErr] = useState<string | null>(null);
  const [checkAt, setCheckAt] = useState<number | null>(null);
  const [lastRun, setLastRun] = useState<WatchCheckResponse | null>(null);

  async function load() {
    setErr(null);
    const [w, a] = await Promise.all([api<WatchlistResponse>("/api/watchlist"), api<AlertsResponse>("/api/alerts")]);
    if (!w.ok) return setErr(w.error);
    setList(w.data);
    setAlertErr(a.ok ? null : a.error);
    setAlerts(a.ok ? a.data.alerts : null);
  }
  useEffect(() => {
    void load();
  }, []);

  async function add() {
    const d = tidyDomain(domain);
    if (!isDomain(d)) return setAddErr("Enter a web domain like stripe.com.");
    if (saving) return;
    setAddErr(null);
    setSaving(true);
    const r = await api("/api/watchlist", { method: "POST", body: { domain: d } });
    setSaving(false);
    if (!r.ok) return setAddErr(r.error.message ?? r.error.error);
    setAdding(false);
    setReadyOnly(false);
    setDomain("");
    void load();
  }

  async function remove(d: string) {
    const result = await api(`/api/watchlist/${encodeURIComponent(d)}`, { method: "DELETE" });
    if (!result.ok) return setErr(result.error);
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
    <div className="briefing">
      <PageHeader art="binoculars" title="Watchlist" working={Boolean(checkAt)}
        description={list && (ready.length ? `${ready.length} ready for outreach at last check.` : rows.length ? "No accounts were ready at last check." : "Watch accounts for changes in fit and timing.")}
        actions={<button type="button" className="brief-button ink" onClick={checkNow} disabled={Boolean(checkAt) || !rows.length}>
          <RefreshCw size={16} className={checkAt ? "motion-safe:animate-spin" : ""} />{checkAt ? "Checking…" : "Check now"}
        </button>} />

      <div className="brief-wrap brief-body">
        {err && <ErrorState error={err} onRetry={load} />}
        {checkAt && <LoadingState steps={["Updating the account briefs…", "Verifying signal evidence…", "Comparing the latest checks…"]} startedAt={checkAt} stepMs={9000} hint={`Up to ${list?.max_per_run ?? "5"} accounts per run, oldest first.`} />}
        {lastRun && <p role="status" className="brief-notice">
          Checked {lastRun.checked.length} {lastRun.checked.length === 1 ? "account" : "accounts"} · {lastRun.alerts.length ? `${lastRun.alerts.length} new alert${lastRun.alerts.length === 1 ? "" : "s"}.` : "No changes."}
          {lastRun.checked.some(c => c.error) && ` ${lastRun.checked.filter(c => c.error).length} could not be verified.`}
        </p>}
        <div className="watch-board">
          <div className="board-toolbar">
            <div className="paper-switch" role="group" aria-label="Watchlist view">
              <button type="button" aria-pressed={panel === "accounts"} aria-controls="watch-accounts" onClick={() => setPanel("accounts")}>Accounts {list && <small>{list.count}</small>}</button>
              <button type="button" aria-pressed={panel === "changes"} aria-controls="watch-activity" onClick={() => setPanel("changes")}>Changes {alerts && <small>{Math.min(alerts.length, 12)}</small>}</button>
            </div>
            <button type="button" className="brief-button ink" aria-expanded={adding && panel === "accounts"} aria-controls="watch-domain-form" onClick={() => { setPanel("accounts"); setAdding(panel !== "accounts" || !adding); }}>
              <Plus size={16} />Add account
            </button>
          </div>
          <section id="watch-accounts" hidden={panel !== "accounts"} aria-label="Tracked accounts">
            {adding && <form id="watch-domain-form" className="watch-add" onSubmit={event => { event.preventDefault(); void add(); }}>
              <input autoFocus aria-label="Company domain to watch" placeholder="Company domain, e.g. ramp.com" value={domain} onChange={event => { setDomain(event.target.value); setAddErr(null); }} aria-invalid={Boolean(addErr)} aria-describedby={addErr ? "domain-error" : undefined} />
              <button className="brief-button ink" type="submit" disabled={!domain.trim() || saving}>{saving ? "Adding…" : "Watch"}</button>
            </form>}
            {adding && addErr && <p className="brief-field-error" id="domain-error" role="alert">{addErr}</p>}
            {!list && !err && <Skeleton className="h-32" />}
            {list && !rows.length && <p className="brief-empty">Use Add account or <Link href="/#company-search">find companies</Link> to watch.</p>}
            {rows.length > 0 && <div className="watch-list-header"><span>Account</span><button type="button" className="ready-filter" aria-pressed={readyOnly} onClick={() => setReadyOnly(value => !value)}><i />Ready only</button></div>}
            {readyOnly && !ready.length && <p className="brief-empty">No accounts were ready at the last check.</p>}
            <ul className="watch-accounts">
              {(readyOnly ? ready : ranked).map(w => <WatchRow key={w.domain} w={w} onRemove={() => remove(w.domain)} />)}
            </ul>
            {list && <details className="studio-note watch-schedule-note"><summary><Clock size={14} />Check schedule</summary><p>{list.scheduler_enabled ? "Every day at 8 AM New York time." : "Manual checks only."} Up to {list.max_per_run} accounts per check, oldest first. {list.count} of {list.max} watchlist places used.</p></details>}
          </section>

          {/* Keep the changes in chronological feed order and link back to each source. */}
          <section id="watch-activity" hidden={panel !== "changes"} className="watch-feed" aria-label="Recent changes">
            {alertErr ? <ErrorState compact error={alertErr} onRetry={load} /> : !alerts && !err ? <Skeleton className="h-28" /> : null}
            {alerts && !alerts.length && <p className="brief-empty">Changes appear here when a check finds new activity.</p>}
            <ol>
              {(alerts ?? []).slice(0, 12).map(alert => {
                const kind = KIND[alert.kind] ?? KIND.verdict_changed;
                const Icon = kind.icon;
                return (
                  <li key={alert.id}>
                    <span className="watch-event-icon"><Icon size={15} aria-label={kind.label} /></span>
                    <details className="activity-event">
                      <summary><strong>{alert.title}</strong><time dateTime={alert.at}>{ago(alert.at)}</time><ChevronDown size={15} /></summary>
                      {alert.detail && <p>{alert.detail}</p>}
                      <div><Link className="brief-source" href={`/accounts/${encodeURIComponent(alert.domain)}`}>Open brief <ArrowUpRight size={13} /></Link>
                        {alert.source_url && <a className="brief-source" href={alert.source_url} target="_blank" rel="noreferrer">{hostOf(alert.source_url)} <ExternalLink size={12} /></a>}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

// Ready accounts come first, followed by fit score. New entries come last.
function rank(w: WatchEntry): number {
  if (!w.last) return -1;
  return (toneOf(w.last.verdict) === "positive" ? 1000 : 0) + (w.last.score ?? 0);
}

function WatchRow({ w, onRemove }: { w: WatchEntry; onRemove: () => void }) {
  const snapshot = w.last;
  const href = `/accounts/${encodeURIComponent(w.domain)}${w.profile ? `?profile=${encodeURIComponent(w.profile)}` : ""}`;
  const name = snapshot?.company ?? w.domain;
  const sample = name.endsWith(" (sample)");
  return (
    <li>
      <div className="watch-row">
        <Link className="watch-company" href={href}>
          <CompanyLogo domain={w.domain} name={name} size={38} />
          <span><strong>{sample ? name.slice(0, -9) : name}</strong>
            <small>{name === w.domain ? (snapshot ? "Tracked domain" : "New account") : w.domain}{sample && " · Sample"}</small>
          </span>
        </Link>
        <span className="watch-verdict" data-ready={toneOf(snapshot?.verdict ?? null) === "positive"}>{snapshot?.verdict ?? (snapshot ? "Verdict unavailable" : "Awaiting first check")}</span>
        {snapshot?.score != null && <span className="row-score"><strong>{snapshot.score}</strong><small>Fit score</small></span>}
        <Link className="watch-open" href={href} aria-label={`Open account brief for ${w.domain}`}><ArrowUpRight size={17} /></Link>
      </div>
      <details className="watch-check-detail">
        <summary>{snapshot ? `Last check · ${ago(snapshot.checked_at)}` : "Account details"}<ChevronDown size={13} /></summary>
        <div>
          {snapshot && <p>{snapshot.tier && `Tier ${snapshot.tier} · `}Signal strength out of 3<br />Funding {snapshot.strengths.funding} · Hiring {snapshot.strengths.hiring_surge} · News {snapshot.strengths.news_mentions}</p>}
          <button type="button" onClick={onRemove} aria-label={`Stop watching ${w.domain}`}><Trash2 size={14} /> Stop watching</button>
        </div>
      </details>
    </li>
  );
}
