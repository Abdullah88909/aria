import type { BreakdownRow } from "@/lib/types";

// Human-readable labels preserve custom profile criteria.
export function criterionLabel(label: string) {
  const text = label.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Keep recorded reasons visible rather than guessing why a criterion lost points.
export function ScoreDetails({ rows = [] }: { rows?: BreakdownRow[] }) {
  return <details className="result-breakdown"><summary>Score breakdown &amp; sources</summary>
    {rows.length ? <div className="result-table"><table><caption className="sr-only">Profile fit score breakdown</caption><thead><tr><th>Criterion</th><th>Points</th><th>Reason</th></tr></thead><tbody>
      {rows.map(row => <tr key={row.criterion}><th scope="row">{criterionLabel(row.label || row.criterion)}</th><td>{row.points}/{row.max}</td><td>{row.reason || (row.value == null ? "Not verified" : "No explanation provided")}{row.quote && <blockquote>{row.quote}</blockquote>}{row.source && /^https?:\/\//i.test(row.source) && <a href={row.source} target="_blank" rel="noreferrer">Source</a>}</td></tr>)}
    </tbody></table></div> : <p>Score details are not available.</p>}
  </details>;
}
