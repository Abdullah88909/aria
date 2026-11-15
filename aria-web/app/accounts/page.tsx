"use client";
// Accounts dashboard: enter domains, score them against an ICP profile, rank them, and show buying signals.
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronRight, Info, MessageSquare, Play, Radio, TriangleAlert } from "lucide-react";
import { api } from "@/lib/client";
import { loadRun, saveRun, type AccountsRun } from "@/lib/run-store";
import type { ApiError, ScoreResponse, ScoreResult, SignalsResponse } from "@/lib/types";
import { cn, isDomain, tidyDomain } from "@/lib/utils";
import { Badge, Button, Card, CardContent, Skeleton, buttonClass } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { DomainInput } from "@/components/domain-input";
import { CompanyLogo } from "@/components/company-logo";
import { NoProfileState, ProfileSelect, usePreferredProfile, useProfiles, userProfiles } from "@/components/profile-select";
import { RESERVED_PROFILE_NAMES } from "@/lib/icp";
import { ErrorState, LoadingState } from "@/components/states";
import { ScoreBar, SignalChip, TierBadge, VerdictPill } from "@/components/signals";
import { verdictFor } from "@/lib/verdict";

const SCORE_STEPS = [
  "Sending domains to ARIA…",
  "Looking up each company in Clay…",
  "Scoring against your profile with fixed rules (no AI)…",
  "Ranking accounts…",
];
const EXAMPLE_DOMAINS = ["stripe.com", "target.com", "kaiserpermanente.org", "snowflake.com", "hubspot.com", "unitedhealthgroup.com"];
// The signals API takes at most 5 domains per call.
const SIGNALS_BATCH = 5;

type Compare = { profile: string; scores: Record<string, number | null>; tiers: Record<string, string | null> };

export default function AccountsPage() {
  return (
    <Suspense fallback={null}>
      <Accounts />
    </Suspense>
  );
}

