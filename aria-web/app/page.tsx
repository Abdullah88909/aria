"use client";
// HOME: Find companies. Pick an ICP profile, a limit and simple filters, and ARIA returns
// a ranked list of matching companies. The Mule endpoint behind this is planned, not live yet,
// so today this shows an honest "Coming soon" state. It never shows made-up companies.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronRight, Clock, Compass, Info, MessageSquare } from "lucide-react";
import { api } from "@/lib/client";
import { REGIONS, REGION_KEYS, EMPLOYEE_OPTIONS, type RegionKey } from "@/lib/icp";
import type { ApiError, DiscoverMeta, DiscoverResponse } from "@/lib/types";
import { cn, fmtCount } from "@/lib/utils";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Label, buttonClass } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { NoProfileState, ProfileSelect, usePreferredProfile, useProfiles, userProfiles } from "@/components/profile-select";
import { ErrorState, LoadingState } from "@/components/states";
import { ScoreBar, SignalChip, TierBadge } from "@/components/signals";
import { CompanyLogo } from "@/components/company-logo";

const LIMITS = [10, 25, 50];
const TIERS = ["A", "B", "C"];

export default function FindCompaniesPage() {
  const router = useRouter();
  const { list, error: profilesError } = useProfiles();
  const [profile, setProfile] = useState("");
  const [limit, setLimit] = useState(10);
  const [regions, setRegions] = useState<RegionKey[]>([]);
  const [minEmployees, setMinEmployees] = useState(0);
  const [tiers, setTiers] = useState<string[]>(["A", "B"]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [result, setResult] = useState<DiscoverResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  // Preselect the most recently saved profile; with none saved, nudge the user to Setup.
  usePreferredProfile(list, profile, setProfile);
  const noProfile = list !== null && userProfiles(list).length === 0;
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  async function find() {
    setError(null);
    setResult(null);
    setStartedAt(Date.now());
    const r = await api<DiscoverResponse>("/api/companies/discover", {
      method: "POST",
      body: { profileId: profile, limit, filters: { regions, min_employees: minEmployees || undefined, tiers } },
    });
    setStartedAt(null);
    if (!r.ok) return setError(r.error);
    setResult(r.data);
  }

  const askHref = result?.results.length
    ? `/chat?q=${encodeURIComponent(
        `I ran "Find companies" with ICP profile "${profile}". Results: ${result.results
          .slice(0, 10)
          .map((c) => `${c.company ?? c.domain} (${c.domain}, score ${c.score ?? "?"}, tier ${c.tier ?? "?"})`)
          .join("; ")}. Which 3 should I prioritise this week, and why?`,
      ).slice(0, 1900)}`
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Find companies"
        title="Find companies that match your profile"
        description="Pick one of your saved profiles and ARIA returns a ranked list of matching companies, with a fit score, tier, top buying signals and a one-line reason each fits."
        actions={<Link href="/accounts" className={buttonClass("outline", "sm")}>Research a specific company <ArrowRight className="h-3.5 w-3.5" /></Link>}
      />

      {profilesError ? <ErrorState error={profilesError} /> : null}
      {noProfile ? <NoProfileState body="Tell ARIA about your business and it drafts a scoring profile. Once it's saved, ARIA can find companies that match it." /> : null}

      {list && !noProfile ? (
      <Card>
        <CardContent className="space-y-5 p-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label>Profile</Label>
              <div className="mt-1.5"><ProfileSelect value={profile} onChange={setProfile} list={list} disabled={!!startedAt} /></div>
            </div>
            <div>
              <Label>How many</Label>
              <div className="mt-1.5 flex gap-1.5">
                {LIMITS.map((n) => (
                  <button key={n} type="button" onClick={() => setLimit(n)} className={cn("h-8 rounded-md px-3 text-xs ring-1 ring-inset", limit === n ? "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40" : "text-zinc-400 ring-zinc-700 hover:text-zinc-200")}>
                    Top {n}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="minemp">Minimum size</Label>
              <select id="minemp" value={minEmployees} onChange={(e) => setMinEmployees(Number(e.target.value))} className="mt-1.5 h-8 w-full rounded-md border border-zinc-800 bg-zinc-950/60 px-2.5 text-xs">
                {EMPLOYEE_OPTIONS.map((n) => <option key={n} value={n}>{n ? `${fmtCount(n)}+ employees` : "Any size"}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap gap-6">
              <div>
                <Label>Regions</Label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {REGION_KEYS.map((k) => (
                    <button key={k} type="button" onClick={() => setRegions(toggle(regions, k))} className={cn("rounded-md px-2 py-1 text-xs ring-1 ring-inset", regions.includes(k) ? "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40" : "text-zinc-400 ring-zinc-700 hover:text-zinc-200")}>
                      {REGIONS[k].label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label>Tiers</Label>
                <div className="mt-1.5 flex gap-1.5">
                  {TIERS.map((t) => (
                    <button key={t} type="button" onClick={() => setTiers(toggle(tiers, t))} className={cn("h-7 w-8 rounded-md text-xs ring-1 ring-inset", tiers.includes(t) ? "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40" : "text-zinc-400 ring-zinc-700")}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <Button onClick={find} disabled={!!startedAt || !profile}>
              <Compass className="h-4 w-4" />
              Find matching companies
            </Button>
          </div>
        </CardContent>
      </Card>
      ) : null}

      {startedAt ? (
        <LoadingState
          steps={["Sending your profile to ARIA…", "Searching Clay for matching companies…", "Enriching and scoring each candidate…", "Pulling buying signals…", "Ranking the results…"]}
          startedAt={startedAt}
          stepMs={25000}
          hint="A full discovery run can take about 2 minutes. Keep this tab open."
        />
      ) : null}
      {error ? <ErrorState error={error} title={discoverErrorTitle(error)} onRetry={find} /> : null}

      {result && !result.available ? <ComingSoon message={result.message} status={result.upstream_status ?? null} /> : null}

      {result?.available ? (
        result.results.length ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-zinc-500">
                {result.results.length} companies · ICP <span className="text-zinc-300">{result.icp_name ?? result.profile}</span>
                <MetaNote meta={result.meta} />
              </p>
              {askHref ? (
                <Link href={askHref} className={buttonClass("secondary", "sm")}>
                  <MessageSquare className="h-3.5 w-3.5" />
                  Ask ARIA about these results
                </Link>
              ) : null}
            </div>
            <Card className="overflow-hidden">
              <ul className="divide-y divide-zinc-800/70">
                {result.results.map((c, i) => (
                  <li key={c.domain} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
                    <button
                      type="button"
                      onClick={() => router.push(`/accounts/${encodeURIComponent(c.domain)}?profile=${encodeURIComponent(profile)}`)}
                      className="grid w-full grid-cols-[2rem_1fr_auto] items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-zinc-800/30 md:grid-cols-[2rem_minmax(0,1.4fr)_10rem_2rem_minmax(0,1fr)_1rem]"
                    >
                      <span className="font-mono text-xs text-zinc-500">{i + 1}</span>
                      <span className="flex min-w-0 items-center gap-3">
                        <CompanyLogo domain={c.domain} name={c.company} size={32} />
                        <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-medium text-zinc-100">{c.company ?? c.domain}</span>
                          {/\.example$/i.test(c.domain) ? <Badge variant="danger" className="shrink-0 uppercase tracking-wide">Mock data</Badge> : null}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-zinc-500">{c.domain}</span>
                        {c.why_fits ? <span className="mt-0.5 block truncate text-xs text-zinc-400">{c.why_fits}</span> : null}
                        </span>
                      </span>
                      <span className="hidden md:block"><ScoreBar score={c.score} /></span>
                      <TierBadge tier={c.tier} />
                      <span className="hidden flex-wrap gap-1 md:flex">
                        {c.top_signals.map((s) => <SignalChip key={s.signal} name={s.signal} strength={s.strength} />)}
                      </span>
                      <ChevronRight className="hidden h-4 w-4 text-zinc-600 md:block" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        ) : (
          <EmptyResult meta={result.meta} tiers={tiers} />
        )
      ) : null}

      {!result && !startedAt && !error && list && !noProfile ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Compass className="h-4 w-4 text-indigo-300" />Find companies</CardTitle>
              <CardDescription>Start from your ICP and let ARIA surface matching companies, ranked by fit.</CardDescription>
            </CardHeader>
          </Card>
          <Link href="/accounts" className="group">
            <Card className="h-full transition-colors group-hover:border-zinc-700">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">Research a company <ArrowRight className="h-4 w-4 text-zinc-500 transition-transform group-hover:translate-x-0.5" /></CardTitle>
                <CardDescription>Already have accounts in mind? Enter domains to get the score, the breakdown, buying signals and an AI explanation. Live today.</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </div>
      ) : null}

      <p className="text-center text-xs text-zinc-600">
        <Link href="/about" className="hover:text-zinc-400">How ARIA works</Link>
      </p>
    </div>
  );
}

function ComingSoon({ message, status }: { message?: string | null; status: number | null }) {
  return (
    <Card className="p-8 text-center">
      <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-zinc-800">
        <Clock className="h-5 w-5 text-zinc-300" />
      </div>
      <div className="mt-3 flex justify-center"><Badge variant="outline">Coming soon: not connected yet</Badge></div>
      <h2 className="mt-3 text-base font-medium text-zinc-100">Company discovery is on the way</h2>
      <p className="mx-auto mt-1 max-w-lg text-sm text-zinc-400">{message}</p>
      <p className="mx-auto mt-2 flex max-w-lg justify-center gap-1.5 text-xs text-zinc-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        No companies or scores are shown until the real endpoint answers.{status ? ` (The backend replied HTTP ${status}.)` : ""}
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
  if (found === 0) reasons.push("Clay found no companies for this search.");
  if (hidden > 0) reasons.push(`${hidden} compan${hidden === 1 ? "y was" : "ies were"} found but scored below tier ${tiers.join("/")}. Add tier C to see ${hidden === 1 ? "it" : "them"}.`);
  if (unmapped.length > 0 && noIndustry) reasons.push(`ARIA has no Clay industry name for "${unmapped.join('", "')}", so the search ignored industry. Edit the profile's industry keywords in Setup.`);
  return (
    <Card className="border-dashed p-10 text-center text-sm text-zinc-400">
      <p>No companies matched these filters.</p>
      {reasons.length ? reasons.map((r) => <p key={r} className="mt-2 text-zinc-300">{r}</p>) : <p className="mt-2">Try fewer filters or another profile.</p>}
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
  return parts.length ? <span className="text-zinc-600"> · {parts.join(" · ")}</span> : null;
}
