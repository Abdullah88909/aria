// Combines ICP fit and buying-signal timing into one short verdict.
// Pure helper: no API calls, and only uses fields already on the score and signals replies.

import type { ScoreResult, Signal, SignalsResult } from "./types";

// Timing (are they ready to buy now?) looks at dated or momentum signals.
// tech_gaps and website_traffic stay out: they describe the stack or traffic, not timing.
const TIMING_SIGNALS = new Set(["funding", "hiring_surge", "news_mentions", "headcount_growth"]);

// Same cutoffs as the default ICP tiers and the score bar: A 80+, B 60+, C 40+, D 0+.
const STRONG_SCORE = 80;
const MID_SCORE = 60;
// Signal strength is 0–3. 2 or 3 counts as a strong signal.
const STRONG_STRENGTH = 2;

export type FitLevel = "strong" | "mid" | "weak" | "unknown";
export type TimingLevel = "hot" | "weak" | "unknown";
export type VerdictTone = "positive" | "wait" | "mixed" | "muted" | "unknown";

export interface Verdict {
  label: string;
  tone: VerdictTone;
  fit: FitLevel;
  timing: TimingLevel;
}

// Strong = tier A, or a score of 80+ when no tier is set.
// Weak = tier C or D, or a score under 60. Tier B (60–79) is mid, not weak.
export function fitLevel(row: Pick<ScoreResult, "score" | "tier" | "error">): FitLevel {
  if (row.error || typeof row.score !== "number") return "unknown";
  if (row.tier === "A") return "strong";
  if (row.tier === "B") return "mid";
  if (row.tier === "C" || row.tier === "D") return "weak";
  if (row.score >= STRONG_SCORE) return "strong";
  if (row.score >= MID_SCORE) return "mid";
  return "weak";
}

// Hot = a strong timing signal (strength 2–3).
// Missing signals, a failed lookup, or not_available (unknown, not negative) stay "unknown".
// A single weak detected signal, or none detected, is "weak" timing — not hot, and not unknown.
export function timingLevel(signals: SignalsResult | null | undefined): TimingLevel {
  if (!signals || signals.error) return "unknown";
  const timing = (signals.signals ?? []).filter(isTimingSignal);
  if (!timing.length) return "unknown";

  const detected = timing.filter((s) => s.status === "detected");
  const strong = detected.some((s) => s.strength >= STRONG_STRENGTH);
  // 0.9.1: hot needs one strong signal. Several weak ones (careers pages plus being in the news) are not a reason to call now.
  if (strong) return "hot";

  const anyUnknown = timing.some((s) => s.status === "not_available");
  // No detected timing signals, but some are unknown: do not treat that as "no signals".
  if (detected.length === 0 && anyUnknown) return "unknown";
  return "weak";
}

export function verdictFor(
  row: Pick<ScoreResult, "score" | "tier" | "error">,
  signals?: SignalsResult | null,
): Verdict {
  const fit = fitLevel(row);
  const timing = timingLevel(signals);

  if (fit === "unknown") {
    return { label: "Can't score", tone: "muted", fit, timing };
  }
  // Strong fit: be honest when timing is unknown, rather than saying "wait".
  if (fit === "strong" && timing === "hot") {
    return { label: "Great fit, reach out now", tone: "positive", fit, timing };
  }
  if (fit === "strong" && timing === "weak") {
    return { label: "Great fit, wait", tone: "wait", fit, timing };
  }
  if (fit === "strong" && timing === "unknown") {
    return { label: "Great fit, timing unknown", tone: "unknown", fit, timing };
  }
  // Tier B (60-79) is a good fit, not low priority (0.8.1; same rules as Mule's account-brief.dwl).
  if (fit === "mid" && timing === "hot") {
    return { label: "Good fit, reach out now", tone: "positive", fit, timing };
  }
  if (fit === "mid" && timing === "weak") {
    return { label: "Good fit, wait", tone: "wait", fit, timing };
  }
  if (fit === "mid" && timing === "unknown") {
    return { label: "Good fit, timing unknown", tone: "unknown", fit, timing };
  }
  if (fit === "weak" && timing === "hot") {
    return { label: "Weak fit, hot signals", tone: "mixed", fit, timing };
  }
  if (fit === "weak" && timing === "unknown") {
    return { label: "Weak fit, timing unknown", tone: "unknown", fit, timing };
  }
  // Weak fit without hot or unknown timing.
  return { label: "Low priority", tone: "muted", fit, timing };
}

function isTimingSignal(signal: Signal): boolean {
  return TIMING_SIGNALS.has(signal.signal);
}
