// Shapes of the JSON the aria-mule Experience API (v0.6.0) sends back.
// Copied from the Mule DataWeave files (icp-*.dwl, signals-*.dwl, ask-response.dwl), not guessed.

// Every error (from Mule, or from this app's own server routes) has at least an "error" code.
export interface ApiError {
  error: string;
  message?: string | null;
  correlation_id?: string | null;
  reasons?: string[] | null; // INVALID_ICP: plain-English problems
  invalid?: string[] | null; // INVALID_DOMAIN: entries that were not domains
  reason?: string | null; // CLAY_FAILED / SEARCH_FAILED: short reason
  missing?: string[] | null; // NOT_CONFIGURED: which settings are blank
  status?: number; // HTTP status, added by this app
  [key: string]: unknown;
}

// One row of the ICP score breakdown (icp-score.dwl).
export interface BreakdownRow {
  criterion: string;
  quote?: string;
  source?: string;
  label: string;
  max: number;
  value: unknown;
  points: number;
  reason: string;
}

// Why one domain could not be scored (icp-add-result.dwl / account-context.dwl).
export interface RowError {
  code: string;
  reason?: string | null;
  status?: number | null;
}

// Clay returns match details. Older responses and sample runs store the warning as text.
export type MatchWarning = string | {
  message: string;
  requested: string;
  returned: { domain: string | null; name: string | null }[];
};

// POST /api/v1/icp/score -> results[]
export type SellerAction = "Contact" | "Research" | "Watch" | "Skip";
export interface SellerDecision { action?: SellerAction; action_reason?: string; correction?: {action:SellerAction;reason:string} }
export interface ScoreResult extends SellerDecision {
  assessmentKey?: string;
  qualification?: DiscoverItem["qualification"];
  domain: string;
  company: string | null;
  score: number | null;
  tier: string | null;
  breakdown: BreakdownRow[];
  missing_data: string[];
  // 0.7.6+: share of the weighted criteria that had real data (0-100). Optional so older backends still work.
  data_coverage?: number | null;
  match_warning?: MatchWarning | null;
  error?: RowError | null;
  cached?: boolean;
  icp_name?: string | null;
  icp_version?: string | null;
  icp_profile?: string | null;
}

// POST /api/v1/icp/score
export interface ScoreResponse {
  results: ScoreResult[];
  ranked: string[];
  icp_name: string | null;
  icp_version: string | null;
  icp_profile?: string | null;
  data_note: string | null;
  correlation_id?: string | null;
}

export type SignalStatus = "detected" | "not_detected" | "not_available";

// One of the six buying signals (signals-detect.dwl).
export interface Signal {
  priority?: string | null;
  relevance?: string | null;
  signal: string;
  status: SignalStatus;
  strength: number;
  evidence: string;
  source_url: string | null;
  as_of: string | null;
  rule: string;
  // 0.8.1: "ai_verified" = the AI read the source and Mule found its exact quote; "rules" = fixed keyword/date rules.
  method?: "rules" | "ai_verified";
  quote?: string | null;
  amount?: string | null;
}

// 0.8.1: the AI signal reader's audit trail.
export interface AiReader {
  status: "used" | "failed" | "off" | "no_results";
  verified: number;
  rejected: { result: string | null; type: string | null; reason: string }[];
}

export interface SignalsSummary {
  detected_count: number;
  total_strength: number;
  top_signals: string[];
}

// POST /api/v1/signals -> results[]
export interface SignalsResult {
  domain: string;
  company: string | null;
  signals: Signal[];
  summary: SignalsSummary;
  clay_error?: RowError | null;
  match_warning?: MatchWarning | null;
  error?: RowError | null;
  ai_reader?: AiReader | null;
}

// POST /api/v1/signals
export interface SignalsResponse {
  results: SignalsResult[];
  tavily_calls?: number;
  data_note?: string | null;
  correlation_id?: string | null;
}

export interface ToolUse {
  name: string;
  query: string;
}

// POST /api/v1/ask
export interface AskResponse {
  answer: string;
  model: string | null;
  usage: { input_tokens?: number; output_tokens?: number } | null;
  tools_used: ToolUse[];
  sources: string[];
  correlation_id?: string | null;
}

