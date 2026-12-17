"use client";
import { actionHeading, criterionReason, evidenceSummary } from "@/lib/explanations";
import { criterionLabel } from "@/components/score-details";
// One account: score breakdown per criterion, missing data, warnings, and the available buying signals.
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, ChartNoAxesColumnIncreasing, ChevronDown, ExternalLink, Eye, Mail, MessageSquare, Radio, TriangleAlert } from "lucide-react";
import { api, isSampleMode } from "@/lib/client";
import { fitPoints, relevanceText, saveBriefContext, timingSummary } from "@/lib/assessment";
import { loadRun, saveRun } from "@/lib/run-store";
import type { ApiError, DiscoverItem, ScoreResponse, ScoreResult, Signal, SignalsResponse, SignalsResult } from "@/lib/types";
import { fmtCount, fmtMoney, hostOf, matchWarningText } from "@/lib/utils";
import { Skeleton } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/states";
import { ScoreFill } from "@/components/score-fill";
import { showsSignal, signalLabel } from "@/components/signals";
import { verdictFor } from "@/lib/verdict";
import { NOT_WEIGHTED_LABEL } from "@/lib/icp";
import { CompanyLogo } from "@/components/company-logo";
import { ChoicePicker } from "@/components/choice-picker";
import { EngagePanel } from "@/components/engage";

type Meta = { timing?: string; buyer?: string; icp_name: string | null; icp_version: string | null; profile: string; data_note: string | null; correlation_id?: string | null; sample: boolean };
// Guard against API fields that arrive as objects instead of strings.
function str(v: unknown): string { return typeof v === "string" ? v : v != null ? JSON.stringify(v) : ""; }

export default function AccountDetailPage() {
  return (
    <Suspense fallback={null}>
      <AccountRoute />
    </Suspense>
  );
}

function AccountRoute() {
  const { domain: raw } = useParams<{ domain: string }>();
  const domain = decodeURIComponent(raw);
  const requestedProfile = useSearchParams().get("profile") || "";
  const assessmentRun = useSearchParams().get("run") || "";
  // Start a fresh brief when navigation changes the account or scoring profile.
  return <Detail key={JSON.stringify([domain, requestedProfile, assessmentRun])} assessmentRun={assessmentRun} domain={domain} requestedProfile={requestedProfile} />;
}

