"use client";
// HOME: Find companies. Pick an ICP profile, a limit and simple filters; ARIA calls
// /api/companies/discover and returns a ranked list. Shows a ComingSoon card only when
// Mule is not yet configured (result.available === false). Never shows made-up companies.
import { ChoicePicker } from "@/components/choice-picker";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, ChevronRight, Clock, Info, MessageSquare, Plus, SlidersHorizontal } from "lucide-react";
import { api, isSampleMode } from "@/lib/client";
import { REGIONS, REGION_KEYS, EMPLOYEE_OPTIONS, type RegionKey } from "@/lib/icp";
import type { ApiError, DiscoverMeta, DiscoverResponse } from "@/lib/types";
import { fitPoints, tiedByDomain, timingSummary } from "@/lib/assessment";
import { fmtCount } from "@/lib/utils";
import { Badge, Button, Card, Label, Skeleton, buttonClass } from "@/components/ui";
import { useSampleMode } from "@/components/sample-mode";
import { ProfileSelect, usePreferredProfile, useProfiles, userProfiles } from "@/components/profile-select";
import { ErrorState, LoadingState } from "@/components/states";
import { ScoreBar, showsSignal, SignalChip, TierBadge } from "@/components/signals";
import { CompanyLogo } from "@/components/company-logo";
import { OpeningScene, ResearchChapter, WatchChapter } from "@/components/home-story";

const LIMITS = [10, 25];
const TIERS = ["A", "B", "C"];

