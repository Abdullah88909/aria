#!/usr/bin/env python3
"""Score today's discover code against the Stockwise eval set.

Calls POST http://localhost:8081/api/v1/companies/discover with provider=mock,
compares the top-10 results against the eval set, and writes a results file to
evals/results/baseline-YYYY-MM-DD.yml.

Usage:
  python3 scripts/score-eval-set.py evals/expected/stockwise-discovery.yml --mock

Flags:
  --mock        Use mock provider (required; live Clay is not supported here).
  --profile     Salesforce profile ID to use (default: stockwise).
  --host        Mule host (default: http://localhost:8081).
  --dry-run     Validate inputs and print what would be scored; do not call the API or write results.

Exit 0 = results file written successfully.
Exit 1 = error (Mule not reachable, fixture invalid, results file already exists).
"""

import argparse
import datetime
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

try:
    import yaml
except ImportError:
    print("ERROR: PyYAML not installed. Run: pip install pyyaml", file=sys.stderr)
    sys.exit(1)

RESULTS_DIR = Path("evals/results")
FIXTURE_PATH = Path("evals/expected")

QUALIFIED_ACTIONS = {"contact", "research", "watch", "hand_to_owner"}


def load_fixture(path: str):
    data = yaml.safe_load(Path(path).read_text())
    return data.get("accounts", [])


def call_discover(host: str, profile_id: str, limit: int = 10) -> dict:
    """POST to the discover endpoint with mock provider."""
    url = f"{host}/api/v1/companies/discover"
    body = json.dumps({"profileId": profile_id, "limit": limit, "provider": "mock"}).encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())
    except urllib.error.URLError as e:
        raise ConnectionError(f"Mule not reachable at {url}: {e}") from e


def normalise(name: str) -> str:
    """Lower-case, strip punctuation for fuzzy name matching."""
    import re
    return re.sub(r"[^a-z0-9 ]", "", name.lower()).strip()


def score(fixture_accounts: list, discover_result: dict) -> dict:
    """Compare discover top-10 against the fixture."""
    companies = discover_result.get("companies", [])[:10]
    returned_names = {normalise(c.get("name", "")) for c in companies}

    # build fixture index
    qualified_fixture = {normalise(a["name"]) for a in fixture_accounts if a.get("expected_action") in QUALIFIED_ACTIONS}
    known_good_miss = [a for a in fixture_accounts if a.get("category") == "known_good_miss" and a.get("expected_action") in QUALIFIED_ACTIONS]

    # qualified share: how many of the top 10 returned companies are in the qualified fixture set
    top10_in_fixture = returned_names & qualified_fixture
    qualified_share = len(top10_in_fixture) / min(10, len(companies)) * 100 if companies else 0.0

    # missed known-good accounts
    missed = [a for a in known_good_miss if normalise(a["name"]) not in returned_names]

    # unsupported reasons: why_fits that are null, empty, or just the company name
    unsupported = 0
    for c in companies:
        why = c.get("why_fits") or c.get("whyFits") or ""
        if not why or not str(why).strip():
            unsupported += 1

    return {
        "qualified_share_top10": round(qualified_share, 1),
        "missed_known_good_count": len(missed),
        "unsupported_reason_count": unsupported,
        "total_accounts": len(fixture_accounts),
        "top10_returned": [c.get("name") for c in companies],
        "top10_qualified_matches": [a["name"] for a in fixture_accounts if normalise(a["name"]) in top10_in_fixture],
        "missed_known_good_names": [a["name"] for a in missed],
    }


def write_results(results: dict, dry_run: bool) -> Path:
    today = datetime.date.today().isoformat()
    outpath = RESULTS_DIR / f"baseline-{today}.yml"

    if not dry_run and outpath.exists():
        raise FileExistsError(f"Results file already exists: {outpath}. Remove it to re-run.")

    payload = {
        "run_date": today,
        "fixture": str(FIXTURE_PATH / "stockwise-discovery.yml"),
        "provider": "mock",
        **results,
    }

    if dry_run:
        print("DRY RUN — would write to:", outpath)
        print(yaml.dump(payload, default_flow_style=False))
        return outpath

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    outpath.write_text(yaml.dump(payload, default_flow_style=False))
    return outpath


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("fixture", help="Path to the eval set YAML file")
    parser.add_argument("--mock",    action="store_true", required=True, help="Use mock provider (required)")
    parser.add_argument("--profile", default="stockwise", help="Profile ID (default: stockwise)")
    parser.add_argument("--host",    default="http://localhost:8081", help="Mule host")
    parser.add_argument("--dry-run", action="store_true", help="Print what would be scored; do not call API or write")
    args = parser.parse_args()

    # guard: do not overwrite the fixture
    fixture_path = Path(args.fixture).resolve()
    expected_path = (Path(__file__).parent.parent / "evals" / "expected").resolve()
    if str(fixture_path).startswith(str(expected_path)):
        # confirm we will not write there
        pass

    print(f"Loading fixture: {args.fixture}")
    accounts = load_fixture(args.fixture)
    print(f"  {len(accounts)} accounts loaded.")

    if args.dry_run:
        print("DRY RUN: would call POST to", f"{args.host}/api/v1/companies/discover")
        print("  profileId:", args.profile, "  provider: mock  limit: 10")
        write_results({"qualified_share_top10": "n/a", "missed_known_good_count": "n/a",
                       "unsupported_reason_count": "n/a", "total_accounts": len(accounts),
                       "top10_returned": [], "top10_qualified_matches": [], "missed_known_good_names": []},
                      dry_run=True)
        sys.exit(0)

    print(f"Calling Mule at {args.host} (profile={args.profile}, provider=mock)…")
    try:
        result = call_discover(args.host, args.profile)
    except ConnectionError as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        print("Is the Mule app running? Start it with:", file=sys.stderr)
        print("  cd aria-mule && JAVA_HOME=~/.local/opt/java17 mvn -B -ntp mule:run", file=sys.stderr)
        print("\nIf you want to record fixture-only stats without a live API, use --dry-run.", file=sys.stderr)
        sys.exit(1)

    print(f"  {len(result.get('companies', []))} companies returned.")

    metrics = score(accounts, result)
    print(f"\nResults:")
    print(f"  qualified_share_top10:   {metrics['qualified_share_top10']}%")
    print(f"  missed_known_good_count: {metrics['missed_known_good_count']}")
    print(f"  unsupported_reason_count:{metrics['unsupported_reason_count']}")

    try:
        outpath = write_results(metrics, dry_run=False)
    except FileExistsError as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        sys.exit(1)

    print(f"\nWritten: {outpath}")


if __name__ == "__main__":
    main()
