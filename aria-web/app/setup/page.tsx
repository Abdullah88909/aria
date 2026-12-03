"use client";
// ICP setup. AI first: tell us about your business -> the AI proposes an ICP -> refine in plain English -> confirm and save.
// Weight sliders are tucked behind "Advanced" for sales ops.
import { ScoreFill } from "@/components/score-fill";
import { ChoicePicker } from "@/components/choice-picker";
import { Suspense, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, ChevronDown, FileJson, Info, LoaderCircle, Lock, RefreshCw, Sparkles, Trash2, WandSparkles } from "lucide-react";
import { api, isSampleMode } from "@/lib/client";
import {
  CRITERIA, DESC_MAX, DESC_MIN, EMPLOYEE_OPTIONS, FUNDING_OPTIONS, LEVELS, type Level, NOT_WEIGHTED_LABEL, REGIONS, REGION_KEYS, REVENUE_OPTIONS, RESERVED_PROFILE_NAMES, TEMPLATE_NOTES, TEMPLATE_SUMMARY, WEIGHTS_NOTE,
  describeTarget, icpToProposal, normalizeWeights, proposalToIcp, slugify, templateProposal, validProfileName, weightTotal,
  type CriterionId, type Proposal, type ProposeResponse, type Weights,
} from "@/lib/icp";
import type { ApiError, ProfileDetail, SaveProfileResponse } from "@/lib/types";
import { cn, fmtCount, fmtMoney } from "@/lib/utils";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Skeleton, Textarea, buttonClass } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingState } from "@/components/states";
import { rememberSavedProfile, useProfiles, userProfiles } from "@/components/profile-select";

const EXAMPLE =
  "We sell scheduling software to dental clinics. Our best customers are 5-50 location groups in the US, and deals are usually $15k-$40k a year.";
const PROPOSE_STEPS = [
  "Reading the buyer requirements in your description…",
  "The AI is choosing targets and weights…",
  "Checking the draft against your original requirements…",
];

export default function SetupPage() {
  return (
    <Suspense fallback={null}>
      <Setup />
    </Suspense>
  );
}

