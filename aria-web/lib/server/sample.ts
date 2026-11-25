// SERVER ONLY. SAMPLE DATA for demoing the screens without Anypoint credentials.
// Everything here is made up, labelled "(sample)", and shaped exactly like aria-mule 0.6.0 replies.
// Saved sample profiles live in memory and disappear when the dev server restarts (MOCKED).
import { DEFAULT_ICP, RESERVED_PROFILE_NAMES } from "../icp";
import { scoreIcp, type CompanyProfile } from "../score";
import type { AskResponse, Icp, OutreachResponse, ProfilesList, ScoreResponse, ScoreResult, Signal, SignalsResponse, SignalsResult } from "../types";

export type SampleReply = { status: number; body: unknown };

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Same domain always gives the same made-up numbers.
function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}
const corr = () => `sample-${Math.random().toString(36).slice(2, 10)}`;
const titleCase = (domain: string) => {
  const root = domain.split(".")[0];
  return root.charAt(0).toUpperCase() + root.slice(1);
};

// In-memory profile store (kept on globalThis so dev hot-reloads don't wipe it).
type Stored = { icp: Icp; saved_at: string };
const g = globalThis as unknown as { __ariaSampleProfiles?: Map<string, Stored> };
const store: Map<string, Stored> = g.__ariaSampleProfiles ?? (g.__ariaSampleProfiles = new Map());

// Four made-up Clay-shaped company profiles. Sample scores now use the same band/keyword
// rules as Mule (lib/score.ts), so a change to the ICP changes the sample numbers.
// data_coverage is included and labelled as sample; values are never guessed.
const ARCHETYPES: CompanyProfile[] = [
  {
    size: "10,001+ employees",
    industry: "Banking",
    annual_revenue: "$1B-$10B",
    total_funding_usd: 2_000_000_000,
    country: "United States",
    technologies: null,
    type: "Public Company",
  },
  {
    size: "5,001-10,000 employees",
    industry: "Hospitals and Health Care",
    annual_revenue: "$100M-$500M",
    total_funding_usd: 400_000_000,
    country: "Canada",
    technologies: "Salesforce, Workday",
    type: "Public Company",
  },
  {
    size: "501-1,000 employees",
    industry: "Software Development",
    annual_revenue: null,
    total_funding_usd: 250_000_000,
    country: "Germany",
    technologies: null,
    type: "Privately Held",
  },
  {
    size: "11-50 employees",
    industry: "Marketing Services",
    annual_revenue: null,
    total_funding_usd: 8_000_000,
    country: "Singapore",
    technologies: null,
    type: "Privately Held",
  },
];

export async function sampleScore(domains: string[], profile?: string): Promise<SampleReply> {
  await sleep(1800);
  let icp: Icp = DEFAULT_ICP;
  let profileName = "default";
  if (profile && !RESERVED_PROFILE_NAMES.includes(profile)) {
    const s = store.get(profile);
    if (!s) {
      return { status: 404, body: { error: "ICP_PROFILE_NOT_FOUND", message: "No saved ICP profile has that name. (Sample mode only knows profiles saved in sample mode since the server started.)", correlation_id: corr(), status: 404 } };
    }
    icp = s.icp;
    profileName = profile;
  }
  const tiers = [...(icp.tiers ?? DEFAULT_ICP.tiers ?? [])].sort((a, b) => b.min - a.min);
  const meta = { icp_name: icp.name, icp_version: icp.version, icp_profile: profileName };
  const results: ScoreResult[] = domains.map((domain) => {
    if (domain.includes("unknown")) {
      return { domain, company: null, score: null, tier: null, breakdown: [], missing_data: [], error: { code: "CLAY_NOT_FOUND", reason: "no_company_for_domain", status: null }, ...meta };
    }
    if (domain.includes("mismatch")) {
      return { domain, company: null, score: null, tier: null, breakdown: [], missing_data: [], match_warning: `Clay returned a different company (other-${domain}) for ${domain}. (sample)`, error: { code: "CLAY_DOMAIN_MISMATCH", reason: "clay_returned_a_different_company", status: null }, ...meta };
    }
    const arch = ARCHETYPES[hash(domain) % ARCHETYPES.length];
    const scored = scoreIcp(icp, arch, { domain, company: `${titleCase(domain)} (sample)` });
    const tier = tiers.find((t) => (scored.score ?? 0) >= t.min)?.tier ?? scored.tier ?? "D";
    // data_coverage is computed from the sample profile the same way Mule 0.7.6 does; labelled as sample in data_note.
    return { ...scored, tier, cached: false, ...meta };
  });
  const ranked = results
    .map((r, i) => ({ d: r.domain, s: r.score, i }))
    .filter((x): x is { d: string; s: number; i: number } => typeof x.s === "number")
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.d);
  const body: ScoreResponse = {
    results, ranked, icp_name: icp.name, icp_version: icp.version, icp_profile: profileName,
    data_note: `SAMPLE DATA, not from Clay. Data coverage figures below are from this sample too. ${icp.data_note ?? ""}`.trim(), correlation_id: corr(),
  };
  return { status: 200, body };
}

