import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="font-mono text-sm text-zinc-500">404</p>
      <h1 className="mt-2 text-xl font-semibold">This page doesn't exist</h1>
      <Link href="/" className={buttonClass("secondary", "md", "mt-6")}>Back to overview</Link>
    </div>
  );
}