function Detail({ domain, requestedProfile, assessmentRun }: { domain: string; requestedProfile: string; assessmentRun: string }) {
  const [previous, setPrevious] = useState<ScoreResult | null>(null);
  const [row, setRow] = useState<ScoreResult | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [sig, setSig] = useState<SignalsResult | null>(null);
  const [sigNote, setSigNote] = useState<string | null>(null);
  const [scoreAt, setScoreAt] = useState<number | null>(null);
  const [sigAt, setSigAt] = useState<number | null>(null);
  const [scoreErr, setScoreErr] = useState<ApiError | null>(null);
  const [gapsOnly, setGapsOnly] = useState(false);
  const [selectedSignal, setSelectedSignal] = useState("");
  const [sigErr, setSigErr] = useState<ApiError | null>(null);

  async function fetchScore(profile: string) {
    setScoreErr(null);
    setScoreAt(Date.now());
    const r = await api<ScoreResponse>("/api/icp/score", { method: "POST", body: { domains: [domain], ...(profile ? { profile } : {}) } });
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
    const dn = r.data.data_note;
    setSigNote(typeof dn === "string" ? dn : dn ? JSON.stringify(dn) : null);
    // Remember it in the last run, so the dashboard shows it too.
    const run = loadRun();
    if (run && run.sample === r.sample && s && run.score.results.some((x) => x.domain === domain)) saveRun({ ...run, signals: { ...run.signals, [domain]: s }, signalsDataNote: r.data.data_note ?? run.signalsDataNote });
  }

  // Reuse research only when the account, requested profile and demo mode match.
  useEffect(() => {
    const run = loadRun();
    const previousRun = new URLSearchParams(location.search).get("previousRun");
    if (previousRun) {
      try {
        const saved = JSON.parse(sessionStorage.getItem("aria:discovery:" + previousRun) || "null");
        if (saved?.profile === requestedProfile && saved.sample === isSampleMode())
          setPrevious(saved.result.results.find((r: ScoreResult) => r.domain === domain) ?? null);
      } catch { setPrevious(null); }
    }
    if (assessmentRun) {
      try {
        const saved = JSON.parse(sessionStorage.getItem("aria:discovery:" + assessmentRun) || "null");
        const item = saved?.result?.results?.find((r: ScoreResult) => r.domain === domain);
        if (!item || saved.profile !== requestedProfile || saved.sample !== isSampleMode()) throw Error();
        setRow(item);
        setMeta({timing: timingSummary(item), buyer:saved.buyer, icp_name:saved.result.icp_name, icp_version:saved.result.meta?.icp?.version, profile:requestedProfile, data_note:"Discovery assessment", correlation_id:saved.result.correlation_id, sample:saved.sample});
        // Keep the findings that produced this rank when opening a discovery result.
        const observed = (item as DiscoverItem).observations;
        if (Array.isArray(observed)) {
          setSig({domain, company:item.company, signals:observed, summary:{detected_count:observed.filter(s => s.status === "detected").length,
            total_strength:item.signal_strength ?? 0, top_signals:item.top_signals?.map((s: {signal:string}) => s.signal) || []}});
          setSigNote("Evidence captured during this discovery run.");
        } else void fetchSignals();
      } catch { setScoreErr({error:"ASSESSMENT_UNAVAILABLE",message:"This discovery assessment is unavailable in this tab. Return to the shortlist or start new research."}); }
      return;
    }
    const matchesProfile = !requestedProfile || requestedProfile === run?.profile || requestedProfile === run?.score.icp_profile;
    const fromRun = run && matchesProfile && run.sample === isSampleMode() ? run.score.results.find((r) => r.domain === domain) : null;
    if (run && fromRun && !new URLSearchParams(location.search).has("refresh")) {
      setRow(fromRun);
      setMeta({ icp_name: run.score.icp_name, icp_version: run.score.icp_version, profile: run.score.icp_profile ?? run.profile, data_note: run.score.data_note, correlation_id: run.score.correlation_id, sample: run.sample });
      if (run.signals[domain]) {
        setSig(run.signals[domain]);
        const sdn = run.signalsDataNote;
        setSigNote(typeof sdn === "string" ? sdn : sdn ? JSON.stringify(sdn) : null);
      } else void fetchSignals();
    } else {
      void fetchScore(requestedProfile);
      void fetchSignals();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, requestedProfile, assessmentRun]);

  // Use the same displayed signals for the list and both totals, including cached runs.
  const visibleSignals = (sig?.signals ?? []).filter(item => showsSignal(item.signal)).sort(signalOrder);
  const activeSignal = visibleSignals.find(item => item.signal === selectedSignal) ?? visibleSignals[0];
  const detectedCount = visibleSignals.filter(item => item.status === "detected").length;
  const totalStrength = visibleSignals.reduce((total, item) => total + item.strength, 0);

  const [briefKey, setBriefKey] = useState<string | null>(null);
  // Carry the assessment the seller is actually viewing, including an earlier discovery run.
  useEffect(() => {
    if (!row || !meta) return;
    setBriefKey(saveBriefContext({ domain, profile: meta.profile, score: row.score, tier: row.tier,
      points: fitPoints(row.breakdown), run:assessmentRun, decision:row.correction ? row.correction.action + " · " + row.correction.reason : [row.action, row.action_reason].filter(Boolean).join(" · "),
      values: row.breakdown.filter(c => c.max > 0).map(c => `${c.label}: ${formatValue(c.criterion, c.value)}`).join("; "),
      buyer: meta.buyer, timing: meta.timing, sample: meta.sample }));
  }, [domain, row, meta, assessmentRun]);
  const chatParams = new URLSearchParams({ account: domain, profile: meta?.profile || requestedProfile,
    q: `Give me a short account brief for ${domain}: explain the saved fit score, relevant buying signals, and who to contact first.` });
  if (briefKey) chatParams.set("assessment", briefKey);
  const askHref = "/chat?" + chatParams;

  // Restore links to individual sections after the account finishes loading.
  useEffect(() => {
    function openLinkedSection() {
      const section = document.getElementById(window.location.hash.slice(1));
      if (!(section instanceof HTMLDetailsElement)) return;
      section.open = true;
      section.scrollIntoView({ block: "start" });
    }
    openLinkedSection();
    window.addEventListener("hashchange", openLinkedSection);
    return () => window.removeEventListener("hashchange", openLinkedSection);
  }, [row]);

  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionAction, setCorrectionAction] = useState<"Contact"|"Research"|"Watch"|"Skip">("Research");
  const [correctionError, setCorrectionError] = useState("");
  function correctDecision() {
    if (!row || !assessmentRun || !correctionReason.trim()) return;
    try {
      const key = "aria:discovery:" + assessmentRun;
      const run = JSON.parse(sessionStorage.getItem(key) || "null");
      const item = run?.result?.results?.find((r:ScoreResult) => r.domain === domain);
      if (!item || run.profile !== requestedProfile || run.sample !== isSampleMode()) throw Error();
      item.correction = {action:correctionAction,reason:correctionReason.trim()};
      sessionStorage.setItem(key,JSON.stringify(run));
      setRow({...row,correction:item.correction});
      setCorrectionReason(""); setCorrectionError("");
    } catch { setCorrectionError("The correction could not be saved in this tab."); }
  }
  const verdict = row ? verdictFor(row, sig) : null;
  // For weak-fit accounts, explain the largest gap using the actual scoring criteria.
  const fitGap = row?.breakdown.reduce<(typeof row.breakdown)[number] | undefined>((largest, criterion) =>
    criterion.max - criterion.points > (largest ? largest.max - largest.points : 0) ? criterion : largest, undefined);
  const fitReason = verdict?.fit === "weak" && fitGap
    ? row?.missing_data.includes(fitGap.criterion)
      ? `${fitGap.label} is unknown and carries ${fitGap.max} points in this profile.`
      : `${fitGap.label} earned ${fitGap.points} of ${fitGap.max} possible points.`
    : null;
  const hasDraft = Boolean(row && !row.error && (!row.qualification || row.qualification.status === "match"));
  const next = (row?.action ? (row.correction?.action || row.action) === "Contact" : verdict?.tone === "positive") && hasDraft ? { id: "outreach", label: "Draft outreach" }
    : verdict?.fit === "weak" || verdict?.fit === "unknown" ? { id: "fit-evidence", label: "Review customer fit" }
    : { id: "timing-evidence", label: "Review buying signals" };
  const displayName = meta?.sample ? row?.company?.replace(/ \(sample\)$/i, "") : row?.company;

  return (
    <article className="briefing">
      <header className="brief-cover">
        <div className="brief-wrap account-mast">
          <div className="brief-topline">
            <Link href={assessmentRun ? "/?run=" + encodeURIComponent(assessmentRun) : "/accounts"} className="brief-back"><ArrowLeft size={15} /> {assessmentRun ? "Back to shortlist" : "Account research"}</Link>
            {row && <WatchButton domain={domain} profile={meta?.profile || null} />}
          </div>
          <div className="brief-identity">
            <div>
              <div className="brief-domain"><CompanyLogo domain={domain} name={row?.company} size={26} /><a href={`https://${domain}`} target="_blank" rel="noreferrer">{domain} <ExternalLink size={11} /></a>{meta?.sample && <span>Sample</span>}{row?.cached && <span>Cached</span>}</div>
              <h1>{displayName || domain}</h1>
            </div>
            {row && <div className="brief-score"><span>Fit score</span><strong>{row.score ?? "—"}<small> / 100</small></strong>{row.tier && <span>Tier {row.tier}</span>}{meta?.icp_name && <small>{meta.icp_name}</small>}</div>}
          </div>
          {verdict && <div className="brief-decision">
            <div><span className="brief-caption">Recommendation</span><h2>{row?.qualification && row.qualification.status !== "match" ? row.qualification.reason : sigAt && !sig ? "Checking buying signals…" : row?.correction?.action || row?.action || verdict.label}</h2>{fitReason && <p className="brief-reason">{fitReason}</p>}</div>
            <div className="brief-actions">
              <a className="brief-button lime" href={`#${next.id}`} onClick={() => { const target = document.getElementById(next.id); if (target instanceof HTMLDetailsElement) target.open = true; }}>{next.label}<ArrowRight size={15} /></a>
              <Link href={askHref} className="brief-ask"><MessageSquare size={15} /> Ask ARIA</Link>
            </div>
          </div>}
        </div>
      </header>
      <div className="brief-wrap brief-body brief-evidence">
        {row?.action && assessmentRun && <details><summary>Give feedback</summary>
          <p>ARIA recommended {row.action}. {row.action_reason}</p>
          <div><label htmlFor="correction-action">My action</label><ChoicePicker id="correction-action" label="My action" value={correctionAction} onChange={setCorrectionAction} options={(["Contact","Research","Watch","Skip"] as const).map(action => ({ value: action, label: action }))} /></div>
          <label>Why <input value={correctionReason} maxLength={200} onChange={e=>setCorrectionReason(e.target.value)}/></label>
          <button disabled={!correctionReason.trim()} onClick={correctDecision}>Save correction</button>{correctionError && <p role="alert">{correctionError}</p>}
        </details>}
        {row?.qualification?.evidence?.map(e=><p key={e.source_url+e.requirement}><strong>{e.requirement}</strong> · “{e.quote}” <a href={e.source_url} rel="noreferrer" target="_blank">Source</a></p>)}

        {row?.action && <aside className="account-action-reason"><strong>{actionHeading(row.correction?.action || row.action)}</strong><p>{row.correction?.reason || row.action_reason || "No recommendation reason was recorded. Review the evidence before acting."}</p></aside>}
        {assessmentRun && <p><Link href={`/accounts/${encodeURIComponent(domain)}?profile=${encodeURIComponent(requestedProfile)}&previousRun=${encodeURIComponent(assessmentRun)}&refresh=1`}>Refresh research</Link></p>}
        {previous && row && <p>Previous discovery score {previous.score ?? "unavailable"} (tier {previous.tier ?? "unknown"}). Updated research score {row.score ?? "unavailable"} (tier {row.tier ?? "unknown"}).
          {row.breakdown.filter(c => previous.breakdown.find(old => old.criterion === c.criterion)?.points !== c.points).map(c => <span key={c.criterion}> {c.label} now earns {c.points}/{c.max}.</span>)}</p>}
        {scoreAt && <LoadingState steps={["Looking up the company…", "Scoring customer fit…"]} startedAt={scoreAt} stepMs={9000} />}
        {scoreErr && <ErrorState error={scoreErr} onRetry={assessmentRun ? undefined : () => fetchScore(requestedProfile)} />}
        {row?.match_warning && <Callout title="Company match needs review">{matchWarningText(row.match_warning)}</Callout>}
        {row?.error && !row.match_warning && <Callout title={row.error.code === "CLAY_NOT_FOUND" ? "Clay has no company for this domain" : `Couldn’t score this account (${str(row.error.code)})`}>{str(row.error.reason) || "The company data could not be verified."}</Callout>}
        {/* The overview shows the conclusion. Each disclosure keeps its evidence and provenance together. */}
        <BriefSection id="fit-evidence" icon={ChartNoAxesColumnIncreasing} title="Customer fit" summary={row?.breakdown.length ? `${row.breakdown.length} scoring criteria` : "Score breakdown"}>
          {scoreAt && <Skeleton className="h-20" />}
          {row && row.breakdown.length > 0 && <div className="evidence-toolbar">
            <div className="paper-switch" role="group" aria-label="Scoring criteria">
              <button type="button" aria-pressed={!gapsOnly} onClick={() => setGapsOnly(false)}>All criteria</button>
              <button type="button" aria-pressed={gapsOnly} onClick={() => setGapsOnly(true)}>Missing or unmatched</button>
            </div>
            {meta && <span>{meta.icp_name ?? "Customer profile"}</span>}
          </div>}
          {gapsOnly && row?.breakdown.length && !row.breakdown.some(c => c.points < c.max) ? <p className="brief-context">All weighted criteria earned full points.</p> : null}
          {row && !row.breakdown.length && <p className="brief-context">No scoring breakdown is available.</p>}
          {row?.breakdown.filter(criterion => !gapsOnly || criterion.points < criterion.max).map(criterion => {
            const pct = criterion.max > 0 ? 100 * criterion.points / criterion.max : 0;
            return (
              <details className="fit-criterion" key={criterion.criterion}>
                <summary>
                  <span>{criterionLabel(criterion.label || criterion.criterion)}</span>
                  {criterion.max > 0 && <span className="fit-meter"><ScoreFill percent={row.missing_data.includes(criterion.criterion) ? 0 : pct} /></span>}
                  <small>{criterion.max > 0 ? `${criterion.points} / ${criterion.max}` : NOT_WEIGHTED_LABEL}</small><ChevronDown size={14} />
                </summary>
                <p>{meta?.sample ? "Sample value" : criterion.source || (assessmentRun ? "Discovery value" : "Clay")} · {formatValue(criterion.criterion, criterion.value)}. {criterionReason(criterion)}</p>
                {criterion.quote && <blockquote>“{criterion.quote}”</blockquote>}
              </details>
            );
          })}
          {row && <details className="studio-note"><summary>{typeof row.data_coverage === "number" ? `Information available · ${row.data_coverage}%` : "Information available and sources"}</summary>
            {row.missing_data.length > 0 && <p>Missing fields earn zero points. Unavailable fields include {row.missing_data.map(key => key.replace(/_/g, " ")).join(", ")}.</p>}
            {meta?.icp_version && <p>Profile version {meta.icp_version}</p>}
            {meta?.data_note && <p>{typeof meta.data_note === "string" ? meta.data_note : JSON.stringify(meta.data_note)}</p>}
          </details>}
        </BriefSection>

        <BriefSection id="timing-evidence" icon={Radio} title="Buying signals" summary={sigErr || sig?.error ? "Check unavailable" : sigAt ? "Checking…" : visibleSignals.length ? `${detectedCount} of ${visibleSignals.length} detected` : "Signal evidence"}>
          {sigAt && <LoadingState steps={["Searching for news, funding and hiring…", "Checking the evidence…"]} startedAt={sigAt} stepMs={10000} />}
          {sigErr && <ErrorState error={sigErr} onRetry={fetchSignals} />}
          {sig && <>
            {sig.error && <Callout title="Signal check unavailable">{str(sig.error.reason ?? sig.error.code)}</Callout>}

            {!visibleSignals.length && !sig.error && <p className="brief-context">No signal evidence is available for this account.</p>}
            {sig.clay_error && <p className="brief-context">Company lookup failed ({str(sig.clay_error.code)}). Signals use web search only.</p>}
            {sig.match_warning && <Callout title="Clay lookup needs review">
              {row?.score != null ? <>
                Clay flagged the company name during signal research. Your saved fit score is {row.score}/100.
                <details><summary>Clay lookup details</summary>{matchWarningText(sig.match_warning)}</details>
              </> : matchWarningText(sig.match_warning)}
            </Callout>}
            {activeSignal && <>
              <div className="signal-picker" role="group" aria-label="Choose a buying signal">
                {visibleSignals.map(signal => <button key={signal.signal} type="button" aria-pressed={activeSignal.signal === signal.signal} aria-controls="signal-evidence" onClick={() => setSelectedSignal(signal.signal)}>{signalLabel(signal.signal)}</button>)}
              </div>
              <SignalItem key={activeSignal.signal} s={activeSignal} />
            </>}
            {sig.ai_reader && <AiReaderNote r={sig.ai_reader} />}
            {(sigNote || visibleSignals.length > 0) && <details className="studio-note"><summary>Signal coverage and sources</summary>
              {visibleSignals.length > 0 && <p>Combined strength · {totalStrength} / {visibleSignals.length * 3}</p>}
              {sigNote && <p>{sigNote}</p>}
            </details>}
          </>}
        </BriefSection>

        {hasDraft && <BriefSection id="outreach" icon={Mail} title="Outreach" summary="Draft an email"><EngagePanel assessment={{assessmentKey: row?.assessmentKey, expectedScore: row?.score, expectedTier: row?.tier}} chatHref={askHref} domain={domain} profile={meta?.profile || null} /></BriefSection>}
      </div>
    </article>
  );
}

