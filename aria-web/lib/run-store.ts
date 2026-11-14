// Remembers the last Accounts run in the browser tab (sessionStorage), so the
// detail page and the back button show the same results without calling Mule again.
import type { ScoreResponse, SignalsResult } from "./types";

export interface AccountsRun {
  profile: string;
  score: ScoreResponse;
  signals: Record<string, SignalsResult>;
  signalsDataNote?: string | null;
  sample: boolean;
  at: number;
}

const KEY = "aria:lastRun";

export function loadRun(): AccountsRun | null {
  if (typeof window === "undefined") return null;
  try {
    const t = window.sessionStorage.getItem(KEY);
    return t ? (JSON.parse(t) as AccountsRun) : null;
  } catch {
    return null;
  }
}

export function saveRun(run: AccountsRun) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(run));
  } catch {
    /* storage full or blocked: the page still works, it just won't remember */
  }
}
