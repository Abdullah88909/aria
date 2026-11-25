import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";

const destinations = [
  { href: "/setup", title: "Define your customer", body: "Tell ARIA who buys your product." },
  { href: "/#company-search", title: "Find companies", body: "Rank prospects against your customer profile." },
  { href: "/accounts", title: "Research an account", body: "Inspect the fit, check the sources, and draft an email." },
  { href: "/today", title: "Watch for changes", body: "See which accounts are ready for outreach." },
];

export default function AboutPage() {
  return (
    <div>
      <PageHeader title="How ARIA works" description="From your ideal customer to a researched account and a draft you can review." art="index-cards" />
      <div className="workspace-paper about-guide">
        <nav aria-label="Sales workflow">{destinations.map(item => (
          <Link key={item.href} href={item.href}><div><h2>{item.title}</h2><p>{item.body}</p></div><ArrowUpRight size={20} /></Link>
        ))}</nav>
        <details className="studio-note"><summary>Where the research comes from</summary>
          <p>MuleSoft retrieves company data and web evidence. DataWeave applies your scoring rules. ARIA uses that evidence to draft outreach for your review.</p>
          <Link href="/agents">Explore agent access <ArrowUpRight size={13} /></Link>
        </details>
      </div>
    </div>
  );
}