// Native disclosures preserve keyboard navigation and keep draft edits when closed.
function BriefSection({ id, icon: Icon, title, summary, children }: { id: string; icon: typeof Mail; title: string; summary: string; children: React.ReactNode }) {
  return (
    <details id={id} className="brief-fold">
      <summary><span className="brief-fold-icon"><Icon size={19} strokeWidth={1.6} /></span><h2>{title}</h2><small>{summary}</small><ChevronDown className="fold-chevron" size={18} /></summary>
      <div className="brief-fold-body">{children}</div>
    </details>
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
      <Link href="/today" className="brief-follow">
        <Eye className="h-3.5 w-3.5 " />
        Watching · view watchlist
      </Link>
    );
  }
  return (
    <button type="button" className="brief-follow" onClick={watch} disabled={state === "saving"}>
      <Eye className="h-3.5 w-3.5" />
      {state === "saving" ? "Adding…" : state === "error" ? "Couldn't add, retry" : "Watch this account"}
    </button>
  );
}

// Detected first (strongest first), then not detected, then unknown.
const RANK: Record<string, number> = { detected: 0, not_detected: 1, not_available: 2 };
function signalOrder(a: Signal, b: Signal) {
  return Number(!!b.priority) - Number(!!a.priority) || RANK[a.status] - RANK[b.status] || b.strength - a.strength;
}

