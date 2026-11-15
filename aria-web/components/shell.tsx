"use client";
// The app frame: glass sidebar (desktop) or top bar (mobile), a slim header (breadcrumbs, Cmd+K, theme),
// the sample banner, the page (fades in on navigation) and the footer.
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, Bot, Building2, ChevronRight, Compass, MessageSquare, Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { HealthIndicator } from "./health";
import { SampleBanner, SampleModeFromUrl } from "./sample-mode";
import { ThemeToggle } from "./theme";
import { CommandPalette, OPEN_PALETTE_EVENT } from "./command-palette";

const NAV = [
  { href: "/today", label: "Today", icon: BellRing },
  { href: "/", label: "Find companies", icon: Compass },
  { href: "/accounts", label: "Research a company", icon: Building2 },
  { href: "/chat", label: "AI chat", icon: MessageSquare },
  { href: "/agents", label: "Agents", icon: Bot },
  { href: "/setup", label: "Setup / ICP", icon: SlidersHorizontal },
];

// The ARIA logo: a small gradient tile.
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 shadow-[0_0_24px_-6px_rgba(99,102,241,0.9)]", className)}>
      <svg viewBox="0 0 24 24" className="h-4 w-4 text-white" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 20 12 4l8 16" />
        <path d="M7.5 13.5h9" />
      </svg>
    </span>
  );
}

// "Research a company / stripe.com" style trail, built from the URL.
export function Breadcrumbs({ className }: { className?: string }) {
  const pathname = usePathname();
  const parts = pathname.split("/").filter(Boolean);
  const section = NAV.find((n) => (n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)));
  const crumbs: { label: string; href?: string }[] = [];
  if (section) crumbs.push({ label: section.label, href: parts.length > 1 ? section.href : undefined });
  else if (parts[0] === "about") crumbs.push({ label: "How ARIA works" });
  if (parts[0] === "accounts" && parts[1]) crumbs.push({ label: decodeURIComponent(parts[1]) });
  return (
    <nav aria-label="Breadcrumb" className={cn("flex min-w-0 items-center gap-1.5 text-sm", className)}>
      {crumbs.map((c, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1.5">
          {i > 0 ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-600" /> : null}
          {c.href ? (
            <Link href={c.href} className="truncate text-zinc-400 transition-colors hover:text-zinc-100">{c.label}</Link>
          ) : (
            <span className={cn("truncate", i === crumbs.length - 1 ? "text-zinc-100" : "text-zinc-400")}>{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function QuickSwitcherButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
      className="flex h-8 items-center gap-2 rounded-lg bg-zinc-900/60 px-2.5 text-xs text-zinc-400 ring-1 ring-inset ring-zinc-800/80 transition-all duration-200 hover:text-zinc-100 hover:ring-zinc-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60"
      aria-label="Open quick switcher"
    >
      <Search className="h-3.5 w-3.5" />
      <span className="hidden lg:inline">Jump to…</span>
      <kbd className="rounded bg-zinc-800/80 px-1 font-mono text-[10px] text-zinc-500">⌘K</kbd>
    </button>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="app-backdrop flex min-h-screen">
      <SampleModeFromUrl />
      <CommandPalette />
      {/* Sidebar (medium screens and up) */}
      <aside className="glass sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-zinc-800/50 px-4 py-6 md:flex">
        <Link href="/" className="mb-8 flex items-center gap-3 px-2">
          <BrandMark />
          <span>
            <span className="block text-sm font-semibold tracking-tight text-zinc-50">ARIA</span>
            <span className="block text-[11px] text-zinc-500">Agentic Revenue Intelligence</span>
          </span>
        </Link>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all duration-200",
                  active ? "bg-zinc-800/60 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/30 hover:text-zinc-100",
                )}
              >
                {active ? <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-gradient-to-b from-indigo-400 to-violet-500" /> : null}
                <Icon className={cn("h-4 w-4 transition-colors", active ? "text-indigo-300" : "text-zinc-500 group-hover:text-zinc-300")} />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto">
          <HealthIndicator />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar (small screens) */}
        <header className="glass sticky top-0 z-30 border-b border-zinc-800/50 md:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2">
              <BrandMark className="h-6 w-6" />
              <span className="text-sm font-semibold text-zinc-50">ARIA</span>
            </Link>
            <div className="flex items-center gap-1">
              <HealthIndicator compact />
              <ThemeToggle />
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors", isActive(href) ? "bg-zinc-800/70 text-zinc-50" : "text-zinc-400")}>
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            ))}
          </nav>
        </header>

        {/* Slim header (desktop): where you are, the quick switcher and the theme toggle. */}
        <header className="sticky top-0 z-20 hidden h-14 items-center justify-between gap-4 bg-zinc-950/60 px-8 backdrop-blur-xl md:flex">
          <Breadcrumbs />
          <div className="flex items-center gap-2">
            <QuickSwitcherButton />
            <ThemeToggle />
          </div>
        </header>

        <SampleBanner />
        <main className="flex-1 px-4 pb-16 pt-6 md:px-8 md:pt-4">
          {/* key = path, so each page fades in when you navigate */}
          <div key={pathname} className="mx-auto max-w-6xl animate-fade-up">{children}</div>
        </main>
        <footer className="px-4 py-6 text-xs text-zinc-500 md:px-8">
          <div className="mx-auto flex max-w-6xl items-center justify-center">
            <span className="opacity-70">Powered by MuleSoft on CloudHub</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
