import type { BreakdownRow } from "./types";

// Describe the actual recommendation, including a seller's saved correction.
export function actionHeading(action?: string) {
  return ({Contact:"Why contact", Research:"What needs research", Watch:"Why watch", Skip:"Why skip"} as Record<string,string>)[action || ""] || "Recommendation reason";
}

// Translate known rule output without guessing facts or replacing unknown reasons.
export function criterionReason(row: BreakdownRow): string {
  const reason = row.reason?.trim() || "";
  if (row.value == null || /^No data from Clay for /i.test(reason)) return "Not verified — no points awarded for missing information.";
  if (/^matched$/i.test(reason)) return "Matches your profile requirement.";
  const counted = reason.match(/^from ([\d,]+) \(counted from ([\d,]+)\)$/i);
  if (counted) return `Reported employee count: ${counted[2]}. Scored using the range starting at ${counted[1]} employees.`;
  return reason || "No explanation was recorded for this criterion.";
}

// Keep a known hiring-count summary readable; preserve the original excerpt in the UI.
export function evidenceSummary(evidence: string): string {
  const pages = evidence.match(/^(\d+) hiring page\(s\) \(open roles exist; this alone is not a surge\)/);
  return pages ? `${pages[1]} hiring pages found. Open roles are visible; a hiring surge is not confirmed.` : evidence;
}