export default function FindCompaniesPage() {
  const resultsRegion = useRef<HTMLDivElement>(null);
  const [sample] = useSampleMode();
  const { list, error: profilesError, reload } = useProfiles();
  const [profile, setProfile] = useState("");
  const [limit, setLimit] = useState(10);
  const [regions, setRegions] = useState<RegionKey[]>([]);
  const [minEmployees, setMinEmployees] = useState(0);
  const [tiers, setTiers] = useState<string[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [assessmentRun, setAssessmentRun] = useState("");
  const [searchedProfile, setSearchedProfile] = useState("");
  const [shortlistLimit, setShortlistLimit] = useState<number | null>(null);
  const [result, setResult] = useState<DiscoverResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  // Preselect the most recently saved profile; with none saved, nudge the user to Setup.
  usePreferredProfile(list, profile, setProfile);
  const selected = list?.profiles.find(item => item.name === profile);
  const noProfile = list !== null && userProfiles(list).length === 0;
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  // Move from the form to its progress and results only when the rep starts a search.
  useEffect(() => {
    if (!startedAt) return;
    resultsRegion.current?.focus({ preventScroll: true });
    resultsRegion.current?.scrollIntoView({ block: "start" });
  }, [startedAt]);

  // Returning from an account restores the shortlist without spending provider credits.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("run");
    if (!id) return;
    try {
      const stored = JSON.parse(sessionStorage.getItem("aria:discovery:" + id) || "null");
      if (!stored || stored.sample !== isSampleMode() || !Array.isArray(stored.result?.results)) {
        throw new Error("Missing discovery run");
      }
      setSearchedProfile(stored.profile);
      setProfile(stored.profile);
      setAssessmentRun(id);
      setResult(stored.result);
      if (stored.options) {
        setLimit(stored.options.limit);
        setShortlistLimit(stored.options.limit);
        setRegions(stored.options.regions);
        setTiers(stored.options.tiers);
        setMinEmployees(stored.options.minEmployees);
      }
      requestAnimationFrame(() => resultsRegion.current?.scrollIntoView({block:"start"}));
    } catch {
      setError({error:"ASSESSMENT_UNAVAILABLE",message:"This shortlist is unavailable in this tab. Choose a profile to start a new search."});
    }
  }, []);

  async function find() {
    setSearchedProfile(profile);
    setShortlistLimit(limit);
    setError(null);
    setResult(null);
    setStartedAt(Date.now());
    const r = await api<DiscoverResponse>("/api/companies/discover", {
      method: "POST",
      body: { profileId: profile, limit, filters: { regions, min_employees: minEmployees || undefined, tiers } },
    });
    setStartedAt(null);
    if (!r.ok) return setError(r.error);
    const id = crypto.randomUUID();
    try {
      sessionStorage.setItem("aria:discovery:" + id, JSON.stringify({profile, sample, buyer: selected?.buyer_summary, options:{limit,regions,tiers,minEmployees}, result:r.data}));
      setAssessmentRun(id);
    } catch { setAssessmentRun(""); }
    setResult(r.data);
  }

  const resultProfile = result?.profile || searchedProfile;
  const source = result?.meta?.provider;
  const askHref = result?.results.length
    ? "/chat?" + new URLSearchParams({q: (
      'Using saved ICP profile "' + resultProfile + '", explain these shortlist results and who to research first. ' +
      result.results.slice(0, 10).map((c,i) =>
        [i + 1, c.domain, c.correction?.action || c.action, c.correction?.reason || c.action_reason, "fit " + c.score, timingSummary(c).slice(0, 90)].filter(Boolean).join(" · ")
      ).join("; ")).slice(0,1900)})
    : null;

  return (
    <div className="story-home">
      <OpeningScene />
      <section id="company-search" className="product-chapter search-chapter" aria-labelledby="search-title" tabIndex={-1}>
        <div className="chapter-copy">
          <h2 id="search-title">Find companies that fit your business.</h2>
          <p>Choose a profile and rank matching companies.</p>
        </div>
        <section className="search-console" aria-label="Search criteria">
          {noProfile && <p className="discovery-intro">Define your ideal customer to find companies that fit.</p>}
          {noProfile ? (
            <div className="cover-actions">
              <Link href="/setup" className={buttonClass("primary")}>Create customer profile <ArrowRight size={15} /></Link>
            </div>
          ) : null}
          {profilesError ? <div className="search-error"><ErrorState error={profilesError} compact onRetry={reload} /></div> : null}
          {!list && !profilesError ? <div className="space-y-4" role="status"><span className="sr-only">Loading customer profiles</span><Skeleton className="h-10" /><Skeleton className="h-12" /></div> : null}
          {list && !noProfile ? (
            <div className="criteria-form">
              <div className="search-field">
                <Label htmlFor="discovery-profile">Customer profile</Label>
                <ProfileSelect id="discovery-profile" appearance="charcoal" value={profile} onChange={setProfile} list={list} disabled={!!startedAt} />
              </div>
              {selected?.needs_buyer_review && <p>This profile needs a one-time check against your original description. <Link className="underline" href={'/setup?review=' + encodeURIComponent(profile)}>Review the original buyer description</Link> to qualify companies against it.</p>}
              {selected?.buyer_summary && <p>{selected.buyer_summary} <Link className="underline" href={'/setup?review=' + encodeURIComponent(profile)}>Edit buyer criteria</Link></p>}
              <fieldset className="search-field">
                <legend>Shortlist size</legend>
                <div className="limit-switch">
                  {LIMITS.map(n => (
                    <button key={n} type="button" aria-pressed={limit === n} onClick={() => setLimit(n)} className="limit-choice">
                      Up to {n}
                    </button>
                  ))}
                </div>
              </fieldset>
              <details className="search-options">
                <summary><SlidersHorizontal size={16} aria-hidden />Refine search<ChevronDown size={16} aria-hidden /></summary>
                <div className="search-refinements">
                  <div className="search-field">
                    <Label htmlFor="minemp">Minimum size</Label>
                    <ChoicePicker id="minemp" label="Minimum company size" appearance="charcoal" value={minEmployees} onChange={setMinEmployees}
                      options={EMPLOYEE_OPTIONS.map(n => ({ value: n, label: n ? `${fmtCount(n)}+ employees` : "Any size" }))} />
                  </div>
                  <fieldset className="search-field">
                    <legend>Regions</legend>
                    <div className="filter-chips">
                      {REGION_KEYS.map(k => (
                        <button key={k} type="button" className="filter-chip" aria-pressed={regions.includes(k)} onClick={() => setRegions(toggle(regions, k))}>
                          {regions.includes(k) ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}{REGIONS[k].label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="search-field">
                    <legend>Fit tiers</legend>
                    <div className="filter-chips">
                      {TIERS.map(t => (
                        <button key={t} type="button" className="filter-chip" aria-pressed={tiers.includes(t)} onClick={() => setTiers(toggle(tiers, t))}>
                          {tiers.includes(t) ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}{t}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </div>
              </details>
              <Button className="search-submit" onClick={find} disabled={!!startedAt || !profile || selected?.needs_buyer_review}>
                {startedAt ? "Finding companies…" : "Find matching companies"}<ArrowRight size={17} aria-hidden />
              </Button>
            </div>
          ) : null}
        </section>
      </section>
      {(startedAt || error || result) && <div className="discovery-results space-y-6" ref={resultsRegion} tabIndex={-1} role="region" aria-label="Company search results">
      {startedAt ? (
        <LoadingState
          steps={["Sending your profile to ARIA…", "Finding candidates for your profile…", "Enriching and scoring each candidate…", "Pulling buying signals…", "Ranking the results…"]}
          startedAt={startedAt}
          stepMs={25000}
          hint="A full discovery run can take about 2 minutes. Keep this tab open."
        />
      ) : null}
      {error ? <ErrorState error={error} title={discoverErrorTitle(error)} onRetry={find} /> : null}

      {result && !result.available ? <ComingSoon message={result.message} status={result.upstream_status ?? null} /> : null}

      {result?.available && result.meta?.search_plan && <p className="text-sm">
        <strong>{result.meta.search_plan.origin === "model" ? "AI search plan" : "Search using saved filters"}</strong>
        {" · "}{result.meta.search_plan.reason}
      </p>}
      {result?.available && result.meta?.counts && <p role="status">
        {shortlistLimit !== null && result.results.length < shortlistLimit && <strong className="block">
          {result.results.length} of {shortlistLimit} requested spots filled from this search.
        </strong>}
        {result.meta.counts.returned_by_provider ?? 0} candidates retrieved · {result.meta.counts.reviewed ?? 0} evaluated · {result.results.length} shortlisted · {result.meta.counts.outside ?? 0} outside the target · {result.meta.counts.research ?? 0} need research{(result.meta.counts.dropped_by_model ?? 0) > 0 && ` · ${result.meta.counts.dropped_by_model} screened out before verification`}
        {(result.meta.counts.filtered_by_tier ?? 0) > 0 && ` · ${result.meta.counts.filtered_by_tier} hidden by your tier filter`}
      </p>}
      {!!result?.meta?.rejected?.length && <details><summary>Skip · outside your requirements ({result.meta.rejected.length})</summary><ul>{result.meta.rejected.map(x => <li key={x.domain}>{x.domain} — {x.reason}</li>)}</ul></details>}
      {!!result?.meta?.research?.length && <details open={result.results.length === 0}><summary>Companies needing verification ({result.meta.research.length})</summary><ul>{result.meta.research.map(x => <li key={x.domain}>{x.domain} — {x.reason}</li>)}</ul></details>}
      {result?.available ? (
        result.results.length ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-zinc-500">
                {result.results.length} shortlisted{source && ` · Candidate source: ${source}`} · ICP <span className="text-zinc-300">{result.icp_name ?? result.profile}</span>

              </p>
              {askHref ? (
                <Link href={askHref} className={buttonClass("secondary", "sm")}>
                  <MessageSquare className="h-3.5 w-3.5" />
                  Ask about results
                </Link>
              ) : null}
            </div>
            <p className="text-sm">The score measures fit with your buyer profile. When scores tie, companies with evidence for your preferred signals rank first, followed by stronger activity. Remaining ties go alphabetically by domain.</p>
            <Card className="overflow-hidden">
              <ul className="divide-y divide-zinc-800/70">
                {result.results.map((c, i) => (
                  <li key={c.domain} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
                    <Link
                      href={`/accounts/${encodeURIComponent(c.domain)}?profile=${encodeURIComponent(resultProfile)}&run=${encodeURIComponent(assessmentRun || "unavailable")}`}
                      className="grid w-full grid-cols-[2rem_1fr_auto] items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-zinc-800/30 md:grid-cols-[2rem_minmax(0,1.4fr)_10rem_2rem_minmax(0,1fr)_1rem]"
                    >
                      <span className="font-mono text-xs text-zinc-500">{i + 1}</span>
                      <span className="flex min-w-0 items-center gap-3">
                        <CompanyLogo domain={c.domain} name={c.company} size={32} />
                        <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-medium text-zinc-100">{c.company ?? c.domain}</span>
                          {/\.example$/i.test(c.domain) ? <Badge variant="danger" className="shrink-0">Mock data</Badge> : null}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-zinc-500">{c.domain}</span>
                        {c.qualification?.stage && <span className="block text-xs">{c.qualification.stage} · {c.qualification.source} · {c.qualification.date?.slice(0,10)}</span>}
                        {(c.correction || c.action) && <span className="block text-sm"><strong>{c.correction?.action || c.action}</strong>{(c.correction?.reason || c.action_reason) && <> · {c.correction?.reason || c.action_reason}</>}</span>}
                        {fitPoints(c.breakdown) && <span className="mt-0.5 block text-xs text-zinc-500">{fitPoints(c.breakdown)}</span>}
                        {timingSummary(c) && <span className="mt-1 block text-sm"><strong>Timing evidence</strong> · {timingSummary(c)}</span>}
                        {(tiedByDomain(c, result.results[i - 1]) || tiedByDomain(c, result.results[i + 1])) && <small>Equal fit and timing · ordered by domain</small>}
                        {!c.observations && c.why_fits && <span className="mt-0.5 block truncate text-xs text-zinc-400">{c.why_fits}</span>}
                        </span>
                      </span>
                      <span className="hidden md:block"><ScoreBar score={c.score} /></span>
                      <TierBadge tier={c.tier} />
                      <span className="hidden flex-wrap gap-1 md:flex">
                        {c.top_signals.filter(s => showsSignal(s.signal)).map((s) => <SignalChip key={s.signal} name={s.signal} strength={s.strength} />)}
                      </span>
                      <ChevronRight className="hidden h-4 w-4 text-zinc-600 md:block" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            {result.meta && <details className="studio-note"><summary>Search details</summary><MetaNote meta={result.meta} /></details>}
          </div>
        ) : (
          <EmptyResult meta={result.meta} tiers={tiers} />
        )
      ) : null}
      </div>}
      <ResearchChapter sample={sample} />
      <WatchChapter />
      <section className="ask-chapter" aria-labelledby="ask-title">
        <h2 id="ask-title">Ask about an account.</h2>
        <p>Bring a company name and a question. ARIA will look for evidence.</p>
        <Link href="/chat" className="story-action">Ask ARIA</Link>
      </section>
    </div>
  );
}

function ComingSoon({ message, status }: { message?: string | null; status: number | null }) {
  return (
    <Card className="p-8 text-center">
      <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-zinc-800">
        <Clock className="h-5 w-5 text-zinc-300" />
      </div>

      <h2 className="mt-3 text-base font-medium text-zinc-100">Company search is unavailable</h2>
      <p className="mx-auto mt-1 max-w-lg text-sm text-zinc-400">{message}</p>
      <p className="mx-auto mt-2 flex max-w-lg justify-center gap-1.5 text-xs text-zinc-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {status ? `Service status · HTTP ${status}` : "Try researching a company by domain."}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link href="/accounts" className={buttonClass("primary", "sm")}>Research a company instead <ArrowRight className="h-3.5 w-3.5" /></Link>
        <Link href="/chat" className={buttonClass("outline", "sm")}><MessageSquare className="h-3.5 w-3.5" />Ask ARIA</Link>
      </div>
    </Card>
  );
}

// Friendly titles for Clay/provider limits; the message from the response is shown under it.
function discoverErrorTitle(e: ApiError): string | undefined {
  if (e.error === "CLAY_BUDGET_EXHAUSTED") return "Clay budget used up for now";
  if (/QUOTA/.test(e.error)) return "Clay quota reached";
  if (e.error === "RATE_LIMITED") return "Too many requests: wait a minute and try again";
  if (e.error === "PROVIDER_QUERY_REJECTED") return "Clay rejected this search";
  return undefined;
}

// "· Clay results used: 12 · cached · budget: ..." (only the parts the backend sent).
// 0.9.3: say WHY the list is empty (Clay found nothing, the tier filter hid them, or an industry could not be searched).
function EmptyResult({ meta, tiers }: { meta?: DiscoverMeta | null; tiers: string[] }) {
  // Where rows were dropped, from the backend's counts.
  const found = meta?.counts?.returned_by_provider ?? null;
  const hidden = meta?.counts?.filtered_by_tier ?? 0;
  // Industry words the search could not use.
  const unmapped = meta?.mapping?.unmapped_industry_keywords ?? [];
  const noIndustry = (meta?.mapping?.industries ?? []).length === 0;
  // One line per reason that applies.
  const reasons: string[] = [];
  if (found === 0) reasons.push("The provider returned no candidates for this search.");
  if ((meta?.counts?.dropped_no_domain ?? 0) > 0) reasons.push("Some provider records had no usable company domain.");
  if (hidden > 0) reasons.push(`${hidden} compan${hidden === 1 ? "y was" : "ies were"} found but scored below tier ${tiers.join("/")}. Clear the tier filter to see ${hidden === 1 ? "it" : "them"}.`);
  if (meta?.research?.length) reasons.push("Open the verification list to see which requirement still needs evidence for each company.");
  if (unmapped.length > 0 && noIndustry) reasons.push(`ARIA has no Clay industry name for "${unmapped.join('", "')}", so the search ignored industry. Edit the profile's industry keywords in Setup.`);
  return (
    <Card className="border-dashed p-10 text-center text-sm text-zinc-400">
      <p>No qualified companies to show.</p>
      {reasons.length ? reasons.map((r) => <p key={r} className="mt-2 text-zinc-300">{r}</p>) : <p className="mt-2">Review the buyer requirements or run another search.</p>}
    </Card>
  );
}

function MetaNote({ meta }: { meta?: DiscoverMeta | null }) {
  if (!meta) return null;
  const parts: string[] = [];
  if (typeof meta.clay_results_used === "number") parts.push(`Clay results used: ${meta.clay_results_used}`);
  if (meta.cached) parts.push("cached");
  if (meta.budget !== undefined && meta.budget !== null) {
    const b = meta.budget;
    parts.push(`budget: ${typeof b === "object" ? Object.entries(b as Record<string, unknown>).map(([k, v]) => `${k.replace(/_/g, " ")} ${String(v)}`).join(", ") : String(b)}`);
  }
  return parts.length ? <span className="text-zinc-600">{parts.join(" · ")}</span> : null;
}
