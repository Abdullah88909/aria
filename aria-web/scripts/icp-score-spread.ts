// Unit-style check: a sample draft must produce a varied score spread, not all 100s.
// Also checks that inverted size ranges are swapped, not collapsed to "any size".
// Run: npx tsx scripts/icp-score-spread.ts
import {
  fillOmittedWeights, fundingBands, parseRegionKeys, proposalToIcp, revenueBands, sizeBands, templateProposal,
} from "../lib/icp";
import { templateFromDescription } from "../lib/propose";
import { scoreIcp, type CompanyProfile } from "../lib/score";

const companies: { name: string; profile: CompanyProfile }[] = [
  { name: "Large US bank", profile: { size: "10,001+ employees", industry: "Banking", annual_revenue: "$5B-$10B", total_funding_usd: 2_000_000_000, country: "United States", technologies: "Salesforce", type: "Public Company" } },
  { name: "Mid-market US SaaS", profile: { size: "501-1,000 employees", industry: "Software Development", annual_revenue: "$50M-$100M", total_funding_usd: 80_000_000, country: "United States", technologies: "HubSpot", type: "Privately Held" } },
  { name: "German manufacturer", profile: { size: "5,001-10,000 employees", industry: "Manufacturing", annual_revenue: "$1B+", total_funding_usd: 500_000_000, country: "Germany", technologies: "SAP, Oracle", type: "Public Company" } },
  { name: "Singapore startup", profile: { size: "11-50 employees", industry: "Marketing Services", annual_revenue: null, total_funding_usd: 8_000_000, country: "Singapore", technologies: null, type: "Privately Held" } },
  { name: "APAC retailer", profile: { size: "2,001-5,000 employees", industry: "Retail", annual_revenue: "$200M-$500M", total_funding_usd: null, country: "Singapore", technologies: null, type: "Public Company" } },
  { name: "US seed startup", profile: { size: "40 employees", industry: "Software Development", annual_revenue: "$1M", total_funding_usd: 15_000_000, country: "United States", technologies: null, type: "Privately Held" } },
];

function showLadders(title: string, icpName: string) {
  console.log(`\n=== ${title} ===`);
}

function spread(label: string, icp: ReturnType<typeof proposalToIcp>) {
  console.log(`\n--- ${label}: ${icp.name} ---`);
  for (const c of icp.criteria) {
    const w = `weight ${c.weight}${c.weight === 0 ? " (Not weighted)" : ""}`;
    if (c.bands) console.log(`  ${c.id} ${w}: ${c.bands.map((b) => `${b.label} = ${b.points}`).join(" | ")}`);
    else console.log(`  ${c.id} ${w}: ${(c.groups ?? []).map((g) => `${g.label} = ${g.points}`).join(" | ")}`);
  }
  const rows = companies.map((co) => {
    const s = scoreIcp(icp, co.profile, { domain: co.name.toLowerCase().replace(/\s+/g, "") + ".com", company: co.name });
    return { name: co.name, score: s.score ?? 0, tier: s.tier, coverage: s.data_coverage, missing: s.missing_data.join(",") || "—" };
  });
  for (const r of rows) console.log(`  ${r.score.toString().padStart(3)}  ${r.tier}  cov ${r.coverage}%  ${r.name}  missing=${r.missing}`);
  const scores = rows.map((r) => r.score);
  const uniq = new Set(scores);
  const range = Math.max(...scores) - Math.min(...scores);
  const all100 = scores.every((s) => s === 100);
  console.log(`  unique=${uniq.size}  range=${range}  all100=${all100}  scores=[${scores.join(", ")}]`);
  return { rows, scores, uniq: uniq.size, range, all100 };
}

let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) { failed += 1; console.error(`FAIL: ${msg}`); }
  else console.log(`OK: ${msg}`);
}

// 1) Mid-market SaaS draft (typical seller description).
const saas = templateFromDescription(
  "We sell analytics software to mid-market SaaS companies in the US, usually 200 to 1000 employees, deals around $50k a year. They often already use Salesforce.",
);
const saasIcp = proposalToIcp(saas, "spread-saas");
const saasSpread = spread("Mid-market SaaS draft", saasIcp);
assert(!saasSpread.all100, "SaaS draft is not all 100s");
assert(saasSpread.uniq >= 3, `SaaS draft has at least 3 distinct scores (got ${saasSpread.uniq})`);
assert(saasSpread.range >= 20, `SaaS draft score range is at least 20 (got ${saasSpread.range})`);

