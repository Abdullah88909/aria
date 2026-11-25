"use client";
// Sample mode: a clearly bannered way to view every screen with made-up data (no credentials needed).
import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";
import { SAMPLE_EVENT, isSampleMode, setSampleMode } from "@/lib/client";

// React hook: is sample mode on? Updates when it is switched anywhere on the page.
export function useSampleMode(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(isSampleMode());
    read();
    window.addEventListener(SAMPLE_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(SAMPLE_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return [on, setSampleMode];
}

// "?sample=1" in any URL turns sample mode on ("?sample=0" turns it off). Handy for demo links.
export function SampleModeFromUrl() {
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("sample");
    if (v === "1" && !isSampleMode()) setSampleMode(true);
    if (v === "0" && isSampleMode()) setSampleMode(false);
  }, []);
  return null;
}

// The banner shown on every screen while sample mode is on.
export function SampleBanner() {
  const [on, set] = useSampleMode();
  if (!on) return null;
  return (
    <div role="status" className="sample-ribbon flex items-center justify-between gap-3 text-xs">
      <span className="flex items-center gap-1.5">
        <FlaskConical className="h-3 w-3 shrink-0" />
        Demo workspace · Sample data
      </span>
      <button onClick={() => set(false)} className="shrink-0 rounded px-1.5 py-1 text-xs underline-offset-4 hover:underline">
        Exit demo
      </button>
    </div>
  );
}