const RULES = {
  funding: "News in the last 365 days about this company with a funding word: 3 if within 90 days, 2 if within 365. Else Clay total funding only: 1.",
  hiring: "Pages about this company with a hiring word: 1 page = 1, 2 = 2, 3+ = 3; +1 (max 3) for surge words. Counts pages, not a true headcount trend.",
  tech: "Pages about this company naming enterprise SaaS, plus Clay technologies if any: 1 vendor = 1, 2 = 2, 3+ = 3.",
  news: "Dated news about this company in the last 90 days: 1-2 articles = 1, 3-4 = 2, 5+ = 3.",
  growth: "Clay headcount growth % if present: 20%+ = 3, 10%+ = 2, above 0 = 1. Clay's Public API company fields do not include it today.",
};

export async function sampleSignals(domains: string[]): Promise<SampleReply> {
  await sleep(2200);
  const now = Date.now();
  const day = (ago: number) => new Date(now - ago * 86400000).toISOString().slice(0, 10);
  const results: SignalsResult[] = domains.map((domain) => {
    const h = hash(domain);
    const name = titleCase(domain);
    const src = (k: string) => `https://example.com/sample/${domain}/${k}`;
    const hiringOn = h % 4 !== 3;
    const signals: Signal[] = [
      h % 3 === 0
        ? { signal: "funding", status: "not_detected", strength: 0, evidence: "No funding news in the last 365 days and no Clay funding figure. (sample)", source_url: null, as_of: null, rule: RULES.funding }
        : h % 3 === 1
          ? { signal: "funding", status: "detected", strength: 3, evidence: `${name} raises Series D to expand its platform (sample headline)`, source_url: src("funding"), as_of: day(21 + (h % 40)), rule: RULES.funding }
          : { signal: "funding", status: "detected", strength: 1, evidence: "Clay lists total funding of $120M (no date; may be out of date). No funding news found in the last 365 days. (sample)", source_url: src("linkedin"), as_of: null, rule: RULES.funding },
      hiringOn
        ? { signal: "hiring_surge", status: "detected", strength: 1 + (h % 3), evidence: `${1 + (h % 3)} hiring page(s), e.g. ${name} careers: several open roles (sample)`, source_url: src("careers"), as_of: day(5 + (h % 20)), rule: RULES.hiring }
        : { signal: "hiring_surge", status: "not_detected", strength: 0, evidence: "No hiring pages about this company found. (sample)", source_url: null, as_of: null, rule: RULES.hiring },
      { signal: "tech_gaps", status: "detected", strength: 2, evidence: "Mentions: Salesforce, SAP (sample)", source_url: src("tech"), as_of: null, rule: RULES.tech },
      { signal: "website_traffic", status: "not_available", strength: 0, evidence: "No free website-traffic data source is connected (tools like Similarweb are paid), so traffic is never estimated.", source_url: null, as_of: null, rule: "Always not_available until a traffic data source is added." },
      h % 5 === 4
        ? { signal: "news_mentions", status: "not_available", strength: 0, evidence: "Web search failed (timeout), so this signal is unknown. (sample)", source_url: null, as_of: null, rule: RULES.news }
        : { signal: "news_mentions", status: "detected", strength: 1 + (h % 3), evidence: `${2 + (h % 4)} article(s) in 90 days; latest: ${name} announces AI customer-service partnership (sample)`, source_url: src("news"), as_of: day(3 + (h % 10)), rule: RULES.news },
      { signal: "headcount_growth", status: "not_available", strength: 0, evidence: "Clay's Public API company data has no headcount growth figure, so growth is unknown.", source_url: null, as_of: null, rule: RULES.growth },
    ];
    const order = signals.map((s, i) => ({ s, i })).filter((x) => x.s.status === "detected").sort((a, b) => b.s.strength * 10 + 0 - (a.s.strength * 10) || a.i - b.i);
    return {
      domain, company: `${name} (sample)`, signals,
      summary: { detected_count: order.length, total_strength: signals.reduce((t, s) => t + s.strength, 0), top_signals: order.slice(0, 3).map((x) => x.s.signal) },
    };
  });
  const body: SignalsResponse = {
    results, tavily_calls: 0,
    data_note: "SAMPLE DATA, not from Tavily or Clay. Real signals come from fixed keyword and date rules (no AI judgement); not_available means unknown, not negative.",
    correlation_id: corr(),
  };
  return { status: 200, body };
}

