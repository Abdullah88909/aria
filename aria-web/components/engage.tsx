"use client";
// Engage (0.8.0): draft a grounded email for one account, show the guardrail's checks and citations,
// let a person edit it, then "Approve & log to Salesforce". The AI writes; Mule's DataWeave guardrail decides; a human approves.
import { useEffect, useState } from "react";
import { Check, CircleCheck, CircleX, Cloud, Copy, ExternalLink, Mail, RefreshCw, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { api } from "@/lib/client";
import type { ApiError, CrmStatus, CrmSyncResponse, EvidenceItem, OutreachResponse } from "@/lib/types";
import { cn, hostOf } from "@/lib/utils";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Textarea } from "@/components/ui";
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

export function EngagePanel({ domain, profile }: { domain: string; profile?: string | null }) {
  const [persona, setPersona] = useState("");
  const [seller, setSeller] = useState("");
  const [tone, setTone] = useState<"concise" | "warm" | "direct">("concise");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [res, setRes] = useState<OutreachResponse | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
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
    setErr(null);
    setRes(null);
    setSynced(null);
    setSyncErr(null);
    setStartedAt(Date.now());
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
    setSyncAt(Date.now());
    const r = await api<CrmSyncResponse>("/api/crm/sync", { method: "POST", body: { domain, profile: profile ?? undefined, outreach: { subject, body } } });
    setSyncAt(null);
    if (!r.ok) return setSyncErr(r.error);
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
  const evidenceById = new Map((res?.evidence ?? []).map((e) => [e.id, e]));

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-indigo-300" />
          <CardTitle>Engage: grounded outreach</CardTitle>
          <Badge variant="accent">AI writes · Mule checks · you approve</Badge>
        </div>
        <CardDescription>
          Mule hands the AI numbered evidence (signals, company facts, your ICP&rsquo;s pain points). The AI writes the email and must cite evidence for every claim. A
          DataWeave guardrail rejects uncited claims and invented numbers before you ever see it. Nothing is sent.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="seller">What you sell (taken from your Setup description; edit freely)</Label>
          <Textarea id="seller" rows={2} placeholder="e.g. We help mid-market SaaS teams cut onboarding time in half." value={seller} maxLength={800} onChange={(e) => setSeller(e.target.value)} />
          {!sellerOk ? <p className="text-[11px] text-amber-300">Needed: without it the email can&rsquo;t say why you&rsquo;re writing.</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="persona">Who is this email to? (their role)</Label>
          <div className="flex flex-wrap items-center gap-1.5">
            {ROLES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setPersona(r)}
                className={cn("rounded-md px-2.5 py-1 text-xs ring-1 ring-inset transition-colors", persona === r ? "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40" : "text-zinc-400 ring-zinc-700 hover:text-zinc-200")}
              >
                {r}
              </button>
            ))}
            <Input id="persona" className="h-8 w-56 text-xs" placeholder="or type a role" value={persona} maxLength={80} onChange={(e) => setPersona(e.target.value)} />
          </div>
          {!persona.trim() ? <p className="text-[11px] text-amber-300">Pick who you&rsquo;re writing to, so the email speaks to what they own.</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["concise", "warm", "direct"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTone(t)}
              className={cn("rounded-md px-2.5 py-1 text-xs capitalize ring-1 ring-inset transition-colors", tone === t ? "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40" : "text-zinc-400 ring-zinc-700 hover:text-zinc-200")}
            >
              {t}
            </button>
          ))}
          <Button className="ml-auto" onClick={draft} disabled={Boolean(startedAt) || !sellerOk || !persona.trim()}>
            <Sparkles className="h-4 w-4" />
            {res ? "Draft again" : "Draft email"}
          </Button>
        </div>

        {startedAt ? (
          <LoadingState
            steps={["Building the account brief (fit + timing)…", "Collecting numbered evidence…", "AI is drafting…", "Guardrail is checking every claim…"]}
            startedAt={startedAt}
            stepMs={7000}
          />
        ) : null}
        {err ? <ErrorState error={err} onRetry={draft} /> : null}

        {res ? (
          <div className="space-y-5 animate-fade-up">
            {/* The guardrail's verdict, check by check. */}
            <div className={cn("rounded-xl p-4 ring-1 ring-inset", res.ok ? "bg-emerald-500/[0.04] ring-emerald-500/25" : "bg-amber-500/[0.05] ring-amber-500/30")}>
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className={cn("h-4 w-4", res.ok ? "text-emerald-300" : "text-amber-300")} />
                <p className="text-sm font-medium text-zinc-100">{res.ok ? "Passed the DataWeave guardrail" : "No draft passed the guardrail"}</p>
                <span className="text-[11px] text-zinc-500">
                  {res.guardrail.attempts > 1 ? `after ${res.guardrail.attempts} tries (the AI was told what to fix)` : "first try"}
                </span>
              </div>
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
                <p className="mt-3 text-xs text-zinc-400">ARIA shows nothing rather than an email it can&rsquo;t back up. Try again, or add what you sell so the AI has more to work with.</p>
              ) : null}
            </div>

            {res.ok && res.draft ? (
              <div className="grid gap-5 lg:grid-cols-5">
                {/* The editable draft. */}
                <div className="space-y-3 lg:col-span-3">
                  <p className="text-xs text-zinc-400">
                    To: <span className="text-zinc-100">{persona || "the chosen role"}</span> at <span className="text-zinc-100">{res.company ?? domain}</span>
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="subject">Subject</Label>
                    <Input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="body">Email (edit freely; {"{{first_name}}"} and {"{{sender_name}}"} are filled in by your email tool)</Label>
                    <Textarea id="body" rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={copy}>
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy email"}
                    </Button>
                    <Button size="sm" onClick={approveAndSync} disabled={Boolean(syncAt) || !subject.trim() || !body.trim() || Boolean(synced)}>
                      <Cloud className="h-3.5 w-3.5" />
                      {synced ? "Logged to Salesforce" : syncAt ? "Logging…" : "Approve & log to Salesforce"}
                    </Button>
                    {crm && !crm.connected ? (
                      <span className="self-center text-[11px] text-zinc-500">{crm.configured ? "Salesforce login is failing." : "Salesforce isn't connected yet."}</span>
                    ) : crm?.org_name ? (
                      <span className="self-center text-[11px] text-zinc-500">Org: {crm.org_name}</span>
                    ) : null}
                  </div>
                  {syncErr ? <ErrorState error={syncErr} onRetry={approveAndSync} /> : null}
                  {synced ? (
                    <div className="rounded-xl bg-emerald-500/[0.05] p-4 text-sm ring-1 ring-inset ring-emerald-500/25">
                      <p className="font-medium text-emerald-100">
                        {synced.account.action === "create" ? "New Account created" : "Existing Account updated"} with Rating <b>{synced.account.rating}</b>, plus a
                        follow-up Task holding this email and the evidence.
                      </p>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs">
                        <a href={synced.account.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200">
                          Open Account <ExternalLink className="h-3 w-3" />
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
                <div className="space-y-4 lg:col-span-2">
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
                      <p className="text-xs font-medium text-zinc-300">Who to contact (AI suggestion from your ICP&rsquo;s pain points)</p>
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
                      <p className="mt-2 text-[11px] text-zinc-600">Roles only. ARIA never guesses names or email addresses.</p>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
              {res.model ? <span>model {res.model}</span> : null}
              {res.correlation_id ? <span className="font-mono">correlation {res.correlation_id}</span> : null}
              {!res.ok ? (
                <button type="button" onClick={draft} className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200">
                  <RefreshCw className="h-3 w-3" /> Try again
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