function Setup() {
  const params = useSearchParams();
  const profiles = useProfiles();
  const [description, setDescription] = useState("");
  const [sellerCompany, setSellerCompany] = useState("");
  const companyOk = sellerCompany.trim().length > 0 && sellerCompany.length <= 100;
  // Optional Broad / Balanced / Strict; undefined lets the backend use its default.
  const [level, setLevel] = useState<Level | undefined>(undefined);
  const [proposing, setProposing] = useState<number | null>(null); // start time while waiting
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [baseWeights, setBaseWeights] = useState<Weights | null>(null);
  const [aiMeta, setAiMeta] = useState<ProposeResponse["ai"] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tweak, setTweak] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState<SaveProfileResponse | null>(null);
  const [busyProfile, setBusyProfile] = useState<string | null>(null);
  const [listError, setListError] = useState<ApiError | null>(null);
  const autoRan = useRef(false);

  // Show a new proposal (from the AI, the template or a saved profile).
  function show(p: Proposal, meta: ProposeResponse["ai"] | null) {
    setProposal(p);
    setTweak(p.reviewedIcp?.intent?.buyer || "");
    setBaseWeights(p.weights);
    setAiMeta(meta);
    setSaved(null);
    setSaveError(null);
  }

  // Suggest a profile ID from the display name until the user types their own.
  useEffect(() => {
    if (proposal && !nameTouched) setProfileName(slugify(proposal.name));
  }, [proposal, nameTouched]);

  // Demo links: /setup?template=1 or /setup?describe=...&propose=1
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    const review = params.get("review");
    if (review && validProfileName(review)) { void loadProfile(review, true); return; }
    const d = params.get("describe");
    if (d) setDescription(d);
    if (params.get("template") === "1" && isSampleMode()) show(templateProposal(), null);
    // Deep links prefill the description; the seller must provide their company before generation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  async function propose(desc: string, tweakText: string) {
    if (!companyOk) return;
    setError(null);
    setProposing(Date.now());
    // Remember what you sell in this browser, so outreach emails can explain why you are writing (see components/engage.tsx).
    try {
      window.localStorage.setItem("aria:seller", desc.trim().slice(0, 800));
    } catch {
      /* storage blocked: fine */
    }
    const r = await api<ProposeResponse>("/api/icp/propose", {
      method: "POST",
      body: { description: desc, level, tweak: tweakText || undefined, previous: tweakText ? proposal : undefined },
    });
    setProposing(null);
    if (!r.ok) return setError(r.error);
    show(r.data.proposal, r.data.ai);
    if (tweakText && !r.data.proposal.reviewedIcp?.intent) setTweak("");
  }

  async function loadProfile(name: string, review = false) {
    setBusyProfile(name);
    setListError(null);
    const r = await api<ProfileDetail>(`/api/icp/profiles/${encodeURIComponent(name)}`);
    setBusyProfile(null);
    if (!r.ok) return setListError(r.error);
    // Never carry a different profile's sender identity into this one.
    setSellerCompany(r.data.icp.seller_company ?? "");
    const isDefault = RESERVED_PROFILE_NAMES.includes(name);
    const p = isDefault ? { ...icpToProposal(r.data.icp, "template", TEMPLATE_NOTES), summary: TEMPLATE_SUMMARY } : icpToProposal(r.data.icp, "profile");
    if ((review || !isSampleMode()) && !p.reviewedIcp?.coverage) {
      setProposal(null);
      setDescription(r.data.icp.description ?? "");
      setSaved(null);
    } else show(p, null);
    if (p.reviewedIcp?.intent && (p.reviewedIcp.coverage || !r.data.icp.description)) setDescription(p.reviewedIcp.description ?? (p.reviewedIcp.intent.offer + ". We sell to " + p.reviewedIcp.intent.buyer));
    setNameTouched(!isDefault);
    setProfileName(isDefault ? slugify(p.name) : name);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteProfile(name: string) {
    if (!window.confirm(`Delete the saved profile "${name}"? This can't be undone.`)) return;
    setBusyProfile(name);
    setListError(null);
    const r = await api(`/api/icp/profiles/${encodeURIComponent(name)}`, { method: "DELETE" });
    setBusyProfile(null);
    if (!r.ok) return setListError(r.error);
    void profiles.reload();
  }

  async function save() {
    if (!proposal || !companyOk) return;
    setSaving(true);
    setSaveError(null);
    const r = await api<SaveProfileResponse>(`/api/icp/profiles/${encodeURIComponent(profileName)}`, { method: "PUT", body: { icp: { ...proposalToIcp(proposal), seller_company: sellerCompany.trim() } } });
    setSaving(false);
    if (!r.ok) return setSaveError(r.error);
    setSaved(r.data);
    // Remember it so Find companies / Research preselect it (fallback when the API sends no saved time).
    rememberSavedProfile(r.data.name);
    void profiles.reload();
  }

  const step = saved ? 3 : proposal ? 2 : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        art="index-cards" working={Boolean(proposing)}
        title="Customer profiles"
        description="Define the buyers you want ARIA to find."
      />
      <div className="workspace-paper space-y-6">
        <Stepper step={step} canReview={Boolean(proposal && !proposing)} />

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* 1. Tell us about your business */}
            <Card id="profile-business">
              <CardHeader>
                <CardTitle>Describe your business</CardTitle>
                <CardDescription>{params.get("review") ? "Review the original description of what you sell and who buys. Save the new criteria under the existing profile ID." : "Describe what you sell and who buys it."}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Label htmlFor="seller-company">Your company name</Label>
                <Input id="seller-company" required maxLength={100} value={sellerCompany} placeholder="Your company" onChange={event => { setSellerCompany(event.target.value); setSaved(null); }} />
                <p className="text-xs text-zinc-500">Used to sign your outreach emails.</p>
                <Textarea rows={4} maxLength={DESC_MAX} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={EXAMPLE} aria-label="Describe your business" />
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="mr-1 text-zinc-500">Match preference</span>
                  {[{ id: undefined, label: "Default", hint: "Let ARIA decide" }, ...LEVELS].map((l) => (
                    <button
                      key={l.label}
                      type="button"
                      title={l.hint}
                      aria-pressed={level === l.id}
                      onClick={() => setLevel(l.id as Level | undefined)}
                      className={cn("rounded-md px-2 py-1 ring-1 ring-inset", level === l.id ? "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40" : "text-zinc-400 ring-zinc-700 hover:text-zinc-200")}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setDescription(EXAMPLE)} className="text-xs text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline">
                      Use an example
                    </button>
                    <span className={cn("font-mono text-[11px] tabular-nums", description.trim().length && description.trim().length < DESC_MIN ? "text-amber-300" : "text-zinc-600")}>
                      {description.trim().length}/{DESC_MAX}{description.trim().length && description.trim().length < DESC_MIN ? ` · at least ${DESC_MIN}` : ""}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => propose(description, "")} disabled={!companyOk || !!proposing || description.trim().length < DESC_MIN || description.length > DESC_MAX}>
                      <Sparkles className="h-4 w-4" />
                      Draft customer profile
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {proposing ? <LoadingState steps={PROPOSE_STEPS} startedAt={proposing} stepMs={7000} /> : null}
            {error ? <ErrorState error={error} title={error.error === "ICP_DRAFT_INVALID" ? "The AI's draft didn't pass the profile checks" : undefined} onRetry={() => propose(description, "")} /> : null}

            {proposal && !proposing ? (
              <>
                {/* 2. Proposal (read-only weights) + plain-English tweaks */}
                {proposal.reviewedIcp?.intent ? (
                  <Card id="profile-review"><CardHeader><CardTitle>{proposal.name}</CardTitle></CardHeader><CardContent className="space-y-4">
                    <p><strong>Your offer</strong> · {proposal.reviewedIcp.intent.offer}</p>
                    <p><strong>Buyer</strong> · {proposal.reviewedIcp.intent.buyer}</p>
                    {/* Show only the requirements this seller actually supplied. */}
                    {!!proposal.reviewedIcp.intent.stages.length && <p>Funding rounds · {proposal.reviewedIcp.intent.stages.join(", ")}</p>}
                    {!!proposal.reviewedIcp.intent.industries.length && <p>Industries · {proposal.reviewedIcp.intent.industries.join(", ")}</p>}
                    {!!proposal.reviewedIcp.intent.countries.length && <p>Countries · {proposal.reviewedIcp.intent.countries.join(", ")}</p>}
                    {proposal.reviewedIcp.intent.minEmployees != null && <p>Minimum employees · {proposal.reviewedIcp.intent.minEmployees}</p>}
                    {proposal.reviewedIcp.intent.maxEmployees != null && <p>Maximum employees · {proposal.reviewedIcp.intent.maxEmployees}</p>}
                    {!!proposal.reviewedIcp.intent.other.length && <p>Requires additional research · {proposal.reviewedIcp.intent.other.join("; ")}</p>}
                    {!!proposal.reviewedIcp.intent.signals.length && <p>Optional buying signals · {proposal.reviewedIcp.intent.signals.join(", ")}</p>}
                    {/* Show what will be scored and why, using this draft's actual criteria. */}
                    <details><summary>Scoring criteria and buyer pain points</summary>
                      <ul>{proposal.reviewedIcp.criteria.map(c => <li key={c.id}>{c.label || c.id} · {c.weight} points{c.reason && ` · ${c.reason}`}</li>)}</ul>
                      {!!proposal.reviewedIcp.pain_points?.length && <><strong>Buyer pain points</strong><ul>{proposal.reviewedIcp.pain_points.map((pain,i) => <li key={i}>{pain}</li>)}</ul></>}
                    </details>
                    <Label htmlFor="buyer-edit">Revise the buyer description</Label>
                    <Textarea id="buyer-edit" value={tweak} onChange={e => setTweak(e.target.value)} placeholder={proposal.reviewedIcp.intent.buyer} />
                    <Button disabled={!companyOk || !!proposing || !tweak.trim() || tweak.trim() === proposal.reviewedIcp.intent.buyer} onClick={() => propose(description || JSON.stringify(proposal.reviewedIcp?.intent), tweak)}>Update profile preview</Button>
                  </CardContent></Card>
                ) : <ProposalCard proposal={proposal} aiMeta={aiMeta} tweak={tweak} setTweak={setTweak} onTweak={() => propose(description, tweak)} />}
                {!proposal.reviewedIcp?.intent && <Advanced open={advancedOpen} setOpen={setAdvancedOpen} proposal={proposal} setProposal={setProposal} baseWeights={baseWeights ?? proposal.weights} />}
                {/* 3. Confirm */}
                <ConfirmCard
                  companyOk={companyOk}
                  proposal={proposal}
                  setProposal={setProposal}
                  profileName={profileName}
                  setProfileName={(v) => { setNameTouched(true); setProfileName(v); }}
                  saving={saving}
                  saveError={saveError}
                  saved={saved}
                  onSave={save}
                />
              </>
            ) : null}
          </div>

          <div className="space-y-6">
            <ProfilesCard profiles={profiles} busy={busyProfile} error={listError} onLoad={loadProfile} onDelete={deleteProfile} />
            <details className="studio-note"><summary>How scoring works</summary>
              <p>You approve the profile. Fixed rules score companies out of 100. Missing data earns zero points.</p>
              <p>Tier A starts at 80, B at 60, and C at 40.</p>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stepper({ step, canReview }: { step: number; canReview: boolean }) {
  const steps = [{ label: "Business", id: "profile-business" }, { label: "Review", id: "profile-review" }, { label: "Save", id: "profile-save" }];
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs">
      {steps.map((s, i) => {
        const n = i + 1;
        const done = n < step;
        const active = n === step;
        return (
          <li key={s.id} aria-current={active ? "step" : undefined} className="flex items-center gap-2">
            <span className={cn("grid h-5 w-5 place-items-center rounded-full text-[10px] font-semibold", done ? "bg-emerald-500/20 text-emerald-300" : active ? "bg-indigo-500 text-white" : "bg-zinc-800 text-zinc-500")}>
              {done ? <Check className="h-3 w-3" /> : n}
            </span>
            {n === 1 || canReview ? <a href={`#${s.id}`} className="step-link">{s.label}</a> : <span className="text-zinc-500">{s.label}</span>}
            {n < steps.length ? <span className="mx-1 h-px w-6 bg-zinc-800" /> : null}
          </li>
        );
      })}
    </ol>
  );
}