export async function sampleAsk(question: string): Promise<SampleReply> {
  const domain = question.match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/i)?.[0].toLowerCase();
  // Use the same demo fixtures as the account brief, including its unknown fields.
  let answer = "Which company should I look at? Include its domain, such as stripe.com.";
  let sources: string[] = [];
  if (domain) {
    const [fit, timing] = await Promise.all([sampleScore([domain]), sampleSignals([domain])]);
    const row = (fit.body as ScoreResponse).results[0];
    const signals = (timing.body as SignalsResponse).results[0].signals;
    const lead = signals.filter(signal => signal.status === "detected")
      .sort((a, b) => b.strength - a.strength)[0];
    const fitLine = row.score == null ? "Company fit is unknown." : `**${row.score}/100** against the starter profile.`;
    const signalLine = lead ? lead.evidence : "No buying signal was detected.";
    answer = `**${domain}**\n\n${fitLine}\n\n${signalLine}`;
    if (row.missing_data.length) answer += `\n\nMissing data: ${row.missing_data.map(key => key.replaceAll("_", " ")).join(", ")}.`;
    sources = lead?.source_url ? [lead.source_url] : [];
  }
  const body: AskResponse = {
    answer,
    model: "sample-model",
    usage: { input_tokens: 0, output_tokens: 0 },
    tools_used: domain ? [{ name: "icp_score", query: domain }, { name: "buying_signals", query: domain }] : [],
    sources,
    correlation_id: corr(),
  };
  return { status: 200, body };
}

