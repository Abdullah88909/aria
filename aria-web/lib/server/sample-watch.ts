// SERVER ONLY. Sample watchlist and alerts for sample mode (kept in memory; clearly labelled as sample).
import type { Alert, WatchEntry } from "../types";

const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString();
const snap = (company: string, verdict: string, fit: string, timing: string, score: number, tier: string, f: number, h: number, n: number, ago: number) => ({
  company: `${company} (sample)`, verdict, fit, timing, score, tier, strengths: { funding: f, hiring_surge: h, news_mentions: n }, funding_as_of: f >= 2 ? iso(20).slice(0, 10) : null, checked_at: iso(ago),
});

// In-memory sample state (resets when the dev server restarts).
export const sampleWatch: WatchEntry[] = [
  { domain: "stripe.com", profile: null, added_at: iso(6), last: snap("Stripe", "Good fit, reach out now", "mid", "hot", 75, "B", 2, 3, 2, 0.4) },
  { domain: "snowflake.com", profile: null, added_at: iso(5), last: snap("Snowflake", "Good fit, wait", "mid", "weak", 72, "B", 0, 1, 0, 0.4) },
  { domain: "ramp.com", profile: null, added_at: iso(2), last: snap("Ramp", "Great fit, reach out now", "strong", "hot", 86, "A", 3, 2, 2, 0.4) },
  { domain: "notion.so", profile: null, added_at: iso(1), last: null },
];

export const sampleAlerts: Alert[] = [
  { id: "s1", domain: "ramp.com", company: "Ramp (sample)", kind: "ready_now", title: "Ramp is ready now", detail: "Was: Great fit, wait", source_url: "https://example.com/sample/ramp/funding", verdict: "Great fit, reach out now", at: iso(0.4) },
  { id: "s2", domain: "ramp.com", company: "Ramp (sample)", kind: "signal_up", title: "Ramp: Funding signal got stronger", detail: "Ramp raises new round at a higher valuation (sample headline)", source_url: "https://example.com/sample/ramp/funding", verdict: "Great fit, reach out now", at: iso(0.4) },
  { id: "s3", domain: "stripe.com", company: "Stripe (sample)", kind: "signal_up", title: "Stripe: Hiring signal got stronger", detail: "4 hiring page(s), e.g. Stripe expands global hiring (sample)", source_url: "https://example.com/sample/stripe/careers", verdict: "Good fit, reach out now", at: iso(1.4) },
];
