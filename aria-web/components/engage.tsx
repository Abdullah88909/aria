"use client";
// Engage (0.8.0): draft a grounded email for one account, show the guardrail's checks and citations,
// let a person edit it, then "Save draft to Salesforce". The AI writes; Mule's DataWeave guardrail decides; a human approves.
import { useEffect, useState } from "react";
import { Check, CircleCheck, CircleX, Cloud, Copy, ExternalLink, RefreshCw, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { ApiError, CrmStatus, CrmSyncResponse, EvidenceItem, OutreachResponse } from "@/lib/types";
import { cn, hostOf } from "@/lib/utils";
import { Badge, Button, Input, Label, Textarea } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/states";

// Remember "what you sell" in this browser only (a convenience, not data).
const SELLER_KEY = "aria:seller";
function readSeller(): string {
  try {
    return window.localStorage.getItem(SELLER_KEY) ?? "";
  } catch {
    return "";
  }
}
function writeSeller(v: string) {
  try {
    window.localStorage.setItem(SELLER_KEY, v);
  } catch {
    /* storage blocked: fine */
  }
}

// Plain-English names for the guardrail's checks.
const CHECKS: { key: keyof OutreachResponse["guardrail"]["checks"]; label: string }[] = [
  { key: "every_claim_cited", label: "Every claim cites evidence" },
  { key: "no_invented_numbers", label: "No invented numbers" },
  { key: "no_unfilled_placeholders", label: "No fake placeholders" },
  { key: "length_ok", label: "Length in range" },
  { key: "json_layout", label: "Readable answer" },
];

// Common buyer roles to pick from (you can type any other).
const ROLES = ["Founder / CEO", "VP of Sales", "Head of Marketing", "Head of Operations", "Head of Engineering"];

const KIND_LABEL: Record<EvidenceItem["kind"], string> = { signal: "signal", fact: "company fact", pain_point: "ICP pain point" };

export function EngagePanel({ domain, profile, chatHref }: { domain: string; profile?: string | null; chatHref: string }) {
  const [persona, setPersona] = useState("");
  const [customRole, setCustomRole] = useState(false);
  const [seller, setSeller] = useState("");
  const [tone, setTone] = useState<"concise" | "warm" | "direct">("concise");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [res, setRes] = useState<OutreachResponse | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftRole, setDraftRole] = useState("");
  const [sampleReceipt, setSampleReceipt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [crm, setCrm] = useState<CrmStatus | null>(null);
  const [syncAt, setSyncAt] = useState<number | null>(null);
  const [synced, setSynced] = useState<CrmSyncResponse | null>(null);
  const [syncErr, setSyncErr] = useState<ApiError | null>(null);

  // Load the remembered seller text and whether Salesforce is connected.
  useEffect(() => {
    setSeller(readSeller());
    void api<CrmStatus>("/api/crm/status").then((r) => setCrm(r.ok ? r.data : { configured: false, connected: false }));
  }, []);

  async function draft() {
    if (startedAt || syncAt) return; // Finish the current request before starting another.
    setErr(null);
    setRes(null);
    setSynced(null);
    setSyncErr(null);
    setStartedAt(Date.now());
    setDraftRole(persona.trim());
    setSettingsOpen(false);
    writeSeller(seller);
    const r = await api<OutreachResponse>("/api/outreach/draft", {
      method: "POST",
      body: { domain, profile: profile ?? undefined, persona: persona || undefined, seller: seller || undefined, tone },
    });
    setStartedAt(null);
    // A 422 with a guardrail result is still useful to show (it explains why nothing passed).
    if (!r.ok) {
      const g = r.error as unknown as OutreachResponse;
      if (r.status === 422 && g && g.guardrail) return setRes(g);
      return setErr(r.error);
    }
    setRes(r.data);
    setSubject(r.data.draft?.subject ?? "");
    setBody(r.data.draft?.body ?? "");
  }

  async function approveAndSync() {
    setSyncErr(null);
    setSettingsOpen(false);
    setSyncAt(Date.now());
    const r = await api<CrmSyncResponse>("/api/crm/sync", { method: "POST", body: { domain, profile: profile ?? undefined, outreach: { subject, body } } });
    setSyncAt(null);
    if (!r.ok) return setSyncErr(r.error);
    setSampleReceipt(r.sample);
    setSynced(r.data);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  // An email needs to say what you offer: at least a short sentence.
  const sellerOk = seller.trim().length >= 20;
  const peopleQuery = new URLSearchParams(chatHref.split("?")[1]);
  peopleQuery.set("q", "Find a person who currently works as " + persona + " at " + domain + ". Check Apollo for this role and show the source.");
  const evidenceById = new Map((res?.evidence ?? []).map((e) => [e.id, e]));

  return (
    <div className="brief-composer">
      <div className="space-y-5">
        {res && <div className="draft-toolbar"><h3>{synced ? "Saved draft" : res.ok ? "Review email" : "Review draft settings"}</h3><button type="button" disabled={Boolean(syncAt)} className="draft-settings" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(!settingsOpen)}>{settingsOpen ? "Close settings" : "Draft settings"}</button></div>}
        {!startedAt && (!res || settingsOpen) && <div className="draft-form">
        <p className="brief-context">Drafts use a fresh account check. Review the cited evidence before sending.</p>
        <div className="compose-field">
          <Label htmlFor="seller">What you sell</Label>
          <Textarea id="seller" rows={2} placeholder="Describe what you offer and who it helps." value={seller} maxLength={800} onChange={event => setSeller(event.target.value)} aria-describedby={!sellerOk ? "seller-hint" : undefined} />
          {!sellerOk && <small id="seller-hint">Use at least 20 characters.</small>}
        </div>
        <div className="compose-options">
          <div className="compose-field">
            <Label htmlFor="buyer-role">Recipient role</Label>
            <select id="buyer-role" value={customRole ? "custom" : persona} onChange={event => {
              const custom = event.target.value === "custom";
              setCustomRole(custom);
              setPersona(custom ? "" : event.target.value);
            }}>
              <option value="">Choose a role</option>
              {ROLES.map(role => <option key={role}>{role}</option>)}
              <option value="custom">Other role…</option>
            </select>
            {persona.trim().length >= 2 && <Link className="underline" href={"/chat?" + peopleQuery}>Find this person in Apollo</Link>}
            {customRole && <Input aria-label="Custom recipient role" placeholder="Enter a role" value={persona} maxLength={80} onChange={event => setPersona(event.target.value)} />}
          </div>
          <fieldset className="compose-field">
            <legend>Tone</legend>
            <div className="compose-tones">
              {(["concise", "warm", "direct"] as const).map(option => <button key={option} type="button" aria-pressed={tone === option} onClick={() => setTone(option)}>{option}</button>)}
            </div>
          </fieldset>
        </div>
        <button className="brief-button ink" type="button" onClick={draft} disabled={Boolean(startedAt || syncAt) || !sellerOk || !persona.trim()}>
          <Sparkles size={16} />{startedAt ? "Drafting…" : res ? "Draft again" : "Draft email"}
        </button>
        </div>}
        {startedAt ? (
          <LoadingState
            steps={["Preparing your email draft…"]}
            startedAt={startedAt}
            stepMs={7000}
          />
        ) : null}
        {err ? <ErrorState error={err} onRetry={draft} /> : null}

        {res ? (
          <div className="space-y-5 animate-fade-up">
            {/* The guardrail's verdict, check by check. */}
            <details className="draft-checks" open={!res.ok}>
              <summary>
                <ShieldCheck className={cn("h-4 w-4", res.ok ? "text-emerald-300" : "text-amber-300")} />
                <span className="text-sm font-medium text-zinc-100">{res.ok ? "Original draft passed evidence checks" : "Draft failed evidence checks"}</span>
                <span className="text-[11px] text-zinc-500">
                  {res.guardrail.attempts > 1 ? `after ${res.guardrail.attempts} tries` : ""}
                </span>
              </summary>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                {CHECKS.map((c) => {
                  const pass = res.guardrail.checks?.[c.key];
                  return (
                    <span key={c.key} className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                      {pass ? <CircleCheck className="h-3.5 w-3.5 text-emerald-400" /> : <CircleX className="h-3.5 w-3.5 text-amber-300" />}
                      {c.label}
                    </span>
                  );
                })}
              </div>
              {!res.ok && res.guardrail.errors.length ? (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-amber-200/90">
                  {res.guardrail.errors.map((e) => <li key={e}>{e}</li>)}
                </ul>
              ) : null}
              {!res.ok ? (
                <p className="mt-3 text-xs text-zinc-400">Update your offer or try drafting again.</p>
              ) : null}
            </details>

            {res.ok && res.draft ? (
              <div className="draft-review">
                {/* The editable draft. */}
                <div className="mail-sheet">
                  <p className="text-xs text-zinc-400">
                    To: <span className="text-zinc-100">{draftRole || "the chosen role"}</span> at <span className="text-zinc-100">{res.company ?? domain}</span>
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="subject">Subject</Label>
                    <Input id="subject" readOnly={Boolean(syncAt || synced)} value={subject} onChange={(e) => setSubject(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="body">Email body</Label>
                    <Textarea id="body" readOnly={Boolean(syncAt || synced)} rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={copy}>
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy email"}
                    </Button>
                    {!synced && <Button size="sm" onClick={approveAndSync} disabled={Boolean(syncAt) || !subject.trim() || !body.trim() || Boolean(synced)}>
                      <Cloud className="h-3.5 w-3.5" />
                      {syncAt ? "Logging…" : "Save draft to Salesforce"}
                    </Button>}
                    {crm && !crm.connected ? (
                      <span className="self-center text-[11px] text-zinc-500">{crm.configured ? "Salesforce login is failing." : "Salesforce isn't connected yet."}</span>
                    ) : !synced && crm?.org_name ? (
                      <span className="self-center text-[11px] text-zinc-500">{crm.org_name}</span>
                    ) : null}
                  </div>
                  {syncErr ? <ErrorState error={syncErr} onRetry={approveAndSync} /> : null}
                  {synced ? (
                    <div className="crm-receipt" role="status">
                      <strong><CircleCheck size={17} />{sampleReceipt ? "Logged in the demo" : "Logged to Salesforce"}</strong>
                      <p>Account {synced.account.action === "create" ? "created" : "updated"} · {synced.account.rating} rating · Follow-up task saved</p>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs">
                        <a href={synced.account.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200">
                          Choose contact and review in Salesforce <ExternalLink className="h-3 w-3" />
                        </a>
                        {synced.task.url ? (
                          <a href={synced.task.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200">
                            Open Task <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                        {synced.account.duplicates_found > 1 ? <span className="text-amber-300">{synced.account.duplicates_found} Accounts share this website; the newest was used.</span> : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Why each claim is allowed: the evidence behind it. */}
                <details className="draft-citations lg:col-span-2">
                  <summary>Draft evidence and suggested roles</summary>
                  <div>
                    <p className="text-xs font-medium text-zinc-300">Citations</p>
                    <ul className="mt-2 space-y-2.5">
                      {res.citations.map((c) => (
                        <li key={c.claim} className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5">
                          <p className="text-xs text-zinc-200">{c.claim}</p>
                          <div className="mt-1.5 space-y-1">
                            {c.evidence.map((e) => (
                              <p key={e.id} className="text-[11px] leading-relaxed text-zinc-500">
                                <Badge variant="outline" className="mr-1.5 font-mono">{e.id}</Badge>
                                <span className="text-zinc-400">{KIND_LABEL[e.kind] ?? e.kind}:</span> {e.text}
                                {e.source_url ? (
                                  <a href={e.source_url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-indigo-300 hover:text-indigo-200">
                                    {hostOf(e.source_url)}
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </a>
                                ) : null}
                              </p>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {res.roles_to_target.length ? (
                    <div>
                      <p className="text-xs font-medium text-zinc-300">Suggested roles</p>
                      <ul className="mt-2 space-y-2">
                        {res.roles_to_target.map((r) => (
                          <li key={r.role} className="flex gap-2 text-xs">
                            <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                            <span>
                              <span className="text-zinc-100">{r.role}</span>
                              <span className="text-zinc-500"> · {r.why}</span>
                              {r.evidence.length ? <span className="ml-1 font-mono text-[10px] text-zinc-600">[{r.evidence.filter((id) => evidenceById.has(id)).join(", ")}]</span> : null}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[11px] text-zinc-600">Role suggestions are based on your customer profile.</p>
                    </div>
                  ) : null}
                </details>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
              {!res.ok ? (
                <button type="button" onClick={draft} className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200">
                  <RefreshCw className="h-3 w-3" /> Try again
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
