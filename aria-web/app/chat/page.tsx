"use client";
// AI chat: ask ARIA anything. Answers come from the Mule /api/v1/ask agent, which picks tools
// (web search, company research, ICP score, signals) and cites sources.
// Note: the API keeps no chat history, so each question is answered on its own.
import "./chat.css";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUp, ArrowUpRight, ChevronDown, ExternalLink, Focus, Radio } from "lucide-react";
import { PROFILE_NAME_RE } from "@/lib/icp";
import { api, isSampleMode } from "@/lib/client";
import { briefReference, loadBriefContext, type BriefContext } from "@/lib/assessment";
import Link from "next/link";
import type { ApiError, AskResponse } from "@/lib/types";
import { formatElapsed, hostOf, isDomain } from "@/lib/utils";
import { ErrorState, useElapsed } from "@/components/states";
import { Markdown } from "@/components/markdown";

const MAX = 2000;
const SUGGESTIONS = [
  { label: "Is Stripe a fit?", question: "How well does stripe.com fit my profile?", Icon: Focus },
  { label: "What's new at Snowflake?", question: "What buying signals does snowflake.com show?", Icon: Radio },
];

type Msg = { id: number; role: "user"; text: string } | { id: number; role: "assistant"; data: AskResponse; sample: boolean } | { id: number; role: "error"; error: ApiError; question: string };

export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatRoute />
    </Suspense>
  );
}

function ChatRoute() {
  const params = useSearchParams();
  // A different account link starts its own conversation.
  return <Chat key={params.toString()} params={params} />;
}

function Chat({ params }: { params: ReturnType<typeof useSearchParams> }) {
  const requestedAccount = params.get("account") || "";
  const account = isDomain(requestedAccount) ? requestedAccount : "";
  const requestedProfile = params.get("profile") || "";
  const profile = PROFILE_NAME_RE.test(requestedProfile) ? requestedProfile : "";
  const assessment = params.get("assessment");
  const [saved, setSaved] = useState<BriefContext | null>(null);
  const questionMax = MAX - briefReference(account, profile, saved).length;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [pendingAt, setPendingAt] = useState<number | null>(null);
  const elapsed = useElapsed(pendingAt);
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const seq = useRef(0);
  const started = useRef(false);

  // /chat?q=... prefills the box; &send=1 also sends it.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setSaved(loadBriefContext(assessment, account, profile, isSampleMode()));
    const q = params.get("q");
    if (!q) return;
    if (params.get("send") === "1") void send(q.slice(0, MAX));
    else setText(q.slice(0, MAX));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    // Bring the beginning of a new reply into view so longer answers read from the top.
    const pane = thread.current;
    const latest = pane?.lastElementChild as HTMLElement | null;
    if (pane && latest) pane.scrollTop = latest.offsetTop;
  }, [msgs, pendingAt]);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = Math.min(field.scrollHeight, 148) + "px";
  }, [text]);

  async function send(q: string) {
    const question = q.trim();
    if (!question || inFlight.current) return;
    // Restore the exact account even for retries and follow-ups in this tab.
    const ref = briefReference(account, profile, loadBriefContext(assessment, account, profile, isSampleMode()));
    if (question.length + ref.length > MAX) {
      setMsgs(m => [...m, { id: ++seq.current, role: "error", question, error: { error: "INVALID_REQUEST", message: `Shorten this question to ${MAX - ref.length} characters to include its account context.` } }]);
      return;
    }
    inFlight.current = true;
    setText("");
    setMsgs((m) => [...m, { id: ++seq.current, role: "user", text: question }]);
    setPendingAt(Date.now());
    const r = await api<AskResponse>("/api/ask", { method: "POST", body: { question: ref + question } });
    inFlight.current = false;
    setPendingAt(null);
    setMsgs((m) => [...m, r.ok ? { id: ++seq.current, role: "assistant", data: r.data, sample: r.sample } : { id: ++seq.current, role: "error", error: r.error, question }]);
  }

  const active = msgs.length > 0;
  return (
    <section className="ask-room" data-active={active} aria-label="Ask ARIA">
      {!active && <header className="ask-welcome">
        <Wordmark />
        <h1>{account ? `Ask about ${account}` : "Which account is on your mind?"}</h1>
      </header>}
      {account && <p className="ask-hint">{account}{profile && ` · Profile: ${profile}`}{saved?.score != null ? ` · Saved fit: ${saved.score}/100` : assessment && !saved ? " · Saved assessment unavailable in this tab" : ""} · <Link href="/chat">Clear account</Link></p>}
      {active && <div className="ask-thread" ref={thread} role="log" aria-label="Conversation" aria-live="polite" tabIndex={0}>
        {msgs.map(m => m.role === "user"
          ? <div className="ask-turn" key={m.id}><p className="ask-user">{m.text}</p></div>
          : <div className="ask-turn" key={m.id}>{m.role === "error"
            ? <ErrorState error={m.error} onRetry={() => send(m.question)} />
            : <Answer data={m.data} sample={m.sample} />}</div>)}
        {pendingAt && <div className="ask-turn"><div className="ask-pending"><Wordmark /><span>Researching…</span><time>{formatElapsed(elapsed)}</time></div></div>}
      </div>}
      <div className="ask-desk">
        <form className="ask-box" onSubmit={e => { e.preventDefault(); void send(text); }}>
          <textarea ref={input} rows={1} value={text} maxLength={questionMax} aria-label="Your question"
            placeholder={active ? "Ask another question about a company…" : "Ask about a company…"}
            onChange={e => setText(e.target.value)} onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(text);
              }
            }} />
          <button type="submit" aria-label="Send question" disabled={!text.trim() || !!pendingAt}><ArrowUp size={21} strokeWidth={2.3} /></button>
        </form>
        {text.length > questionMax * .9 && <small className="ask-limit">{text.length} / {questionMax}</small>}
        {!active && !text && !account && <div className="ask-examples" aria-label="Example questions">
          {SUGGESTIONS.map(({label, question, Icon}) => <button type="button" key={label} onClick={() => send(question)}><Icon size={15} />{label}<ArrowUpRight size={13} /></button>)}
        </div>}
        {active && !account && <p className="ask-hint">Include the company in each question.</p>}
      </div>
    </section>
  );
}

// Use the same lowercase wordmark and chartreuse period as the site masthead.
function Wordmark() {
  return <span className="brand-word ask-mark" aria-label="ARIA">aria<span>.</span></span>;
}

function Answer({ data, sample }: { data: AskResponse; sample: boolean }) {
  return <article className="ask-answer">
    <header><Wordmark />{sample && <small>Sample answer</small>}</header>
    <Markdown text={data.answer} />
    {(data.sources.length > 0 || data.tools_used.length > 0) && <details className="ask-sources">
      <summary>{data.sources.length ? `Sources (${data.sources.length})` : "Research details"}<ChevronDown size={14} /></summary>
      {data.sources.map((s, i) => <a href={s} key={i} target="_blank" rel="noreferrer">{hostOf(s)}<ExternalLink size={12} /></a>)}
      {data.tools_used.map((t,i) => <p key={i}>{t.name.replaceAll("_", " ")} · {t.query}</p>)}
    </details>}
  </article>;
}
