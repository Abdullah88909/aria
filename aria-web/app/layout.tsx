import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./briefing.css";
import "./studio.css";
import { Shell } from "@/components/shell";

export const metadata: Metadata = {
  title: { default: "ARIA · Agentic Revenue Intelligence", template: "%s · ARIA" },
  description: "Find and research the companies that fit your business: fit scores, buying signals and an AI research assistant.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
