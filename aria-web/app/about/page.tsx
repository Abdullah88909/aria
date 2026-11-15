// About: what ARIA is, the main screens, and how a request flows.
import Link from "next/link";
import { ArrowRight, Building2, Compass, Cloud, Globe, Server, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { buttonClass, Card } from "@/components/ui";

const SCREENS = [
  { href: "/setup", icon: SlidersHorizontal, step: "1", title: "Tell me about your business", body: "Say what you sell, who you've sold to, and your typical deal size. ARIA drafts a scoring profile, you refine it in words, then save it." },
  { href: "/", icon: Compass, step: "2", title: "Find companies", body: "ARIA returns companies that match your profile, ranked by fit, with buying signals and a reason each fits." },
  { href: "/accounts", icon: Building2, step: "3", title: "Research a company", body: "Enter any domain for a fit score, a criterion-by-criterion breakdown and dated buying signals with sources." },
];

const FLOW = [
  { icon: Globe, title: "Your browser", body: "This app. Holds no credentials." },
  { icon: ShieldCheck, title: "App server", body: "Adds the API credentials from server-only settings." },
  { icon: Cloud, title: "ARIA backend API", body: "Scoring, signals and the AI agent, behind client-ID enforcement." },
  { icon: Server, title: "Data & AI providers", body: "Company data, web search and the AI model, called only by the backend." },
];

export default function AboutPage() {
  return (
    <div className="space-y-10">
      <section className="relative overflow-hidden rounded-2xl border border-zinc-800/80 bg-gradient-to-b from-zinc-900/80 to-zinc-950 px-6 py-10 md:px-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-indigo-300/80">ARIA · Agentic Revenue Intelligence</p>
        <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-zinc-50 md:text-4xl">Find the accounts worth calling, and show why.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400 md:text-base">
          An AI research assistant for any business. Scores come from fixed, explainable rules, signals carry dated sources, and missing data is called out, never guessed.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/setup" className={buttonClass("primary")}>Set up your profile <ArrowRight className="h-4 w-4" /></Link>
          <Link href="/" className={buttonClass("outline")}>Find companies</Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {SCREENS.map(({ href, icon: Icon, step, title, body }) => (
          <Link key={href} href={href} className="group">
            <Card className="h-full p-5 transition-colors group-hover:border-zinc-700 group-hover:bg-zinc-900/70">
              <div className="flex items-center justify-between">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-500/10 text-indigo-300 ring-1 ring-inset ring-indigo-500/20">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs text-zinc-600">0{step}</span>
              </div>
              <h2 className="mt-4 text-sm font-semibold text-zinc-100">{title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{body}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs text-indigo-300 opacity-0 transition-opacity group-hover:opacity-100">Open <ArrowRight className="h-3 w-3" /></span>
            </Card>
          </Link>
        ))}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-zinc-200">How a request flows</h2>
        <p className="mt-1 text-sm text-zinc-500">The browser never talks to the backend directly and never sees a credential.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          {FLOW.map(({ icon: Icon, title, body }, i) => (
            <div key={title} className="relative rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-4">
              <Icon className="h-4 w-4 text-zinc-400" />
              <p className="mt-3 text-sm font-medium text-zinc-100">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">{body}</p>
              {i < FLOW.length - 1 ? <ArrowRight className="absolute -right-2.5 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-zinc-700 md:block" /> : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
