"use client";
// AC-066/AC-067: "Save to Salesforce" button for a discover result card.
// - Disabled while the request is in-flight (prevents double-submit).
// - Shows "Saved" with a Salesforce record link on success.
// - Shows the error message inline on failure; the discover results panel stays visible (AC-067).
import { useState } from "react";
import { CheckCircle, ExternalLink, Loader2, TriangleAlert } from "lucide-react";
import { api } from "@/lib/client";
import type { AccountCreateResponse, ApiError, DiscoverItem } from "@/lib/types";
import { Button } from "./ui";

interface Props {
  item: DiscoverItem;
  className?: string;
}

export function SaveToSalesforceButton({ item, className }: Props) {
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<AccountCreateResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  async function save() {
    // Clear any previous error and mark in-flight.
    setError(null);
    setSaving(true);
    const r = await api<AccountCreateResponse>("/api/account/create", {
      method: "POST",
      body: {
        domain: item.domain,
        company: item.company ?? item.domain,
        score: item.score,
        tier: item.tier,
      },
    });
    setSaving(false);
    if (r.ok) {
      setResult(r.data);
    } else {
      // AC-067: show inline error; the discover results panel is unaffected.
      setError(r.error);
    }
  }

  // Already saved: show the record link.
  if (result) {
    return (
      <span className={className}>
        <a
          href={result.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm text-emerald-400 hover:text-emerald-300"
        >
          <CheckCircle className="h-4 w-4 shrink-0" />
          {result.action === "updated" ? "Updated in Salesforce" : "Saved to Salesforce"}
          <ExternalLink className="h-3 w-3" />
        </a>
      </span>
    );
  }

  return (
    <span className={className}>
      {/* AC-066: button disabled while saving (prevents double-submit). */}
      <Button
        size="sm"
        variant="ghost"
        disabled={saving}
        onClick={save}
        aria-label={`Save ${item.company ?? item.domain} to Salesforce`}
      >
        {saving ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Saving…
          </>
        ) : (
          "Save to Salesforce"
        )}
      </Button>
      {/* AC-067: inline error — does not remove the discover result card. */}
      {error ? (
        <span className="ml-2 inline-flex items-center gap-1 text-xs text-red-300">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
          {error.message ?? "Could not save — please try again"}
        </span>
      ) : null}
    </span>
  );
}