// 2) Loose "startup / small business" draft — previously became any-size / any-revenue with full points.
const loose = templateFromDescription(
  "We sell workflow software to startups and small businesses worldwide, deals around $5k a year.",
);
const looseIcp = proposalToIcp(loose, "spread-loose");
const looseSpread = spread("Startup / SMB draft", looseIcp);
const emp = looseIcp.criteria.find((c) => c.id === "employees")!;
const empFull = (emp.bands ?? []).filter((b) => b.points === emp.weight && emp.weight > 0);
assert(!(emp.bands ?? []).some((b) => b.min === 0 && b.points === emp.weight && emp.weight > 0 && empFull.length === 1 && empFull[0].min === 0 && empFull[0].label?.includes("any")),
  "SMB draft does not give full points to a catch-all any-size band");
assert(!looseSpread.all100, "SMB draft is not all 100s");
assert(looseSpread.uniq >= 3, `SMB draft has at least 3 distinct scores (got ${looseSpread.uniq})`);

// 3) Inverted size range (min > max) must be swapped, not collapsed to any size.
const inverted = { ...templateProposal(), minEmployees: 1000, maxEmployees: 200, name: "Inverted size" };
const invertedIcp = proposalToIcp(inverted, "spread-inverted");
const invEmp = invertedIcp.criteria.find((c) => c.id === "employees")!;
console.log("\n--- Inverted 1000 / 200 employee range ---");
console.log((invEmp.bands ?? []).map((b) => `${b.label} (min ${b.min}, ${b.points} pts)`).join(" | "));
const invMins = (invEmp.bands ?? []).map((b) => b.min);
assert(invMins.every((m, i) => i === 0 || m > invMins[i - 1]), "Inverted range produced strictly increasing mins");
assert(!(invEmp.bands ?? []).some((b) => /any size/.test(b.label ?? "") && b.points === invEmp.weight && invEmp.weight > 0),
  "Inverted range did not collapse to a full-points any-size band");
const target = (invEmp.bands ?? []).sort((a, b) => b.points - a.points)[0];
assert(target.min === 200, `Swapped target starts at 200 (got min ${target.min}, label ${target.label})`);

// 4) Region aliases: "emea" and a UI label must map to Mule keys, never to a fake "emea" key.
const mapped = parseRegionKeys(["EMEA", "US & Canada", "apac"]);
console.log("\nregion map", mapped);
assert(mapped.includes("north_america") && mapped.includes("uk_ireland") && mapped.includes("eu") && mapped.includes("mea") && mapped.includes("apac"),
  "EMEA and labels map to Mule keys");
assert(!mapped.includes("emea" as never), "No fake emea key is emitted");

// 5) Omitted funding weight is filled, not silently zeroed.
const filled = fillOmittedWeights({ employees: 30, industry: 25, revenue: 20, region: 15, tech_stack: 10 }, {
  employees: true, industry: true, revenue: true, funding: true, region: true, tech_stack: true, company_type: false,
});
console.log("\nfilled weights", filled);
assert(filled.funding > 0, "Omitted funding got a default weight");
assert(filled.company_type === 0, "Omitted company_type stayed Not weighted (0)");
assert(Object.values(filled).reduce((a, b) => a + b, 0) === 100, "Filled weights add up to 100");

// 6) Starter template still varies.
const tplSpread = spread("Starter template", proposalToIcp(templateProposal(), "spread-template"));
assert(!tplSpread.all100, "Template is not all 100s");
assert(tplSpread.uniq >= 3, "Template has at least 3 distinct scores");

// 7) Ladder shapes: 3-4 bands, low-to-high, no full points on a min-0 any band.
for (const [name, bands] of [
  ["size 1000+", sizeBands(1000, 25)],
  ["revenue 10M+", revenueBands(10_000_000, 15)],
  ["funding 100M+", fundingBands(100_000_000, 15)],
  ["any size", sizeBands(0, 25)],
] as const) {
  const mins = bands.map((b) => b.min);
  console.log(`ladder ${name}:`, bands.map((b) => `${b.label}=${b.points}`).join(" | "));
  assert(bands.length >= 1 && bands.length <= 4, `${name} has 1-4 bands (got ${bands.length})`);
  assert(mins.every((m, i) => i === 0 || m > mins[i - 1]), `${name} mins increase and do not overlap`);
  if (name === "any size") assert(bands.every((b) => b.points < 25), "any-size bands are capped below full weight");
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll score-spread checks passed.");