export async function sampleProfilesList(): Promise<SampleReply> {
  await sleep(400);
  const profiles = Array.from(store.entries())
    .map(([name, s]) => ({ name, icp_name: s.icp.name, icp_version: s.icp.version, saved_at: s.saved_at }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const body: ProfilesList = {
    default: { name: "default", icp_name: DEFAULT_ICP.name, icp_version: DEFAULT_ICP.version, read_only: true },
    profiles, count: profiles.length, max: 20, correlation_id: corr(),
  };
  return { status: 200, body };
}

export async function sampleProfileGet(name: string): Promise<SampleReply> {
  await sleep(300);
  if (RESERVED_PROFILE_NAMES.includes(name)) return { status: 200, body: { name: "default", read_only: true, icp: DEFAULT_ICP, correlation_id: corr() } };
  const s = store.get(name);
  if (!s) return { status: 404, body: { error: "ICP_PROFILE_NOT_FOUND", message: "No saved ICP profile has that name.", correlation_id: corr(), status: 404 } };
  return { status: 200, body: { name, read_only: false, saved_at: s.saved_at, icp: s.icp, correlation_id: corr() } };
}

export async function sampleProfilePut(name: string, icp: Icp): Promise<SampleReply> {
  await sleep(700);
  if (RESERVED_PROFILE_NAMES.includes(name)) {
    return { status: 400, body: { error: "ICP_PROFILE_RESERVED", message: "That name is reserved. Save your profile under another name.", correlation_id: corr(), status: 400 } };
  }
  // A light version of Mule's checks (the real ones are in icp-validate.dwl).
  const reasons: string[] = [];
  if (!icp.name) reasons.push("name must be text up to 60 characters");
  if (!icp.version) reasons.push("version must be text up to 40 characters");
  const sum = (icp.criteria ?? []).reduce((s, c) => s + (Number(c.weight) || 0), 0);
  if (sum !== 100) reasons.push(`criterion weights must add up to 100 (they add up to ${sum})`);
  if (reasons.length) return { status: 400, body: { error: "INVALID_ICP", message: "The ICP is not valid.", reasons, correlation_id: corr(), status: 400 } };
  const exists = store.has(name);
  if (!exists && store.size >= 20) return { status: 409, body: { error: "ICP_PROFILE_LIMIT", message: "At most 20 ICP profiles can be saved. Delete one first.", correlation_id: corr(), status: 409 } };
  store.set(name, { icp, saved_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z") });
  return { status: exists ? 200 : 201, body: { saved: true, name, created: !exists, icp_name: icp.name, icp_version: icp.version, correlation_id: corr() } };
}

export async function sampleProfileDelete(name: string): Promise<SampleReply> {
  await sleep(300);
  if (RESERVED_PROFILE_NAMES.includes(name)) {
    return { status: 400, body: { error: "ICP_PROFILE_RESERVED", message: "That name is reserved.", correlation_id: corr(), status: 400 } };
  }
  if (!store.delete(name)) return { status: 404, body: { error: "ICP_PROFILE_NOT_FOUND", message: "No saved ICP profile has that name.", correlation_id: corr(), status: 404 } };
  return { status: 200, body: { deleted: true, name, correlation_id: corr() } };
}

// 0.8.0 Engage: a sample grounded email (clearly labelled), shaped exactly like Mule's reply.
export async function sampleOutreach(domain: string): Promise<SampleReply> {
  await sleep(2600);
  const name = titleCase(domain);
  const evidence = [
    { id: "S1", kind: "signal" as const, text: `funding: ${name} raises Series D to expand its platform (sample headline)`, source_url: `https://example.com/sample/${domain}/funding`, as_of: new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10) },
    { id: "S2", kind: "signal" as const, text: `hiring_surge: 2 hiring page(s), e.g. ${name} careers: several open roles (sample)`, source_url: `https://example.com/sample/${domain}/careers`, as_of: null },
    { id: "F1", kind: "fact" as const, text: "Employees: 1,001-5,000" },
    { id: "P1", kind: "pain_point" as const, text: "Reps spend hours researching accounts by hand" },
    { id: "P2", kind: "pain_point" as const, text: "CRM data goes stale between quarters" },
  ];
  const body: OutreachResponse = {
    domain,
    company: `${name} (sample)`,
    verdict: { label: "Great fit, reach out now", fit: "strong", timing: "hot" },
    ok: true,
    draft: {
      subject: `${name}'s Series D and the next wave of hires`,
      body: `Hi {{first_name}},\n\nCongrats on the Series D. With new roles opening across the team, a lot of revenue leaders tell us reps end up spending hours researching accounts by hand, and the CRM goes stale between quarters.\n\nARIA scores every account against your ideal customer profile, checks dated buying signals with sources, and drafts outreach your reps approve before anything is sent. Every claim is cited, so nothing is made up.\n\nWould a short call next week be useful to see it on a few of your target accounts?\n\n{{sender_name}}`,
    },
    citations: [
      { claim: `${name} raised a Series D`, evidence: [evidence[0]] },
      { claim: `${name} is opening new roles`, evidence: [evidence[1]] },
      { claim: "Teams like this often research accounts by hand", evidence: [evidence[3]] },
    ],
    roles_to_target: [
      { role: "VP of Sales", why: "Owns rep productivity and pipeline coverage.", evidence: ["P1", "S2"] },
      { role: "Director of Revenue Operations", why: "Owns CRM data quality.", evidence: ["P2"] },
    ],
    guardrail: { checks: { json_layout: true, every_claim_cited: true, no_invented_numbers: true, no_unfilled_placeholders: true, length_ok: true }, errors: [], attempts: 1 },
    evidence,
    model: "sample",
    sent: false,
    correlation_id: corr(),
  };
  return { status: 200, body };
}