// GET /api/v1/icp/profiles (icp-profiles-list.dwl)
export interface ProfileSummary {
  needs_buyer_review?: boolean;
  buyer_summary?: string | null;
  name: string;
  icp_name: string | null;
  icp_version: string | null;
  saved_at?: string | null;
  updated_at?: string | null;
  read_only?: boolean;
}

export interface ProfilesList {
  default: ProfileSummary;
  profiles: ProfileSummary[];
  count: number;
  max: number;
  correlation_id?: string | null;
}

// The ICP itself: same layout as icp.json in the Mule project.
export interface Band {
  min: number;
  points: number;
  label?: string;
}
export interface Group {
  points: number;
  label?: string;
  keywords?: string[];
  values?: string[];
}
export interface Criterion {
  id: string;
  label?: string;
  field: string;
  type: string;
  weight: number;
  bands?: Band[];
  groups?: Group[];
  fallbackField?: string;
  fallbackBands?: Band[];
  reason?: string; // 0.7.0+: why this weight (saved with the profile)
}
export interface Tier {
  tier: string;
  min: number;
}
export interface BuyerIntent {
  offer: string; buyer: string; signals: string[]; stages: string[];
  countries: string[]; industries: string[]; other: string[];
  minEmployees?: number | null; maxEmployees?: number | null;
}
export interface Icp {
  seller_company?: string; // Seller identity for outreach; separate from target-company criteria.
  coverage?: { fields: { field: string; quote: string; values: (string | number)[] }[]; unrestricted?: string | null };
  intent?: BuyerIntent;
  name: string;
  version: string;
  data_note?: string;
  tiers?: Tier[];
  criteria: Criterion[];
  description?: string;
  pain_points?: string[]; // 0.7.0+: buyer pains, saved with the profile
}

// GET /api/v1/icp/profiles/{name}
export interface ProfileDetail {
  name: string;
  read_only: boolean;
  saved_at?: string | null;
  icp: Icp;
  correlation_id?: string | null;
}

// PUT /api/v1/icp/profiles/{name}
export interface SaveProfileResponse {
  saved: boolean;
  name: string;
  created: boolean;
  icp_name: string;
  icp_version: string;
  correlation_id?: string | null;
}

// What this app's /api/health route reports for the status dot.
export type HealthState = "up" | "not_configured" | "unauthorized" | "down" | "sample";
export interface HealthInfo {
  state: HealthState;
  message: string;
  upstream_status?: number | null;
  application?: string | null;
  correlation_id?: string | null;
}

// ---- Find companies (POST /api/v1/companies/discover) ----
// ASSUMPTION: this Mule endpoint is planned but not built yet. The shapes below are inferred
// from the product brief (company, domain, score, tier, top signals, one-line "why it fits").
export interface DiscoverFilters {
  regions?: string[]; // region keys, e.g. "north_america"
  min_employees?: number;
  tiers?: string[]; // e.g. ["A", "B"]
  exclude_domains?: string[];
}
export interface DiscoverRequest {
  profileId: string;
  limit: number;
  filters: DiscoverFilters;
}
export interface DiscoverItem extends SellerDecision {
  assessmentKey?: string;
  observations?: Signal[];
  signal_strength?: number;
  signals_status?: string;
  priority_matches?: number;
  breakdown?: BreakdownRow[];
  missing_data?: string[];
  data_coverage?: number | null;
  qualification?: { status: string; reason: string; evidence?: {requirement:string;verdict:string;quote:string;source_url:string}[]; stage?: string | null; date?: string | null; source?: string | null };
  domain: string;
  company: string | null;
  score: number | null;
  tier: string | null;
  top_signals: { signal: string; strength?: number }[];
  why_fits: string | null;
}
export interface DiscoverResponse {
  available: boolean; // false = the Mule endpoint isn't live yet ("coming soon")
  results: DiscoverItem[];
  profile?: string | null;
  icp_name?: string | null;
  message?: string | null;
  upstream_status?: number | null;
  correlation_id?: string | null;
  meta?: DiscoverMeta | null;
}
// Top-level meta from discover (0.7.0): how many Clay results were used, cache, budget.
export interface DiscoverMeta {
  search_plan?: {provider:string;reason:string;origin:string};
  provider?: string;
  rejected?: {domain: string; reason: string}[];
  research?: {domain: string; reason: string}[];
  icp?: {profile?: string; name?: string; version?: string};
  cached?: boolean | null;
  // 0.9.3: how the profile became a Clay search, and where rows were dropped (used to explain an empty list).
  mapping?: { industries?: string[]; countries?: string[]; min_employees?: number | null; unmapped_industry_keywords?: string[] } | null;
  counts?: { reviewed?: number; outside?: number; research?: number; dropped_by_model?: number; returned_by_provider?: number; dropped_no_domain?: number; excluded?: number; filtered_by_tier?: number; results?: number } | null;
  clay_results_used?: number | null;
  budget?: unknown;
}

