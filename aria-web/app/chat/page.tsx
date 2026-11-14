"use client";
// AI chat: ask ARIA anything. Answers come from the Mule /api/v1/ask agent, which picks tools
// (web search, company research, ICP score, signals) and cites sources.
// Note: the API keeps no chat history, so each question is answered on its own.
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Building2, Check, Copy, ExternalLink, Globe, Info, LoaderCircle, Radio, SendHorizontal, Target, Wrench } from "lucide-react";
import { api } from "@/lib/client";
import type { ApiError, AskResponse } from "@/lib/types";
import { cn, hostOf } from "@/lib/utils";
import { Badge, Button, Card, Textarea } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { ErrorState, useElapsed } from "@/components/states";
import { Markdown } from "@/components/markdown";

const MAX = 2000;
const SUGGESTIONS = [
  "Is stripe.com a good fit for my profile? Score it and explain.",
  "What buying signals does snowflake.com show right now?",
  "Compare target.com and hubspot.com as prospects.",
  "Which enterprise SaaS does unitedhealthgroup.com run?",
];
const TOOL_ICON: Record<string, typeof Wrench> = { web_search: Globe, company_research: Building2, icp_score: Target, signals: Radio, buying_signals: Radio };

type Msg = { id: number; role: "user"; text: string } | { id: number; role: "assistant"; data: AskResponse; sample: boolean } | { id: number; role: "error"; error: ApiError; question: string };

export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <Chat />
    </Suspense>
  );
}

function Chat() {
  const params = useSearchParams();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [pendingAt, setPendingAt] = useState<number | null>(null);
  const elapsed = useElapsed(pendingAt);
  const bottom = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const started = useRef(false);

  // /chat?q=... prefills the box; &send=1 also sends it.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = params.get("q");
    if (!q) return;
    if (params.get("send") === "1") void send(q.slice(0, MAX));
    else setText(q.slice(0, MAX));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    // Keep the newest message in view. (Braces matter: newer browsers return a Promise here.)
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, pendingAt]);

  async function send(q: string) {
    const question = q.trim();
    if (!question || pendingAt) return;
    setText("");
    setMsgs((m) => [...m, { id: ++seq.current, role: "user", text: question }]);
    setPendingAt(Date.now());
    const r = await api<AskResponse>("/api/ask", { method: "POST", body: { question } });
    setPendingAt(null);
    setMsgs((m) => [...m, r.ok ? { id: ++seq.current, role: "assistant", data: r.data, sample: r.sample } : { id: ++seq.current, role: "error", error: r.error, question }]);
  }

  return (
    <div className="flex min-h-[calc(100vh-10rem)] flex-col gap-6">
      <PageHeader eyebrow="AI chat" title="Ask ARIA" description="Ask about any company. The agent uses tools (web search, Clay company data, ICP score, buying signals) and shows exactly what it ran." />

      <div className="flex-1 space-y-5">
        {!msgs.length && !pendingAt ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => send(s)} className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 text-left text-sm text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100">
                {s}
              </button>
            ))}
          </div>
        ) : null}

        {msgs.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex animate-fade-up justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-indigo-500/15 px-4 py-2.5 text-sm text-zinc-100 ring-1 ring-inset ring-indigo-500/25">{m.text}</div>
            </div>
          ) : m.role === "error" ? (
            <ErrorState key={m.id} error={m.error} onRetry={() => send(m.question)} />
          ) : (
            <Answer key={m.id} data={m.data} sample={m.sample} />
          ),
        )}

        {pendingAt ? (
          <div className="flex items-center gap-2 text-sm text-zinc-400">
            <LoaderCircle className="h-4 w-4 animate-spin text-indigo-300" />
            ARIA is researching… <span className="font-mono text-xs tabular-nums text-zinc-500">{elapsed}</span>
            <span className="text-xs text-zinc-600">(usually 10-60 s; tool-heavy questions can take longer)</span>
          </div>
        ) : null}
        <div ref={bottom} />
      </div>

      <div className="sticky bottom-0 -mx-1 bg-gradient-to-t from-zinc-950 via-zinc-950 to-transparent px-1 pb-2 pt-4">
        <Card className="p-2">
          <div className="flex items-end gap-2">
            <Textarea
              rows={2}
              value={text}
              maxLength={MAX}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(text);
                }
              }}
              placeholder="Ask about a company, e.g. “Why is kaiserpermanente.org a tier A?”"
              className="resize-none border-0 bg-transparent focus-visible:ring-0"
              aria-label="Your question"
            />
            <Button size="icon" onClick={() => send(text)} disabled={!text.trim() || !!pendingAt} aria-label="Send">
              <SendHorizontal className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center justify-between px-2 pt-1 text-[11px] text-zinc-600">
            <span className="flex items-center gap-1"><Info className="h-3 w-3" />Each question is answered on its own: the API keeps no chat history. Enter sends, Shift+Enter adds a line.</span>
            <span className={cn("font-mono tabular-nums", text.length > MAX * 0.9 && "text-amber-300")}>{text.length}/{MAX}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Answer({ data, sample }: { data: AskResponse; sample: boolean }) {
  const [copied, setCopied] = useState(false);
  const tokens = (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0);
  return (
    <div className="animate-fade-up space-y-2">
      {data.tools_used.length ? (
        <div className="flex flex-wrap gap-1.5">
          {data.tools_used.map((t, i) => {
            const Icon = TOOL_ICON[t.name] ?? Wrench;
            return (
              <span key={i} className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-zinc-900 px-2 py-1 text-[11px] text-zinc-400 ring-1 ring-inset ring-zinc-800" title={t.query}>
                <Icon className="h-3 w-3 shrink-0 text-indigo-300" />
                <span className="font-medium text-zinc-300">{t.name}</span>
                <span className="truncate font-mono">{t.query}</span>
              </span>
            );
          })}
        </div>
      ) : null}
      <Card className="p-4">
        {sample ? <Badge variant="warning" className="mb-2">sample answer</Badge> : null}
        <Markdown text={data.answer} />
        {data.sources.length ? (
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-zinc-800/80 pt-3">
            {data.sources.map((s) => (
              <a key={s} href={s} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5 text-[11px] text-indigo-300 ring-1 ring-inset ring-zinc-800 hover:text-indigo-200">
                {hostOf(s)}
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        ) : null}
      </Card>
      <div className="flex flex-wrap items-center gap-3 px-1 font-mono text-[10px] text-zinc-600">
        {data.model ? <span>{data.model}</span> : null}
        {tokens ? <span>{tokens.toLocaleString()} tokens</span> : null}
        {data.correlation_id ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 hover:text-zinc-400"
            onClick={() => {
              void navigator.clipboard?.writeText(data.correlation_id ?? "");
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            title="Copy correlation ID (for backend logs)"
          >
            correlation {data.correlation_id}
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          </button>
        ) : null}
      </div>
    </div>
  );
}
