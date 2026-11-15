"use client";
// Loads the user's saved ICP profiles (through /api/icp/profiles) and shows a picker.
// The backend's built-in profile ("default") is never shown: users only see profiles they saved.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import { api } from "@/lib/client";
import { RESERVED_PROFILE_NAMES } from "@/lib/icp";
import type { ApiError, ProfileSummary, ProfilesList } from "@/lib/types";
import { buttonClass } from "./ui";
import { useSampleMode } from "./sample-mode";

// After a successful save we remember the name here, as a fallback when the API sends no timestamps.
const LAST_SAVED_KEY = "aria:lastSavedProfile";

export function rememberSavedProfile(name: string) {
  try {
    window.localStorage.setItem(LAST_SAVED_KEY, name);
  } catch {
    /* private mode: ignore */
  }
}

function lastSavedName(): string | null {
  try {
    return window.localStorage.getItem(LAST_SAVED_KEY);
  } catch {
    return null;
  }
}

// The user's own profiles (built-in ones removed), newest first when the API gives a time.
export function userProfiles(list: ProfilesList | null): ProfileSummary[] {
  const mine = (list?.profiles ?? []).filter((p) => !RESERVED_PROFILE_NAMES.includes(p.name));
  const time = (p: ProfileSummary) => Date.parse(p.updated_at ?? p.saved_at ?? "") || 0;
  return [...mine].sort((a, b) => time(b) - time(a));
}

// Which profile to preselect: the most recently saved one.
// 1) updated_at / saved_at from the API when present; 2) else the name remembered after the last save; 3) else the first.
export function preferredProfile(list: ProfilesList | null): string | null {
  const mine = userProfiles(list);
  if (!mine.length) return null;
  if (mine.some((p) => p.updated_at || p.saved_at)) return mine[0].name;
  const remembered = lastSavedName();
  return mine.find((p) => p.name === remembered)?.name ?? mine[0].name;
}

export function useProfiles() {
  const [sample] = useSampleMode();
  const [list, setList] = useState<ProfilesList | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    const r = await api<ProfilesList>("/api/icp/profiles");
    setLoading(false);
    if (r.ok) {
      setList(r.data);
      setError(null);
    } else {
      setList(null);
      setError(r.error);
    }
  }, []);

  // Load on first show, and again when sample mode is switched.
  useEffect(() => {
    void reload();
  }, [reload, sample]);

  return { list, error, loading, reload };
}

// Keep `value` pointing at one of the user's profiles; pick the most recent when it doesn't.
export function usePreferredProfile(list: ProfilesList | null, value: string, setValue: (v: string) => void) {
  useEffect(() => {
    if (!list) return;
    const names = userProfiles(list).map((p) => p.name);
    if (!names.includes(value)) setValue(preferredProfile(list) ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
}

export function ProfileSelect({ value, onChange, list, disabled }: { value: string; onChange: (v: string) => void; list: ProfilesList | null; disabled?: boolean }) {
  const mine = userProfiles(list);
  return (
    <select
      value={value}
      disabled={disabled || !mine.length}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 rounded-lg border border-zinc-800/70 bg-zinc-900/40 px-3 text-sm text-zinc-100 transition-colors hover:border-zinc-700 focus:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
      aria-label="ICP profile"
    >
      {!mine.length ? <option value="">No saved profiles</option> : null}
      {mine.map((p) => (
        <option key={p.name} value={p.name}>
          {p.icp_name ?? p.name}
        </option>
      ))}
    </select>
  );
}

// Shown instead of a dropdown when the user hasn't saved a profile yet.
export function NoProfileState({ title = "Set up your profile first", body = "Tell ARIA about your business and it drafts a scoring profile for you. Save it once and it's used here." }: { title?: string; body?: string }) {
  return (
    <div className="animate-fade-up flex flex-col items-center rounded-2xl bg-zinc-900/40 px-6 py-12 text-center ring-1 ring-inset ring-zinc-800/60 backdrop-blur">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500/20 to-violet-500/20 ring-1 ring-inset ring-indigo-500/30">
        <SlidersHorizontal className="h-5 w-5 text-indigo-300" />
      </div>
      <h2 className="mt-4 text-base font-semibold text-zinc-50">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-zinc-400">{body}</p>
      <Link href="/setup" className={buttonClass("primary", "md", "mt-6")}>
        Set up your profile <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
