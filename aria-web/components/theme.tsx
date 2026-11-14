"use client";
// Light / dark theme toggle. The choice is saved in localStorage; until then we follow the system.
// The inline script in app/layout.tsx applies it before first paint (no flash).
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const KEY = "aria:theme";
type Theme = "light" | "dark";

export function applyTheme(t: Theme) {
  document.documentElement.classList.toggle("dark", t === "dark");
  try {
    window.localStorage.setItem(KEY, t);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event("aria-theme-change"));
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => {
    const read = () => setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    read();
    window.addEventListener("aria-theme-change", read);
    // Follow the system while the user hasn't picked a theme.
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onSystem = () => {
      let saved: string | null = null;
      try {
        saved = window.localStorage.getItem(KEY);
      } catch {
        /* ignore */
      }
      if (!saved) {
        document.documentElement.classList.toggle("dark", !mq.matches);
        read();
      }
    };
    mq.addEventListener("change", onSystem);
    return () => {
      window.removeEventListener("aria-theme-change", read);
      mq.removeEventListener("change", onSystem);
    };
  }, []);
  return [theme, applyTheme];
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn(
        "relative grid h-8 w-8 place-items-center rounded-lg text-zinc-400 transition-all duration-200 hover:bg-zinc-800/60 hover:text-zinc-100 active:scale-95",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60",
        className,
      )}
    >
      <Sun className={cn("absolute h-4 w-4 transition-all duration-200", theme === "dark" ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-50 opacity-0")} />
      <Moon className={cn("absolute h-4 w-4 transition-all duration-200", theme === "dark" ? "rotate-90 scale-50 opacity-0" : "rotate-0 scale-100 opacity-100")} />
    </button>
  );
}
