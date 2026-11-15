"use client";
// One account: score breakdown per criterion, missing data, warnings, and the six buying signals.
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { CircleCheck, CircleHelp, CircleMinus, ExternalLink, Eye, Info, MessageSquare, TriangleAlert } from "lucide-react";
import { api } from "@/lib/client";
import { loadRun, saveRun } from "@/lib/run-store";
import type { ApiError, ScoreResponse, ScoreResult, Signal, SignalsResponse, SignalsResult } from "@/lib/types";
import { cn, fmtCount, fmtMoney, hostOf } from "@/lib/utils";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton, buttonClass } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/states";
import { StrengthDots, TierBadge, signalLabel } from "@/components/signals";
import { verdictFor } from "@/lib/verdict";
import { NOT_WEIGHTED_LABEL } from "@/lib/icp";
import { Breadcrumbs } from "@/components/shell";
import { CompanyLogo } from "@/components/company-logo";
import { EngagePanel } from "@/components/engage";

type Meta = { icp_name: string | null; icp_version: string | null; profile: string; data_note: string | null; correlation_id?: string | null; sample: boolean };

export default function AccountDetailPage() {
  return (
    <Suspense fallback={null}>
      <Detail />
    </Suspense>
  );
}

function Detail() {
  const { domain: raw } = useParams<{ domain: string }>();
  const domain = decodeURIComponent(raw);
  const params = useSearchParams();
  const [row, setRow] = useState<ScoreResult | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [sig, setSig] = useState<SignalsResult | null>(null);
  const [sigNote, setSigNote] = useState<string | null>(null);
  const [scoreAt, setScoreAt] = useState<number | null>(null);
  const [sigAt, setSigAt] = useState<number | null>(null);
  const [scoreErr, setScoreErr] = useState<ApiError | null>(null);
  const [sigErr, setSigErr] = useState<ApiError | null>(null);

  async function fetchScore(profile: string) {
    setScoreErr(null);
    setScoreAt(Date.now());
    const r = await api<ScoreResponse>("/api/icp/score", { method: "POST", body: { domains: [domain], ...(profile !== "default" ? { profile } : {}) } });
    setScoreAt(null);
    if (!r.ok) return setScoreErr(r.error);
    setRow(r.data.results[0] ?? null);
    setMeta({ icp_name: r.data.icp_name, icp_version: r.data.icp_version, profile: r.data.icp_profile ?? profile, data_note: r.data.data_note, correlation_id: r.data.correlation_id, sample: r.sample });
  }

  async function fetchSignals() {
    setSigErr(null);
    setSigAt(Date.now());
    const r = await api<SignalsResponse>("/api/signals", { method: "POST", body: { domains: [domain] } });
    setSigAt(null);
    if (!r.ok) return setSigErr(r.error);
    const s = r.data.results[0] ?? null;
    setSig(s);
    setSigNote(r.data.data_note ?? null);
    // Remember it in the last run, so the dashboard shows it too.
    const run = loadRun();
    if (run && s && run.score.results.some((x) => x.domain === domain)) saveRun({ ...run, signals: { ...run.signals, [domain]: s }, signalsDataNote: r.data.data_note ?? run.signalsDataNote });
  }

  // Use the dashboard's last run if it has this domain; otherwise call Mule for just this one.
  useEffect(() => {
    const run = loadRun();
    const fromRun = run?.score.results.find((r) => r.domain === domain);
    if (run && fromRun) {
      setRow(fromRun);
      setMeta({ icp_name: run.score.icp_name, icp_version: run.score.icp_version, profile: run.score.icp_profile ?? run.profile, data_note: run.score.data_note, correlation_id: run.score.correlation_id, sample: run.sample });
      if (run.signals[domain]) {
        setSig(run.signals[domain]);
        setSigNote(run.signalsDataNote ?? null);
      } else void fetchSignals();
    } else {
      void fetchScore(params.get("profile") || "default");
      void fetchSignals();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain]);

  const askHref = `/chat?q=${encodeURIComponent(`Give me a short account brief for ${domain}: ICP fit, buying signals, and who I should contact first.`)}`;

  return (
    <div className="space-y-6">
      {/* Desktop shows these in the header bar; small screens get them here. */}
      <Breadcrumbs className="md:hidden" />

      {scoreAt ? (
        <LoadingState steps={["Looking up the company in Clay…", "Scoring against the ICP…"]} startedAt={scoreAt} stepMs={9000} />
      ) : scoreErr ? (
        <ErrorState error={scoreErr} onRetry={() => fetchScore(params.get("profile") || "default")} />
      ) : row ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-4">
            <CompanyLogo domain={domain} name={row.company} size={48} className="rounded-xl" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-2xl font-semibold tracking-tight text-zinc-50">{row.company ?? domain}</h1>
                {meta?.sample ? <Badge variant="warning">sample</Badge> : null}
                {row.cached ? <Badge variant="outline">cached</Badge> : null}
              </div>
              <a href={`https://${domain}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-zinc-400 hover:text-zinc-200">
                {domain}
                <ExternalLink className="h-3 w-3" />
              </a>
              <p className="mt-3 text-xs text-zinc-500">
                ICP <span className="text-zinc-300">{meta?.icp_name ?? "?"}</span>
                {meta?.icp_version ? ` v${meta.icp_version}` : ""} · profile <span className="font-mono text-zinc-300">{meta?.profile}</span>
              </p>
              {/* Combined takeaway from fit and timing, shown once signals have loaded (or failed). */}
              <div className="mt-4">
                {sigAt && !sig ? (
                  <Skeleton className="h-8 w-64" />
                ) : (
                  <HeroVerdict row={row} sig={sig} />
                )}
              </div>
            </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="font-mono text-4xl font-semibold tabular-nums text-zinc-50">{row.score ?? "—"}<span className="text-base text-zinc-500">/100</span></p>
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">fit score</p>
              </div>
              <TierBadge tier={row.tier} size="lg" />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={askHref} className={buttonClass("secondary", "sm")}>
              <MessageSquare className="h-3.5 w-3.5" />
              Ask ARIA about this account
            </Link>
            <WatchButton domain={domain} profile={meta?.profile && meta.profile !== "default" ? meta.profile : null} />
          </div>
        </Card>
      ) : null}

      {row?.match_warning ? <Callout title="Clay matched a different company">{row.match_warning}</Callout> : null}
      {row?.error && !row.match_warning ? (
        <Callout title={row.error.code === "CLAY_NOT_FOUND" ? "Clay has no company for this domain" : `Couldn't score: ${row.error.code}`}>
          {row.error.reason ? `Reason: ${row.error.reason}. ` : ""}No score is shown rather than a guess.
        </Callout>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Fit: ICP score</CardTitle>
            <CardDescription>How well they match your ideal customer profile. Points earned per criterion, out of that criterion&rsquo;s weight, by fixed rules (no AI).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {scoreAt ? <Skeleton className="h-40" /> : null}
            {row && !row.breakdown.length ? <p className="text-sm text-zinc-500">No breakdown: this account wasn&rsquo;t scored.</p> : null}
            {row?.breakdown.map((b) => {
              const pct = b.max > 0 ? (b.points / b.max) * 100 : 0;
              const missing = row.missing_data.includes(b.criterion);
              return (
                <div key={b.criterion}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-zinc-200">{b.label}</span>
                    <span className="font-mono text-xs tabular-nums text-zinc-300">
                      {b.max === 0 ? NOT_WEIGHTED_LABEL : `${b.points}/${b.max}`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-zinc-800">
                    <div className={cn("h-2 rounded-full", missing ? "bg-zinc-600" : pct >= 99 ? "bg-emerald-400" : pct > 0 ? "bg-indigo-400" : "bg-zinc-600")} style={{ width: `${Math.max(missing ? 0 : 2, pct)}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    <span className="text-zinc-500">Clay value:</span> <span className="font-mono text-zinc-300">{formatValue(b.criterion, b.value)}</span>
                    <span className="mx-1.5 text-zinc-700">·</span>
                    {b.reason}
                  </p>
                </div>
              );
            })}
            {typeof row?.data_coverage === "number" ? (
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                <p className="text-xs font-medium text-zinc-300">Data coverage{meta?.sample ? " (sample)" : ""}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  {row.data_coverage}% of the weighted criteria had real company data. A low number means this score is a floor, not a verdict.
                  {row.missing_data.includes("tech_stack") && sig?.signals.some((s) => s.signal === "website_traffic" && s.status === "not_available")
                    ? " Clay has no tech stack or website traffic data for this company, so those were not guessed."
                    : row.missing_data.includes("tech_stack")
                      ? " Clay has no tech stack data for this company, so it was not guessed."
                      : sig?.signals.some((s) => s.signal === "website_traffic" && s.status === "not_available")
                        ? " Website traffic data is not available, so it was not guessed."
                        : ""}
                </p>
              </div>
            ) : row?.missing_data.includes("tech_stack") || sig?.signals.some((s) => s.signal === "website_traffic" && s.status === "not_available") ? (
              <p className="text-xs leading-relaxed text-zinc-400">
                Data coverage: Clay has no tech stack or website traffic data for this company, so those were not guessed.
              </p>
            ) : null}
            {row?.missing_data.length ? (
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                <p className="text-xs font-medium text-zinc-300">Missing data</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {row.missing_data.map((m) => <Badge key={m} variant="outline">{m}</Badge>)}
                </div>
                <p className="mt-2 text-[11px] text-zinc-500">Missing data scores 0 and is listed here. It is never guessed.</p>
              </div>
            ) : null}
            {meta?.data_note ? (
              <p className="flex gap-2 text-[11px] text-zinc-500">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {meta.data_note}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Timing: buying signals</CardTitle>
            <CardDescription>Whether recent events suggest they&rsquo;re ready to buy now. Fixed keyword and date rules, plus an AI reader whose findings only count when Mule finds its exact quote in the source.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {sigAt ? <LoadingState steps={["Searching the web for news, funding and hiring…", "Applying the signal rules…"]} startedAt={sigAt} stepMs={10000} className="border-0 bg-transparent p-0 shadow-none" /> : null}
            {sigErr ? <ErrorState error={sigErr} onRetry={fetchSignals} /> : null}
            {sig ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Detected" value={`${sig.summary.detected_count}/6`} />
                  <Stat label="Total strength" value={`${sig.summary.total_strength}/18`} />
                </div>
                {sig.clay_error ? <p className="text-[11px] text-amber-300">Clay lookup problem ({sig.clay_error.code}); signals used web search only.</p> : null}
                {sig.match_warning ? <p className="text-[11px] text-amber-300">{sig.match_warning}</p> : null}
                <ol className="relative space-y-4 border-l border-zinc-800 pl-5">
                  {[...sig.signals].sort(signalOrder).map((s, i) => <SignalItem key={s.signal} s={s} delay={i * 50} />)}
                </ol>
                {sig.ai_reader ? <AiReaderNote r={sig.ai_reader} /> : null}
                {sigNote ? <p className="text-[11px] text-zinc-500">{sigNote}</p> : null}
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>
      {/* Engage: grounded email -> guardrail -> human approval -> Salesforce. Only for companies ARIA could verify. */}
      {row && !row.error ? <EngagePanel domain={domain} profile={meta?.profile && meta.profile !== "default" ? meta.profile : null} /> : null}

      {meta?.correlation_id ? <p className="font-mono text-[11px] text-zinc-600">score correlation {meta.correlation_id}</p> : null}
    </div>
  );
}

// Add this account to the watchlist: Mule then re-checks it on a schedule and alerts when timing turns (see /today).
function WatchButton({ domain, profile }: { domain: string; profile: string | null }) {
  const [state, setState] = useState<"idle" | "saving" | "watching" | "error">("idle");
  async function watch() {
    setState("saving");
    const r = await api("/api/watchlist", { method: "POST", body: { domain, ...(profile ? { profile } : {}) } });
    setState(r.ok ? "watching" : "error");
  }
  if (state === "watching") {
    return (
      <Link href="/today" className={buttonClass("outline", "sm")}>
        <Eye className="h-3.5 w-3.5 text-emerald-300" />
        Watching · see Today
      </Link>
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={watch} disabled={state === "saving"}>
      <Eye className="h-3.5 w-3.5" />
      {state === "saving" ? "Adding…" : state === "error" ? "Couldn't add, retry" : "Watch this account"}
    </Button>
  );
}

// Big takeaway at the top of the account page: the verdict, in the tone of its meaning.
const HERO_TONE: Record<string, string> = {
  positive: "text-emerald-300",
  wait: "text-indigo-300",
  mixed: "text-amber-300",
  unknown: "text-zinc-200",
  muted: "text-zinc-400",
};
function HeroVerdict({ row, sig }: { row: ScoreResult; sig: SignalsResult | null }) {
  const v = verdictFor(row, sig);
  return <p className={cn("text-xl font-semibold tracking-tight", HERO_TONE[v.tone] ?? "text-zinc-200")}>{v.label}</p>;
}

// Detected first (strongest first), then not detected, then unknown.
const RANK: Record<string, number> = { detected: 0, not_detected: 1, not_available: 2 };
function signalOrder(a: Signal, b: Signal) {
  return RANK[a.status] - RANK[b.status] || b.strength - a.strength;
}

function SignalItem({ s, delay = 0 }: { s: Signal; delay?: number }) {
  const Icon = s.status === "detected" ? CircleCheck : s.status === "not_detected" ? CircleMinus : CircleHelp;
  const tone = s.status === "detected" ? "text-emerald-400" : s.status === "not_detected" ? "text-zinc-500" : "text-amber-300";
  return (
    <li className="relative animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      <span className="absolute -left-[27px] top-0.5 rounded-full bg-zinc-950 p-0.5">
        <Icon className={cn("h-4 w-4", tone)} />
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("text-sm font-medium", s.status === "detected" ? "text-zinc-100" : "text-zinc-400")}>{signalLabel(s.signal)}</span>
        {s.status === "detected" ? <StrengthDots value={s.strength} /> : null}
        {s.status === "not_available" ? <Badge variant="warning">unknown, not negative</Badge> : null}
        {s.status === "not_detected" ? <Badge variant="outline">not detected</Badge> : null}
        {s.method === "ai_verified" ? <Badge variant="accent">AI read · quote verified</Badge> : null}
        <span className="ml-auto font-mono text-[11px] text-zinc-500">{s.as_of ?? "undated"}</span>
      </div>
      {s.method === "ai_verified" && s.quote ? (
        <blockquote className="mt-1 border-l-2 border-indigo-500/40 pl-2 text-xs italic leading-relaxed text-zinc-300">&ldquo;{s.quote}&rdquo;</blockquote>
      ) : (
        <p className="mt-1 text-xs leading-relaxed text-zinc-400">{s.evidence}</p>
      )}
      {s.source_url ? (
        <a href={s.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200">
          {hostOf(s.source_url)}
          <ExternalLink className="h-3 w-3" />
        </a>
      ) : null}
      <details className="mt-1">
        <summary className="cursor-pointer text-[11px] text-zinc-600 hover:text-zinc-400">How this was decided</summary>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">{s.rule}</p>
      </details>
    </li>
  );
}

// The AI reader's audit trail: how many findings Mule verified, and how many it threw out (with reasons).
function AiReaderNote({ r }: { r: NonNullable<SignalsResult["ai_reader"]> }) {
  if (r.status === "off") return null;
  const text =
    r.status === "used"
      ? `AI reader: ${r.verified} finding(s) verified word for word${r.rejected.length ? `, ${r.rejected.length} rejected by Mule` : ""}.`
      : r.status === "no_results"
        ? "AI reader: no web results about this company to read."
        : "AI reader unavailable, so the fixed rules decided (nothing guessed).";
  return (
    <details className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5 text-[11px] text-zinc-400">
      <summary className="cursor-pointer">{text}</summary>
      {r.rejected.length ? (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-zinc-500">
          {r.rejected.map((x, i) => <li key={i}>{x.result ?? "?"} ({x.type ?? "?"}): {x.reason}</li>)}
        </ul>
      ) : null}
    </details>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2">
      <p className="font-mono text-lg tabular-nums text-zinc-100">{value}</p>
      <p className="text-[11px] text-zinc-500">{label}</p>
    </div>
  );
}

function Callout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.05] p-4 text-sm">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
      <div>
        <p className="font-medium text-amber-100">{title}</p>
        <p className="mt-0.5 text-zinc-300">{children}</p>
      </div>
    </div>
  );
}

// Show a Clay value nicely: money for revenue/funding, counts for numbers, lists joined.
function formatValue(criterion: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number") return criterion === "revenue" || criterion === "funding" ? fmtMoney(v) : fmtCount(v);
  if (Array.isArray(v)) return v.map(String).join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