function Accounts() {
  const params = useSearchParams();
  const router = useRouter();
  const { list, error: profilesError } = useProfiles();
  const [domains, setDomains] = useState<string[]>([]);
  const [profile, setProfile] = useState("");
  // Domains from the URL wait here until the profile list has loaded.
  const [autoRun, setAutoRun] = useState<string[] | null>(null);
  const [run, setRun] = useState<AccountsRun | null>(null);
  const [compare, setCompare] = useState<Compare | null>(null);
  const [scoringAt, setScoringAt] = useState<number | null>(null);
  const [signalsPending, setSignalsPending] = useState<string[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [signalsError, setSignalsError] = useState<ApiError | null>(null);
  const started = useRef(false);

  // On first load: run from the URL (?domains=a.com,b.com&profile=x) or restore the last run in this tab.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const urlDomains = (params.get("domains") ?? "").split(",").map(tidyDomain).filter(isDomain).slice(0, 10);
    const urlProfile = params.get("profile");
    if (urlDomains.length) {
      setDomains(urlDomains);
      if (urlProfile) setProfile(urlProfile);
      setAutoRun(urlDomains);
      return;
    }
    const saved = loadRun();
    if (saved && !RESERVED_PROFILE_NAMES.includes(saved.profile)) {
      setRun(saved);
      setDomains(saved.score.results.map((r) => r.domain));
      setProfile(urlProfile || saved.profile);
    } else if (urlProfile) setProfile(urlProfile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // Preselect the most recently saved profile (built-in ones are never used here).
  usePreferredProfile(list, profile, setProfile);
  const mine = userProfiles(list);
  const noProfile = list !== null && mine.length === 0;
  useEffect(() => {
    if (!autoRun || !list || !mine.some((p) => p.name === profile)) return;
    setAutoRun(null);
    void runScore(autoRun, profile, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, list, profile]);

  async function runScore(list: string[], prof: string, prevRun: AccountsRun | null) {
    if (!list.length) return;
    // Re-scoring with a different profile keeps the previous scores to compare against.
    if (prevRun && prevRun.profile !== prof && !RESERVED_PROFILE_NAMES.includes(prevRun.profile)) {
      setCompare({
        profile: prevRun.profile,
        scores: Object.fromEntries(prevRun.score.results.map((r) => [r.domain, r.score])),
        tiers: Object.fromEntries(prevRun.score.results.map((r) => [r.domain, r.tier])),
      });
    } else if (compare?.profile === prof) setCompare(null);
    setError(null);
    setSignalsError(null);
    setScoringAt(Date.now());
    const r = await api<ScoreResponse>("/api/icp/score", { method: "POST", body: { domains: list, ...(prof !== "default" ? { profile: prof } : {}) } });
    setScoringAt(null);
    if (!r.ok) return setError(r.error);
    const next: AccountsRun = { profile: prof, score: r.data, signals: {}, sample: r.sample, at: Date.now() };
    setRun(next);
    saveRun(next);
    // Signals for the top 5 ranked accounts.
    const top = r.data.ranked.slice(0, SIGNALS_BATCH);
    if (top.length) void runSignals(next, top);
  }

  async function runSignals(base: AccountsRun, batch: string[]) {
    setSignalsPending(batch);
    setSignalsError(null);
    const r = await api<SignalsResponse>("/api/signals", { method: "POST", body: { domains: batch } });
    setSignalsPending([]);
    if (!r.ok) return setSignalsError(r.error);
    setRun((prev) => {
      if (!prev || prev.at !== base.at) return prev;
      const signals = { ...prev.signals };
      for (const s of r.data.results) signals[s.domain] = s;
      const next = { ...prev, signals, signalsDataNote: r.data.data_note ?? prev.signalsDataNote ?? null };
      saveRun(next);
      return next;
    });
  }

  // Ranked rows first, then rows that couldn't be scored.
  const rows: ScoreResult[] = useMemo(() => {
    if (!run) return [];
    const byDomain = new Map(run.score.results.map((r) => [r.domain, r]));
    const ranked = run.score.ranked.map((d) => byDomain.get(d)).filter((r): r is ScoreResult => Boolean(r));
    return [...ranked, ...run.score.results.filter((r) => !run.score.ranked.includes(r.domain))];
  }, [run]);

  const remaining = run ? run.score.ranked.filter((d) => !run.signals[d]) : [];
  const busy = scoringAt !== null;
  const profileChanged = run !== null && !!profile && run.profile !== profile;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Research a company"
        title="Research companies by domain"
        description="Add up to 10 company domains. ARIA looks each one up in Clay, scores it against your profile, and pulls buying signals for the top 5."
      />

      {profilesError ? <ErrorState error={profilesError} /> : null}
      {noProfile ? <NoProfileState body="Research scores each company against your own profile. Tell ARIA about your business, save the profile, then come back here." /> : null}

      {list && !noProfile ? (
      <Card className="relative z-20">
        <CardContent className="space-y-4 p-5">
          <DomainInput value={domains} onChange={setDomains} disabled={busy} initialQuery={params.get("company")} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-zinc-500">Profile</span>
              <ProfileSelect value={profile} onChange={setProfile} list={list} disabled={busy} />
              {!domains.length ? (
                <button type="button" onClick={() => setDomains(EXAMPLE_DOMAINS)} className="text-xs text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline">
                  Fill example domains
                </button>
              ) : null}
            </div>
            <Button onClick={() => runScore(domains, profile, run)} disabled={busy || !domains.length || !profile}>
              <Play className="h-4 w-4" />
              {profileChanged ? "Re-score with this profile" : run ? "Score again" : "Score accounts"}
            </Button>
          </div>
          {profileChanged && !busy ? <p className="text-xs text-indigo-300">Re-score to compare &ldquo;{profile}&rdquo; against the current &ldquo;{run?.profile}&rdquo; scores.</p> : null}
        </CardContent>
      </Card>
      ) : null}

      {busy ? <LoadingState steps={SCORE_STEPS} startedAt={scoringAt as number} stepMs={9000} hint="Each domain can take up to 30 seconds in Clay. Up to 10 domains can take a few minutes." /> : null}
      {error ? <ErrorState error={error} onRetry={() => runScore(domains, profile, run)} /> : null}

      {busy ? <TableSkeleton /> : null}

      {run && !busy ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
            <span>
              Ranked by fit · ICP <span className="text-zinc-300">{run.score.icp_name ?? "?"}</span>
              {run.score.icp_version ? <> v{run.score.icp_version}</> : null} · profile <span className="font-mono text-zinc-300">{run.score.icp_profile ?? run.profile}</span>
              {run.sample ? <Badge variant="warning" className="ml-2">sample</Badge> : null}
            </span>
            <span className="flex items-center gap-3">
              {run.score.correlation_id ? <span className="font-mono text-[11px] text-zinc-600">correlation {run.score.correlation_id}</span> : null}
              <Link href={askAbout(rows, run.profile)} className={buttonClass("secondary", "sm")}>
                <MessageSquare className="h-3.5 w-3.5" />
                Ask ARIA about these results
              </Link>
            </span>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-800/80 text-left text-[11px] uppercase tracking-wide text-zinc-500">
                    <th className="w-10 px-4 py-3 font-medium">#</th>
                    <th className="px-4 py-3 font-medium">Account</th>
                    <th className="px-4 py-3 font-medium" title="ICP Scorer: is this company a good match?">
                      <ColHead label="Fit" hint="ICP Scorer: is this company a good match?" />
                    </th>
                    <th className="px-4 py-3 font-medium">Tier</th>
                    <th className="px-4 py-3 font-medium" title="Buying Signals: are they ready to buy now?">
                      <ColHead label="Timing" hint="Buying Signals: are they ready to buy now?" />
                    </th>
                    <th className="px-4 py-3 font-medium">Verdict</th>
                    {compare ? <th className="px-4 py-3 font-medium">vs {compare.profile}</th> : null}
                    <th className="w-8 px-2 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const s = run.signals[row.domain];
                    const rank = run.score.ranked.indexOf(row.domain);
                    const prev = compare?.scores[row.domain];
                    return (
                      <tr
                        key={row.domain}
                        onClick={() => router.push(`/accounts/${encodeURIComponent(row.domain)}`)}
                        style={{ animationDelay: `${i * 40}ms` }}
                        className="animate-fade-up cursor-pointer border-b border-zinc-800/40 transition-colors duration-150 last:border-0 hover:bg-zinc-800/25"
                      >
                        <td className="px-4 py-3 font-mono text-xs text-zinc-500">{rank >= 0 ? rank + 1 : "–"}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <CompanyLogo domain={row.domain} name={row.company} size={32} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-zinc-100">{row.company ?? row.domain}</p>
                              <p className="truncate font-mono text-[11px] text-zinc-500">{row.domain}</p>
                            </div>
                            {row.cached ? <Badge variant="outline">cached</Badge> : null}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {row.error ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-amber-300" title={row.match_warning ?? row.error.reason ?? undefined}>
                              <TriangleAlert className="h-3.5 w-3.5" />
                              {row.error.code === "CLAY_NOT_FOUND" ? "Not found in Clay" : row.error.code === "CLAY_DOMAIN_MISMATCH" ? "Clay matched a different company" : row.error.code}
                            </span>
                          ) : (
                            <ScoreBar score={row.score} />
                          )}
                        </td>
                        <td className="px-4 py-3"><TierBadge tier={row.tier} /></td>
                        <td className="px-4 py-3">
                          {s ? (
                            s.summary.top_signals.length ? (
                              <div className="flex flex-wrap gap-1">
                                {s.summary.top_signals.map((n) => <SignalChip key={n} name={n} strength={s.signals.find((x) => x.signal === n)?.strength} />)}
                              </div>
                            ) : (
                              <span className="text-xs text-zinc-500">none detected</span>
                            )
                          ) : signalsPending.includes(row.domain) ? (
                            <Skeleton className="h-5 w-28" />
                          ) : (
                            <span className="text-xs text-zinc-600">{row.score === null ? "—" : "not fetched"}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {signalsPending.includes(row.domain) && !s ? (
                            <Skeleton className="h-5 w-36" />
                          ) : (
                            <VerdictPill verdict={verdictFor(row, s)} />
                          )}
                        </td>
                        {compare ? (
                          <td className="px-4 py-3">
                            <Delta now={row.score} prev={prev ?? null} />
                          </td>
                        ) : null}
                        <td className="px-2 py-3 text-zinc-600"><ChevronRight className="h-4 w-4" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="flex max-w-2xl gap-2 text-xs text-zinc-500">
              <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Buying signals are fetched for the top {SIGNALS_BATCH} ranked accounts first, because the signals API takes at most {SIGNALS_BATCH} domains per call.
              {signalsPending.length ? " Fetching signals now…" : ""}
            </p>
            {remaining.length && !signalsPending.length ? (
              <Button size="sm" variant="outline" onClick={() => runSignals(run, remaining.slice(0, SIGNALS_BATCH))}>
                Fetch signals for the next {Math.min(SIGNALS_BATCH, remaining.length)}
              </Button>
            ) : null}
          </div>
          {signalsError ? <ErrorState error={signalsError} title="Buying signals failed (scores are still valid)" /> : null}
          {run.score.results.some((r) => typeof r.data_coverage === "number") ? (
            <p className="flex gap-2 text-xs text-zinc-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Data coverage{run.sample ? " (sample)" : ""} is on each account page. A low figure means Clay was missing some fields (for example tech stack or traffic), and those were not guessed.
            </p>
          ) : null}
          {run.score.data_note ? (
            <p className="flex gap-2 text-xs text-zinc-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {run.score.data_note}
            </p>
          ) : null}
        </div>
      ) : null}

      {!run && !busy && !error ? (
        <Card className="border-dashed p-10 text-center">
          <p className="text-sm text-zinc-300">No accounts scored yet.</p>
          <p className="mt-1 text-xs text-zinc-500">Add a few domains above, or use the example list, then press Score accounts.</p>
        </Card>
      ) : null}
    </div>
  );
}

// Column title plus a short explainer (full sentence also lives in the header's title tooltip).
function ColHead({ label, hint }: { label: string; hint: string }) {
  return (
    <span className="inline-flex flex-col gap-0.5">
      <span className="inline-flex items-center gap-1">
        {label}
        <Info className="h-3 w-3 text-zinc-600" aria-hidden />
      </span>
      <span className="max-w-[11rem] font-normal normal-case tracking-normal text-zinc-600">{hint}</span>
    </span>
  );
}

function Delta({ now, prev }: { now: number | null; prev: number | null }) {
  if (typeof now !== "number" || typeof prev !== "number") return <span className="text-xs text-zinc-600">—</span>;
  const d = now - prev;
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
      <span className="text-zinc-500">{prev}</span>
      <span className={cn("inline-flex items-center", d > 0 ? "text-emerald-300" : d < 0 ? "text-red-300" : "text-zinc-500")}>
        {d > 0 ? <ArrowUpRight className="h-3 w-3" /> : d < 0 ? <ArrowDownRight className="h-3 w-3" /> : null}
        {d > 0 ? `+${d}` : d}
      </span>
    </span>
  );
}

function TableSkeleton() {
  return (
    <Card className="space-y-3 p-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-4">
          <Skeleton className="h-4 w-4" />
          <Skeleton className="h-8 flex-1" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-6 w-6" />
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-28" />
        </div>
      ))}
    </Card>
  );
}

// Build a chat link prefilled with a short summary of the scored accounts (under the 2000-char limit).
function askAbout(rows: ScoreResult[], profile: string) {
  const list = rows.slice(0, 10).map((r) => `${r.company ?? r.domain} (${r.domain}): ${r.score ?? "not scored"}${r.tier ? `, tier ${r.tier}` : ""}`).join("; ");
  const q = `I scored these accounts with ICP profile "${profile}": ${list}. Explain the ranking and tell me which to prioritise first.`;
  return `/chat?q=${encodeURIComponent(q.slice(0, 1900))}`;
}