function SignalItem({ s }: { s: Signal }) {
  const status = s.status === "detected" ? ["Detected", "Weak signal", "Moderate signal", "Strong signal"][s.strength] ?? "Detected" : s.status === "not_available" ? "No data" : "Not detected";
  return (
    <section className="signal-card" id="signal-evidence" aria-label={signalLabel(s.signal)} aria-live="polite">
      <div className="signal-card-top"><strong>{status}</strong>
        {s.status === "detected" && <span className="signal-strength" aria-label={`Strength ${s.strength} of 3`}>{[1,2,3].map(n => <i data-lit={n <= s.strength} key={n} />)}</span>}
        {s.as_of && <time dateTime={s.as_of}>{new Date(s.as_of.length === 10 ? s.as_of + "T12:00:00Z" : s.as_of).toLocaleDateString("en-US", {month:"short",day:"numeric",year:"numeric",timeZone:"UTC"})}</time>}
      </div>
      <h3>{signalLabel(s.signal)}</h3><span className="evidence-label">What we found</span>
      {s.method === "ai_verified" && s.quote ? <blockquote>“{s.quote}” <small>Verified quote</small></blockquote> : <p>{evidenceSummary(s.evidence)}</p>}
      {evidenceSummary(s.evidence) !== s.evidence && <details className="original-evidence"><summary>View original evidence</summary><p>{s.evidence}</p></details>}
      {(s.relevance || s.status !== "detected") && <p><strong>Possible relevance</strong><br /> {relevanceText(s)}</p>}
      <div className="signal-sources">
        {s.source_url && <a className="brief-source" href={s.source_url} target="_blank" rel="noreferrer">{hostOf(s.source_url)} <ExternalLink size={12} /></a>}
        <details><summary>How this was assessed</summary><p>{s.rule}</p></details>
      </div>
    </section>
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
          {r.rejected.map((x, i) => <li key={i}>{str(x.result) || "?"} ({str(x.type) || "?"}): {str(x.reason)}</li>)}
        </ul>
      ) : null}
    </details>
  );
}

function Callout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.05] p-4 text-sm">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
      <div>
        <p className="font-medium text-amber-100">{title}</p>
        <div className="mt-0.5 text-zinc-300">{children}</div>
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
