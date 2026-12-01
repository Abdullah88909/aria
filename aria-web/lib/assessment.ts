import type { BreakdownRow, DiscoverItem, Signal } from "./types";

// Show the same points a seller will find in the full criterion breakdown.
export function fitPoints(rows: BreakdownRow[] = []): string {
  return rows.filter(row => row.max > 0)
    .map(row => `${row.label} ${row.points}/${row.max}`).join(" · ");
}

// Explain unavailable research without mistaking a skipped check for negative evidence.
export function timingSummary(row: DiscoverItem): string {
  if (row.signals_status === "skipped_limit") return "Timing research was outside this search’s allowance.";
  if (row.signals_status === "error" || row.signals_status === "not_configured") return "Timing research unavailable.";
  const observations = row.observations || [];
  const detected = observations.filter(s => s.status === "detected");
  const interpreted = detected.find(s => s.priority && s.relevance?.trim()) || detected.find(s => s.relevance?.trim());
  if (interpreted?.relevance) return interpreted.relevance.trim();
  // When interpretation is unavailable, show a recorded fact without implying buying intent.
  const usable = detected.filter(s => s.quote?.trim() || s.evidence?.trim());
  const observed = usable.find(s => s.priority) || usable.find(s => s.source_url && s.as_of) || usable[0];
  if (observed) return observed.quote?.trim() || observed.evidence.trim();
  if (detected.length) return "The signal record has no supporting detail.";
  if (observations.length && observations.every(s => s.status === "not_available")) return "Timing evidence unavailable.";
  return row.signals_status === "ran" ? "No relevant buying signal found in this search." : "";
}

// Only explain an alphabetical tie when both rows carry the actual ranking values.
export function tiedByDomain(a: DiscoverItem, b?: DiscoverItem): boolean {
  return !!b && a.score === b.score && a.priority_matches !== undefined && a.priority_matches === b.priority_matches
    && a.signal_strength !== undefined && a.signal_strength === b.signal_strength;
}

export function relevanceText(s: Signal): string {
  if (s.relevance) return s.relevance;
  if (s.status === "not_available") return "This check could not establish whether the event happened.";
  if (s.status === "not_detected") return "This search found no supporting evidence for outreach.";
  return "This is account activity. Its connection to your offer is unconfirmed.";
}

export interface BriefContext {
  domain: string;
  profile: string;
  score: number | null;
  tier: string | null;
  points: string;
  values?: string;
  buyer?: string;
  timing?: string;
  decision?: string;
  run?: string;
  sample: boolean;
}

// Keep account details inside the tab. Only the lookup key travels in the chat link.
export function saveBriefContext(context: BriefContext): string | null {
  try {
    const key = crypto.randomUUID();
    sessionStorage.setItem("aria:brief:" + key, JSON.stringify(context));
    return key;
  } catch { return null; }
}

export function loadBriefContext(key: string | null, domain: string, profile: string, sample: boolean): BriefContext | null {
  if (!key) return null;
  try {
    const saved = JSON.parse(sessionStorage.getItem("aria:brief:" + key) || "null");
    if (saved?.domain !== domain || saved.profile !== profile || saved.sample !== sample) return null;
    if (saved.run) {
      const run = JSON.parse(sessionStorage.getItem("aria:discovery:" + saved.run) || "null");
      const item = run?.profile === profile && run.sample === sample && run.result?.results?.find((r:DiscoverItem) => r.domain === domain);
      if (item?.correction) saved.decision = item.correction.action + " · " + item.correction.reason;
    }
    return saved;
  } catch { return null; }
}

// Leave room for the actual question within the existing 2,000-character API limit.
export function briefReference(domain: string, profile: string, saved: BriefContext | null): string {
  if (!domain) return "";
  const lines = [`Account: ${domain}.`];
  if (profile) lines.push(`Selected ICP profile ID: ${profile}.`);
  if (saved?.score != null) lines.push(`Saved fit score: ${saved.score}/100${saved.tier ? ", tier " + saved.tier : ""}.`);
  if (saved?.decision) lines.push("Saved action: " + saved.decision.slice(0,200));
  if (saved?.points) lines.push(`Recorded fit points: ${saved.points.slice(0, 275)}.`);
  if (saved?.values) lines.push(`Values used in that assessment: ${saved.values.slice(0, 220)}.`);
  if (saved?.buyer) lines.push(`Buyer description: ${saved.buyer.slice(0, 220)}.`);
  if (saved?.timing) lines.push(`Timing evidence from this assessment: ${saved.timing.slice(0, 350)}.`);
  return lines.join("\n") + "\n\n";
}
