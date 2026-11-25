// One label per destination keeps the navigation and keyboard switcher consistent.
import { AudioLines, Building2, Compass, Layers3, ListChecks, Settings2 } from "lucide-react";

export const WORKSPACE_NAV = [
  { href: "/", label: "Find companies", icon: Compass },
  { href: "/accounts", label: "Account research", icon: Building2 },
  { href: "/today", label: "Watchlist", icon: ListChecks },
  { href: "/chat", label: "Ask ARIA", icon: AudioLines },
  { href: "/setup", label: "Customer profiles", icon: Settings2 },
  { href: "/agents", label: "Agent access", icon: Layers3 },
];
