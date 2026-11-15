"use client";
// Agents & governance: ARIA's tools as a governed MCP server. Any AI agent (Claude, Agentforce, Copilot...) can use them,
// but only through MuleSoft: API Manager approves every session, one gatekeeper checks every call, and agents cannot write to the CRM.
import { useState } from "react";
import { ArrowRight, Bot, CircleCheck, CircleX, Cloud, Lock, PenLine, Play, ShieldCheck, Workflow } from "lucide-react";
import { api } from "@/lib/client";
import type { ApiError } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { ErrorState } from "@/components/states";

type GateTest = {
  endpoint: string;
  attempts: { label: string; status: number; outcome: "refused" | "approved" | "error"; message: string }[];
  tools: string[];
};

// The tools agents get, in plain words.
const TOOLS = [
  { name: "account_brief", body: "Should we reach out now? Fit score + buying-signal timing + one verdict, with sources." },
  { name: "draft_outreach", body: "A grounded email. Every claim cites evidence; the DataWeave guardrail rejects invented facts." },
  { name: "icp_score", body: "Deterministic 0-100 fit score against a saved ICP, with a per-criterion breakdown." },
  { name: "buying_signals", body: "Funding, hiring and news, read by AI and verified word for word by Mule." },
  { name: "discover_companies", body: "Real companies that match a saved ICP, ranked. Budget-guarded." },
  { name: "list_icp_profiles", body: "Which saved ideal-customer profiles exist." },
];

// The path every agent request takes.
const FLOW = [
  { icon: Bot, title: "Any AI agent", body: "Claude, Agentforce, Copilot. Speaks MCP." },
  { icon: Lock, title: "API Manager", body: "Client ID Enforcement approves the session. No valid client app, no session." },
  { icon: ShieldCheck, title: "One gatekeeper", body: "Same allowlist and input checks as ARIA's own agent. Same client on every call." },
  { icon: Workflow, title: "Mule flows + DataWeave", body: "Mule holds the keys and calls Clay, web search and the AI. DataWeave does the math." },
];

export default function AgentsPage() {
  const [running, setRunning] = useState(false);
  const [res, setRes] = useState<GateTest | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);

  async function runTest() {
    setRunning(true);
    setErr(null);
    const r = await api<GateTest>("/api/agents/gate-test");
    setRunning(false);
    if (!r.ok) return setErr(r.error);
    setRes(r.data);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="MCP · API Manager · Agent-ready"
        title="Agents & governance"
        description="ARIA's tools are an MCP server running on MuleSoft. Any AI agent can use them, but only through the same governed front door: API Manager decides who connects, one gatekeeper checks every call, and agents can read and draft but never write to your CRM."
      />

      {/* How a request flows. */}
      <div className="grid gap-3 md:grid-cols-4">
        {FLOW.map(({ icon: Icon, title, body }, i) => (
          <div key={title} className="relative">
            <Card className="h-full p-4">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-500/10 text-indigo-300 ring-1 ring-inset ring-indigo-500/20">
                <Icon className="h-4 w-4" />
              </span>
              <p className="mt-3 text-sm font-medium text-zinc-100">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">{body}</p>
            </Card>
            {i < FLOW.length - 1 ? <ArrowRight className="absolute -right-3 top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 text-zinc-600 md:block" /> : null}
          </div>
        ))}
      </div>

      {/* Live proof. */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-300" />
            <CardTitle>Live governance test</CardTitle>
          </div>
          <CardDescription>Three agents try to open an MCP session on the live server right now: one with no credentials, one with a wrong secret, and the approved client app.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button onClick={runTest} disabled={running}>
            <Play className="h-4 w-4" />
            {running ? "Testing the gate…" : res ? "Run again" : "Run the gate test"}
          </Button>
          {err ? <ErrorState error={err} onRetry={runTest} /> : null}
          {res ? (
            <div className="space-y-3 animate-fade-up">
              <ul className="space-y-2">
                {res.attempts.map((a) => (
                  <li key={a.label} className={cn("flex flex-wrap items-center gap-3 rounded-lg p-3 ring-1 ring-inset", a.outcome === "approved" ? "bg-emerald-500/[0.04] ring-emerald-500/25" : a.outcome === "refused" ? "bg-zinc-950/50 ring-zinc-800" : "bg-amber-500/[0.05] ring-amber-500/30")}>
                    {a.outcome === "approved" ? <CircleCheck className="h-4 w-4 text-emerald-400" /> : <CircleX className={cn("h-4 w-4", a.outcome === "refused" ? "text-red-300" : "text-amber-300")} />}
                    <span className="text-sm text-zinc-100">{a.label}</span>
                    <Badge variant={a.outcome === "approved" ? "success" : a.outcome === "refused" ? "danger" : "warning"}>
                      {a.status || "no answer"} {a.outcome}
                    </Badge>
                    <span className="w-full text-xs text-zinc-400 md:ml-auto md:w-auto">{a.message}</span>
                  </li>
                ))}
              </ul>
              {res.tools.length ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                  <span>Tools the approved agent can see:</span>
                  {res.tools.map((t) => <code key={t} className="rounded bg-zinc-800/70 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">{t}</code>)}
                </div>
              ) : null}
              <p className="font-mono text-[11px] text-zinc-600">endpoint {res.endpoint}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Tools. */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>What agents can do</CardTitle>
            <CardDescription>The same tools ARIA&rsquo;s own AI agent uses, served by MuleSoft&rsquo;s MCP Connector.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {TOOLS.map((t) => (
              <div key={t.name} className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                <code className="font-mono text-xs text-indigo-200">{t.name}</code>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{t.body}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Rules and how to connect. */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Rules for agents</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed text-zinc-300">
              <p className="flex gap-2"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-300" />Every session is approved by API Manager (Client ID Enforcement). Every tool call must come from that session with the same client ID.</p>
              <p className="flex gap-2"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-300" />Inputs are tidied and checked by one DataWeave gatekeeper; unknown tools and bad input are refused before any credit is spent.</p>
              <p className="flex gap-2"><PenLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-300" />Agents can read and draft. Writing to Salesforce needs a person to click Approve in this app.</p>
              <p className="flex gap-2"><Cloud className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-300" />Keys for Clay, web search, the AI gateway and Salesforce live only in Mule&rsquo;s protected properties. Agents never see them.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Connect an agent</CardTitle>
              <CardDescription>Claude Code, with a client app approved in API Manager:</CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-lg bg-zinc-950/80 p-3 font-mono text-[11px] leading-relaxed text-zinc-300 ring-1 ring-inset ring-zinc-800">{`claude mcp add --transport http aria \\
  ${res?.endpoint ?? "<ARIA_URL>/mcp"} \\
  --header "client_id: <your client id>" \\
  --header "client_secret: <your secret>"`}</pre>
              <p className="mt-2 text-[11px] text-zinc-500">Without an approved client app, the session is refused (try the gate test above).</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
