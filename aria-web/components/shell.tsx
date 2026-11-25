"use client";
// A persistent masthead and a keyboard-accessible drawer serve every route.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, BookOpen, ChevronRight, Menu, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { HealthIndicator } from "./health";
import { SampleBanner, SampleModeFromUrl } from "./sample-mode";
import { CommandPalette, OPEN_PALETTE_EVENT } from "./command-palette";
import { WORKSPACE_NAV as NAV } from "./workspace-nav";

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

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const destinations = [...NAV, { href: "/about", label: "How ARIA works", icon: BookOpen }];

  // Dismiss the drawer on back/forward navigation as well as link selection.
  useEffect(() => { menu.current?.close(); }, [pathname]);

  function openMenu() {
    menu.current?.showModal(); // Native modality traps focus and supports Escape.
    setOpen(true);
  }

  function searchPages() {
    menu.current?.close(); // Release focus before the switcher takes it.
    window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
  }

  return (
    <div className="workspace-backdrop min-h-screen">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <SampleModeFromUrl />
      <CommandPalette />
      <header className="masthead">
        <div className="masthead-row">
          <Link href="/" aria-label="ARIA home" className="brand-word">aria<span>.</span></Link>
          <nav aria-label="Workspace shortcuts" className="masthead-actions">
            <Link className="masthead-navlink" href="/today" aria-current={pathname === "/today" ? "page" : undefined}>Watchlist</Link>
            <Link className="masthead-navlink" href="/chat" aria-current={pathname === "/chat" ? "page" : undefined}>Ask ARIA</Link>
            <Link className="masthead-secondary" href="/accounts">Research an account</Link>
            <Link className="masthead-primary" href="/#company-search">Find companies</Link>
            <button type="button" onClick={openMenu} aria-label="Open navigation" aria-controls="workspace-menu" aria-expanded={open} className="masthead-toggle"><Menu size={30} strokeWidth={1.6} /></button>
          </nav>
        </div>
        <SampleBanner />
      </header>
      <dialog ref={menu} id="workspace-menu" className="site-drawer" aria-label="Workspace navigation" onClose={() => setOpen(false)}
        onKeyDown={event => {
          // Let the global keyboard shortcut focus its search field outside the dialog.
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") menu.current?.close();
        }}>
        <div className="masthead-row">
          <Link href="/" className="brand-word" aria-label="ARIA home" onClick={() => menu.current?.close()}>aria<span>.</span></Link>
          <button type="button" autoFocus className="masthead-toggle" onClick={() => menu.current?.close()} aria-label="Close navigation"><X size={30} strokeWidth={1.6} /></button>
        </div>
        <nav aria-label="All pages" className="drawer-links">
          {destinations.map(({ href, label }) => (
            <Link key={href} href={href === "/" ? "/#company-search" : href}
              aria-current={(href === "/" ? pathname === "/" : pathname.startsWith(href)) ? "page" : undefined}
              onClick={() => menu.current?.close()}>{label}<ArrowUpRight size={18} aria-hidden /></Link>
          ))}
          <button type="button" onClick={searchPages}><Search size={16} />Search pages</button>
        </nav>
      </dialog>
      <main id="main-content" className={pathname === "/" || pathname === "/today" || pathname.startsWith("/accounts/") ? "home-content" : "workspace-content"}>
        <div key={pathname} className="route-content">
          {children}
        </div>
      </main>
      <footer className="workspace-footer">
        <Link href="/" className="brand-word" aria-label="ARIA home">aria<span>.</span></Link>
        <Link href="/about">How ARIA works</Link>
        <Link href="/today">Watchlist</Link>
        <HealthIndicator compact />
      </footer>
    </div>
  );
}