// Label shown before each weight's reason. Template reasons are never called AI reasons.
function reasonLabel(p: Proposal, id: CriterionId) {
  if (p.edited?.includes(id)) return { text: "Set manually", tone: "bg-zinc-700/60 text-zinc-200" };
  if (p.source === "ai") return { text: "AI reason", tone: "bg-indigo-500/15 text-indigo-300" };
  if (p.source === "template") return { text: "Template note", tone: "bg-amber-500/10 text-amber-300" };
  return { text: "Saved profile", tone: "bg-zinc-800 text-zinc-300" };
}

function SourceBadge({ p, aiMeta }: { p: Proposal; aiMeta: ProposeResponse["ai"] | null }) {
  if (p.source === "ai") return <Badge variant="accent"><Sparkles className="h-3 w-3" />AI proposal</Badge>;
  if (p.source === "template") return <Badge variant="outline">Starter template</Badge>;
  return <Badge variant="outline">Loaded from saved profile</Badge>;
}

function ChipList({ items, max = 8, empty = "None" }: { items: string[]; max?: number; empty?: string }) {
  if (!items.length) return <span className="text-xs text-zinc-500">{empty}</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.slice(0, max).map((i) => <span key={i} className="rounded bg-zinc-800/80 px-1.5 py-0.5 text-[11px] text-zinc-300">{i}</span>)}
      {items.length > max ? <span className="px-1 text-[11px] text-zinc-500">+{items.length - max} more</span> : null}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-3">
      <p className="mb-1.5 text-[11px] font-medium text-zinc-500">{label}</p>
      {children}
    </div>
  );
}

