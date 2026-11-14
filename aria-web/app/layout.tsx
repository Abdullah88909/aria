import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import "./globals.css";
import { Shell } from "@/components/shell";

// Inter is downloaded at build time and served from this app (no request to Google at runtime).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "ARIA · Agentic Revenue Intelligence", template: "%s · ARIA" },
  description: "Find and research the companies that fit your business: fit scores, buying signals and an AI research assistant.",
};

// Runs before the page paints: picks ?theme=, else the saved theme, else the system one, so there's no flash of the wrong theme.
const THEME_SCRIPT = `(function(){try{var q=new URLSearchParams(location.search).get('theme');if(q==='light'||q==='dark')localStorage.setItem('aria:theme',q);var t=localStorage.getItem('aria:theme');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'}document.documentElement.classList.toggle('dark',t==='dark')}catch(e){document.documentElement.classList.add('dark')}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the theme script changes <html class> before React loads.
    <html lang="en" className={`dark ${inter.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="font-sans">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