// Phase 5: POST /api/account/create — save a discover result as a Salesforce Account.
export interface AccountCreateResponse {
  action: "created" | "updated";
  account_id: string;
  url: string;
  correlation_id?: string | null;
}

// 0.8.0 Engage: POST /api/v1/outreach/draft
export interface EvidenceItem {
  id: string;
  kind: "signal" | "fact" | "pain_point";
  text: string;
  source_url?: string | null;
  as_of?: string | null;
}
export interface OutreachResponse {
  domain: string;
  company: string | null;
  verdict: { label: string; fit: string; timing: string } | null;
  ok: boolean;
  draft: { subject: string; body: string } | null;
  citations: { claim: string; evidence: EvidenceItem[] }[];
  roles_to_target: { role: string; why: string; evidence: string[] }[];
  guardrail: {
    checks: { json_layout: boolean; every_claim_cited: boolean; no_invented_numbers: boolean; no_unfilled_placeholders: boolean; length_ok: boolean };
    errors: string[];
    attempts: number;
  };
  evidence: EvidenceItem[];
  model: string | null;
  sent: false;
  correlation_id?: string | null;
}

// 0.8.0 Sync: GET /api/v1/crm/status and POST /api/v1/crm/sync
export interface CrmStatus {
  configured: boolean;
  connected: boolean;
  org_name?: string | null;
  message?: string;
  error?: string;
}
export interface CrmSyncResponse {
  account: { id: string; action: "create" | "update"; rating: string; url: string; duplicates_found: number };
  task: { id: string | null; ok: boolean; error: string | null; url: string | null };
  recommendation?: { status: "saved" | "skipped" | "failed" | "not_written" | "unknown"; ok: boolean; reason?: string | null };
  verdict: { label: string; fit: string; timing: string };
  correlation_id?: string | null;
}

// 0.9.0 Monitor: the watchlist and the alert feed.
export interface WatchSnapshot {
  company: string | null;
  verdict: string | null;
  fit: string | null;
  timing: string | null;
  score: number | null;
  tier: string | null;
  strengths: { funding: number; hiring_surge: number; news_mentions: number };
  funding_as_of: string | null;
  checked_at: string;
}
export interface WatchEntry {
  domain: string;
  profile: string | null;
  added_at: string;
  last: WatchSnapshot | null;
}
export interface WatchlistResponse {
  watchlist: WatchEntry[];
  count: number;
  max: number;
  max_per_run: string;
  schedule: string | null;
  scheduler_enabled: boolean;
}
export interface Alert {
  id: string;
  domain: string;
  company: string | null;
  kind: "ready_now" | "verdict_changed" | "signal_up" | "new_funding";
  title: string;
  detail: string;
  source_url: string | null;
  verdict: string | null;
  at: string;
}
export interface AlertsResponse {
  alerts: Alert[];
  count: number;
}
export interface WatchCheckResponse {
  checked: { domain: string; verdict: string | null; error?: string; alerts: number }[];
  alerts: Alert[];
  watched?: number;
}

// Available provider identity only; no email reveal or send permission is implied.
export interface OutreachContact {
  id: string;
  name: string;
  first_name: string;
  title: string;
  organization: string;
  source_url: string;
  email?: string | null;
}
export interface OutreachContactsResponse {
  status: "found" | "no_confirmed_matches" | "employer_unverified";
  contacts: OutreachContact[];
  has_more: boolean;
}