function ProposalCard({ proposal, aiMeta, tweak, setTweak, onTweak }: { proposal: Proposal; aiMeta: ProposeResponse["ai"] | null; tweak: string; setTweak: (v: string) => void; onTweak: () => void }) {
  const maxW = Math.max(1, ...CRITERIA.map((c) => proposal.weights[c.id]));
  const total = weightTotal(proposal.weights);
  return (
    <Card id="profile-review">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge p={proposal} aiMeta={aiMeta} />
        </div>
        <CardTitle className="mt-2 text-lg">{proposal.name}</CardTitle>
        {proposal.summary ? <CardDescription>{proposal.summary}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-6">
        {proposal.notice ? <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-sm text-amber-200">{proposal.notice}</div> : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Fact label="High-fit industries"><ChipList items={proposal.industriesHigh} /></Fact>
          <Fact label="Partial-fit industries"><ChipList items={proposal.industriesPartial} /></Fact>
          <Fact label="Regions (HQ)"><ChipList items={proposal.regions.map((k) => REGIONS[k].label)} empty="US & Canada, UK & Ireland, EU (default)" /></Fact>
          <Fact label="Enterprise SaaS they run"><ChipList items={proposal.techKeywords} max={6} /></Fact>
          <Fact label="Company size">
            <p className="text-sm text-zinc-200">{describeTarget("employees", proposal.minEmployees, proposal.maxEmployees)}</p>
          </Fact>
          <Fact label="Revenue">
            <p className="text-sm text-zinc-200">{describeTarget("revenue", proposal.minRevenueUsd, proposal.maxRevenueUsd)}</p>
          </Fact>
          <Fact label="Funding">
            <p className="text-sm text-zinc-200">{describeTarget("funding", proposal.minFundingUsd ?? 0, proposal.maxFundingUsd)}</p>
          </Fact>
          <Fact label="Company type"><ChipList items={proposal.companyTypes ?? []} empty="Not weighted" /></Fact>
        </div>

        {proposal.painPoints?.length ? (
          <div>
            <h3 className="mb-2 text-sm font-medium text-zinc-200">
              Buyer pain points
              {proposal.source === "profile" ? <span className="ml-2 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">Saved profile</span> : null}
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-zinc-400">
              {proposal.painPoints.map((pp) => <li key={pp}>{pp}</li>)}
            </ul>
          </div>
        ) : null}

        <details className="studio-note"><summary>Scoring weights · {total}/100</summary>
          <div className="sr-only">
            <span className={cn("font-mono text-xs", total === 100 ? "text-zinc-500" : "text-red-300")}>total {total}/100</span>
          </div>
          <ul className="space-y-4">
            {CRITERIA.map((c) => {
              const w = proposal.weights[c.id];
              const label = reasonLabel(proposal, c.id);
              return (
                <li key={c.id}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-zinc-200">{c.short}</span>
                    <span className="font-mono text-xs tabular-nums text-zinc-400">{w === 0 ? NOT_WEIGHTED_LABEL : `${w} pts`}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-zinc-800">
                    <ScoreFill percent={maxW > 0 ? (w / maxW) * 100 : 0} className="bg-indigo-500" />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                    <span className={cn("mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium", label.tone)}>{label.text}</span>
                    {proposal.reasons[c.id]}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 flex gap-2 text-xs text-zinc-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {WEIGHTS_NOTE}
          </p>
        </details>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
          <Label htmlFor="tweak">Refine in plain English</Label>
          <div className="mt-2 flex gap-2">
            <Input
              id="tweak"
              value={tweak}
              maxLength={300}
              onChange={(e) => setTweak(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && tweak.trim()) onTweak(); }}
              placeholder='e.g. "Focus more on healthcare, add APAC, ignore tech stack"'
            />
            <Button onClick={onTweak} disabled={!tweak.trim()}>
              <WandSparkles className="h-4 w-4" />
              Re-propose
            </Button>
          </div>
          <p className="mt-1.5 text-[11px] text-zinc-500">Your change is sent to the AI with the original description and the AI drafts a new proposal.</p>
        </div>
      </CardContent>
    </Card>
  );
}

// A comma-separated list editor that only commits on blur, so typing commas is easy.
function ListField({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  useEffect(() => {
    setText(value.join(", "));
  }, [value]);
  return (
    <div>
      <Label>{label}</Label>
      <Textarea
        rows={3}
        className="mt-1.5 text-xs"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onChange(text.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))}
      />
    </div>
  );
}

function Advanced({ open, setOpen, proposal, setProposal, baseWeights }: { open: boolean; setOpen: (v: boolean) => void; proposal: Proposal; setProposal: Dispatch<SetStateAction<Proposal | null>>; baseWeights: Weights }) {
  const total = weightTotal(proposal.weights);
  const update = (patch: Partial<Proposal>) => setProposal((p) => (p ? { ...p, ...patch } : p));
  const setWeight = (id: CriterionId, v: number) =>
    setProposal((p) => (p ? { ...p, weights: { ...p.weights, [id]: v }, edited: Array.from(new Set([...(p.edited ?? []), id])) } : p));
  const toggleRegion = (k: (typeof REGION_KEYS)[number]) =>
    update({ regions: proposal.regions.includes(k) ? proposal.regions.filter((r) => r !== k) : [...proposal.regions, k] });

  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-200" aria-expanded={open}>
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        Advanced: view or edit scoring weights
      </button>
      {open ? (
        <Card className="mt-3">
          <CardHeader>
            <CardTitle>Scoring weights (for sales ops)</CardTitle>
            <CardDescription>A weight is the most points that criterion can add. Weights must total exactly 100.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-4">
              {CRITERIA.map((c) => (
                <div key={c.id}>
                  <div className="flex items-center justify-between text-sm">
                    <label htmlFor={`w-${c.id}`} className="text-zinc-300">{c.label}</label>
                    <span className="font-mono text-xs tabular-nums text-zinc-200">{proposal.weights[c.id] === 0 ? NOT_WEIGHTED_LABEL : proposal.weights[c.id]}</span>
                  </div>
                  <input id={`w-${c.id}`} type="range" min={0} max={100} step={1} value={proposal.weights[c.id]} onChange={(e) => setWeight(c.id, Number(e.target.value))} className="mt-2 w-full" />
                </div>
              ))}
            </div>

            <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm", total === 100 ? "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-200" : "border-red-500/30 bg-red-500/[0.06] text-red-200")}>
              <span>
                Total <b className="font-mono">{total}</b> / 100 {total === 100 ? "· ready to save" : total > 100 ? `· remove ${total - 100}` : `· add ${100 - total}`}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={total === 100 || total === 0} onClick={() => update({ weights: normalizeWeights(proposal.weights) })}>Rebalance to 100</Button>
                <Button size="sm" variant="ghost" onClick={() => update({ weights: baseWeights, edited: [] })}>Reset</Button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <ListField label="High-fit industry keywords" value={proposal.industriesHigh} onChange={(v) => update({ industriesHigh: v })} />
              <ListField label="Partial-fit industry keywords" value={proposal.industriesPartial} onChange={(v) => update({ industriesPartial: v })} />
              <ListField label="Enterprise SaaS keywords" value={proposal.techKeywords} onChange={(v) => update({ techKeywords: v })} />
              <div>
                <Label>Regions (HQ country)</Label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {REGION_KEYS.map((k) => (
                    <button key={k} type="button" onClick={() => toggleRegion(k)} className={cn("rounded-md px-2 py-1 text-xs ring-1 ring-inset", proposal.regions.includes(k) ? "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40" : "text-zinc-400 ring-zinc-700 hover:text-zinc-200")}>
                      {REGIONS[k].label}
                    </button>
                  ))}
                </div>
              </div>
              <ListField label="Company types (public, private, etc.)" value={proposal.companyTypes ?? []} onChange={(v) => update({ companyTypes: v, weights: v.length && proposal.weights.company_type === 0 ? { ...proposal.weights, company_type: 5 } : proposal.weights })} />
              <div>
                <Label htmlFor="emp">Company size: full points from</Label>
                <ChoicePicker id="emp" label="Minimum employees" value={proposal.minEmployees ?? 0}
                  onChange={n => update({ minEmployees: n })}
                  options={EMPLOYEE_OPTIONS.map(n => ({ value: n, label: n ? `${fmtCount(n)}+ employees` : "Any size (partial credit)" }))} />
              </div>
              <div>
                <Label htmlFor="emp-max">Company size: up to (optional)</Label>
                <ChoicePicker id="emp-max" label="Maximum employees" value={proposal.maxEmployees ?? 0}
                  onChange={n => update({ maxEmployees: n || null })}
                  options={EMPLOYEE_OPTIONS.map(n => ({ value: n, label: n ? `under ${fmtCount(n)} employees` : "No upper limit" }))} />
              </div>
              <div>
                <Label htmlFor="rev">Revenue: full points from</Label>
                <ChoicePicker id="rev" label="Minimum revenue" value={proposal.minRevenueUsd ?? 0}
                  onChange={n => update({ minRevenueUsd: n })}
                  options={REVENUE_OPTIONS.map(n => ({ value: n, label: n ? `${fmtMoney(n)}+` : "Any revenue (partial credit)" }))} />
              </div>
              <div>
                <Label htmlFor="fund">Funding: full points from</Label>
                <ChoicePicker id="fund" label="Minimum funding" value={proposal.minFundingUsd ?? 0}
                  onChange={n => update({ minFundingUsd: n })}
                  options={FUNDING_OPTIONS.map(n => ({ value: n, label: n ? `${fmtMoney(n)}+` : "Any funding (partial credit)" }))} />
              </div>
            </div>

            <details className="group">
              <summary className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200">
                <FileJson className="h-3.5 w-3.5" />
                View the profile JSON that will be saved
              </summary>
              <pre className="mt-2 max-h-80 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-[11px] leading-relaxed text-zinc-300">
                {JSON.stringify(proposalToIcp(proposal, "(set when saved)"), null, 2)}
              </pre>
            </details>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function ConfirmCard({ proposal, setProposal, profileName, setProfileName, saving, saveError, saved, onSave, companyOk }: {
  companyOk: boolean;
  proposal: Proposal; setProposal: Dispatch<SetStateAction<Proposal | null>>; profileName: string; setProfileName: (v: string) => void;
  saving: boolean; saveError: ApiError | null; saved: SaveProfileResponse | null; onSave: () => void;
}) {
  const total = proposal.reviewedIcp?.criteria.reduce((sum, criterion) => sum + criterion.weight, 0) ?? weightTotal(proposal.weights);
  const reserved = RESERVED_PROFILE_NAMES.includes(profileName);
  const nameOk = validProfileName(profileName);
  const canSave = companyOk && nameOk && total === 100 && proposal.name.trim().length > 0;
  return (
    <Card id="profile-save">
      <CardHeader>
        <CardTitle>Confirm and save</CardTitle>
        <CardDescription>Saves this profile so Find companies and Research can score with it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="dname">Display name</Label>
            <Input id="dname" className="mt-1.5" maxLength={60} value={proposal.name} onChange={(e) => setProposal((p) => (p ? { ...p, name: e.target.value } : p))} />
          </div>
          <div>
            <Label htmlFor="pid">Profile ID</Label>
            <Input id="pid" className="mt-1.5 font-mono" maxLength={40} value={profileName} onChange={(e) => setProfileName(e.target.value.toLowerCase().replace(/\s+/g, "-"))} />
            <p className={cn("mt-1 text-[11px]", nameOk ? "text-zinc-500" : "text-red-300")}>
              {reserved ? "That ID is reserved. Pick another one." : "2-40 lower-case letters, digits or hyphens. Saving an existing ID replaces it."}
            </p>
          </div>
        </div>
        {total !== 100 ? <p className="text-xs text-red-300">Weights total {total}. Open Advanced and rebalance to 100 before saving.</p> : null}
        {saveError ? <ErrorState error={saveError} title={saveError.error === "INVALID_ICP" ? "This profile wasn't accepted" : undefined} /> : null}
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] p-3 text-sm text-emerald-200">
            <span className="flex items-center gap-2">
              <Check className="h-4 w-4" />
              Saved as <b className="font-mono">{saved.name}</b> ({saved.created ? "new profile" : "replaced"}) · version {saved.icp_version}
            </span>
            <span className="flex flex-wrap gap-2">
              <Link href={`/accounts?profile=${encodeURIComponent(saved.name)}`} className={buttonClass("outline", "sm")}>Research a company</Link>
              <Link href="/" className={buttonClass("primary", "sm")}>
                Find matching companies <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={onSave} disabled={!canSave || saving}>
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saving ? "Saving…" : "Save profile"}
            </Button>
            <span className="text-[11px] text-zinc-500">{WEIGHTS_NOTE}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ProfilesCard({ profiles, busy, error, onLoad, onDelete }: { profiles: ReturnType<typeof useProfiles>; busy: string | null; error: ApiError | null; onLoad: (n: string) => void; onDelete: (n: string) => void }) {
  const { list, error: loadError, loading, reload } = profiles;
  // Only the user's own profiles; the backend's built-in profile is hidden.
  const rows = userProfiles(list).map((p) => ({ ...p, read_only: false }));
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-2">
        <div>
          <CardTitle>Saved profiles</CardTitle>
          <CardDescription className="text-xs">{list ? `${rows.length} of ${list.max} saved` : "Your saved scoring profiles"}</CardDescription>
        </div>
        <Button size="icon" variant="ghost" onClick={() => void reload()} aria-label="Refresh profiles">
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <ErrorState error={error} compact /> : null}
        {loadError ? (
          <ErrorState error={loadError} compact />
        ) : !list ? (
          <div className="space-y-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        ) : !rows.length ? (
          <p className="py-4 text-center text-xs text-zinc-500">Your saved profiles will appear here.</p>
        ) : (
          <ul className="divide-y divide-zinc-800/60">
            {rows.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-zinc-200">{p.icp_name ?? p.name}</p>
                  <p className="truncate font-mono text-[11px] text-zinc-500">{p.name}{p.icp_version ? ` · v${p.icp_version}` : ""}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {p.read_only ? <Badge variant="outline"><Lock className="h-3 w-3" />read-only</Badge> : null}
                  <Button size="sm" variant="ghost" disabled={busy === p.name} onClick={() => onLoad(p.name)}>
                    {busy === p.name ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}Load
                  </Button>
                  {!p.read_only ? (
                    <Button size="icon" variant="ghost" disabled={busy === p.name} onClick={() => onDelete(p.name)} aria-label={`Delete ${p.name}`}>
                      <Trash2 className="h-4 w-4 text-zinc-400" />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
