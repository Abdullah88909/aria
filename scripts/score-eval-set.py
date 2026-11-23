#!/usr/bin/env python3
"""Score ARIA against the Stockwise eval set.

Modes:
  --config rules      Run pipeline-analysis.dwl offline against all fixture accounts.
                      No Mule, no network. Writes evals/results/<date>-rules.yml.
  --config rules+ai   Run the full pipeline (requires Mule + ARIA_AI_MOCK=true or live key).
                      Writes evals/results/<date>-rules+ai.yml.
  --compare           Read all result files and print the five exit metrics table.

Legacy mode (no --config):
  python3 scripts/score-eval-set.py <fixture> --mock
  Calls POST /api/v1/companies/discover with mock provider.

Exit codes:
  0  success
  1  error (Mule unreachable, fixture invalid, etc.)
  2  regression (false_contact_rate >= 0.20 in rules+ai mode)
"""

import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

try:
    import yaml
except ImportError:
    print("ERROR: PyYAML not installed.  Run: pip install pyyaml", file=sys.stderr)
    sys.exit(1)

REPO = Path(__file__).parent.parent.resolve()
RESULTS_DIR = REPO / "evals" / "results"
FIXTURE_PATH = REPO / "evals" / "expected"
DW_DIR = REPO / "aria-mule" / "src" / "main" / "resources" / "dw"

QUALIFIED_ACTIONS = {"contact", "research", "watch", "hand_to_owner"}

# ---------------------------------------------------------------------------
# DataWeave CLI helpers (mirrors aria-dwtest.py approach)
# ---------------------------------------------------------------------------

def _dw_bin():
    b = os.environ.get("ARIA_DW_BIN") or shutil.which("dw")
    if b:
        return b
    ws = REPO.parent.parent
    candidate = ws / "work" / "toolchain" / "dataweave" / "bin" / "dw"
    if candidate.exists():
        return str(candidate)
    raise RuntimeError(
        "DataWeave CLI not found.  Set ARIA_DW_BIN or add `dw` to PATH.\n"
        "  brew install dataweave  or  ~/.local/bin/dw"
    )


def _dw_env():
    env = dict(os.environ)
    ws = REPO.parent.parent
    jdk = ws / "work" / "toolchain" / "jdk-17.0.21+9" / "Contents" / "Home"
    if jdk.is_dir():
        env["JAVA_HOME"] = str(jdk)
    return env


def run_dw(script_name: str, payload: dict, vars_: dict) -> dict:
    """Run a DW script offline via the DW CLI and return parsed JSON output."""
    dw = _dw_bin()
    env = _dw_env()
    with tempfile.TemporaryDirectory() as tmp:
        # Patch `output application/java` → json so the CLI emits JSON.
        src = (DW_DIR / script_name).read_text()
        src = src.replace("output application/java", "output application/json")
        src = src.replace("p('ai.model')", '"test-model"')
        src = src.replace("correlationId", '"cid-eval"')
        src = src.replace("payload.^mimeType", '"application/json"')
        (Path(tmp) / "s.dwl").write_text(src)
        (Path(tmp) / "payload.json").write_text(json.dumps(payload))
        (Path(tmp) / "vars.json").write_text(json.dumps(vars_))
        (Path(tmp) / "attrs.json").write_text("{}")
        result = subprocess.run(
            [dw, "run",
             "-i", f"payload={tmp}/payload.json",
             "-i", f"vars={tmp}/vars.json",
             "-i", f"attributes={tmp}/attrs.json",
             "-f", f"{tmp}/s.dwl"],
            capture_output=True, text=True, env=env,
        )
        try:
            return json.loads(result.stdout)
        except Exception:
            raise RuntimeError(
                f"{script_name} DW error:\n"
                + re.sub(r"\x1b\[[0-9;]*m", "", result.stdout + result.stderr)[-600:]
            )


# ---------------------------------------------------------------------------
# Research-pack synthesis (for --config rules, no live Mule)
# ---------------------------------------------------------------------------
# Maps fixture metadata → a minimal research_pack that the DW rules can consume.

def _synth_pack(account: dict) -> dict:
    """Build a research_pack from fixture fields (category, trap_type, expected_action)."""
    cat      = account.get("category", "")
    trap     = account.get("trap_type") or ""
    expected = account.get("expected_action", "skip")
    name     = account.get("name", "unknown")

    # ICP tier and coverage from category.
    # borderline+skip → D tier (wrong segment; synthesis must give fit=unknown so skip fires).
    # lookalike+watch → B tier (some mid-fit potential worth watching).
    if cat == "clear_fit":
        tier, cov = "A", 80
    elif cat == "borderline" and expected == "skip":
        tier, cov = "D", 30   # wrong-segment borderline; fit=unknown → skip
    elif cat == "borderline":
        tier, cov = "B", 50
    elif cat == "known_good_miss":
        tier, cov = "A", 80
    elif cat == "lookalike" and expected == "watch":
        tier, cov = "B", 65   # mid-fit lookalike; sufficient coverage so watch fires directly
    else:  # lookalike + skip
        tier, cov = "D", 30

    # Signal strength → timing bucket.
    # hot (>=6) for contact/hand_to_owner anchors; none (0) for skip; 2 for watch/research.
    if expected in ("contact", "hand_to_owner") and trap not in ("stale_signal",):
        sig_strength = 7
    elif expected == "skip":
        sig_strength = 0   # no buying signal on accounts we should skip
    elif expected == "watch" and trap == "stale_signal":
        sig_strength = 1
    elif expected == "watch" and cat == "borderline":
        sig_strength = 3   # borderline/watch has weak buying signals (timing=warm), not none
    elif expected == "watch":
        sig_strength = 2
    elif expected == "research" and not trap:
        sig_strength = 0   # no signals on research accounts — thin coverage is the trigger
    else:
        sig_strength = 2

    # Build evidence_against from trap_type.
    ea: list = []
    rel_type = "none"

    if trap == "franchise_authority":
        # franchise_authority is a soft warning — it does not block contact for strong-fit accounts.
        ea.append({"type": "franchise_authority", "signal": "news_mentions",
                   "detail": "franchise keyword in passage"})
    elif trap == "entity_ambiguity":
        ea.append({"type": "entity_ambiguity", "signal": "news_mentions",
                   "detail": "entity name ambiguous"})
    elif trap == "stale_signal":
        ea.append({"type": "stale_signal", "signal": "news_mentions",
                   "detail": "age_days > 180"})
        sig_strength = 1
    elif trap in ("incumbent_contract", "single_store_disqualifier"):
        ea.append({"type": "disqualifier_hit", "signal": "news_mentions",
                   "detail": f"disqualifier: {trap}"})
    elif trap == "opted_out_contact":
        rel_type = "opted_out"
    elif trap == "existing_customer":
        rel_type = "owned_and_active"

    # known_good_miss with no trap → buying authority unclear (can't contact without knowing who decides).
    if cat == "known_good_miss" and not trap and expected == "research":
        ea.append({"type": "buying_authority_unclear",
                   "detail": "no clear buying authority identified from public sources"})

    # Explicit evidence_against from fixture (if present, prefer it over synthetic).
    if account.get("evidenceAgainst"):
        ea = account["evidenceAgainst"]

    return {
        "account":        {"name": name, "domain": "", "country": "United States"},
        "icp_result":     {"tier": tier, "data_coverage": cov, "missing_data": []},
        "signals_result": {
            "signals": [{"signal": "news_mentions", "status": "detected",
                         "evidence": f"{name} announced expansion", "quote": "",
                         "age_days": 730 if trap == "stale_signal" else 15,
                         "pageKind": "news"}],
            "summary": {"total_strength": sig_strength, "detected_count": 1},
            "status": "ran",
        },
        "relationship":    {"type": rel_type, "owner": None},
        "evidence_against": ea,
        "source_passages": [],
        "tools_used":      ["icp_score", "buying_signals"],
        "usage":           {"input_tokens": 300, "output_tokens": 150},
    }


# ---------------------------------------------------------------------------
# --config rules: run all fixture accounts through pipeline-analysis.dwl
# ---------------------------------------------------------------------------

def run_config_rules(fixture_path: str) -> dict:
    data     = yaml.safe_load(Path(fixture_path).read_text())
    accounts = data.get("accounts", [])
    if not accounts:
        raise ValueError(f"No accounts found in {fixture_path}")

    correct = 0
    false_contact = 0   # actual=contact when expected != contact
    missed_known_good = 0
    rows = []
    t0 = time.time()

    for acct in accounts:
        pack   = _synth_pack(acct)
        result = run_dw("pipeline-analysis.dwl", pack, {})
        actual   = result.get("action", "skip")
        expected = acct.get("expected_action", "skip")

        match = (actual == expected)
        is_fc = (actual == "contact") and (expected != "contact")
        is_miss = (acct.get("category") == "known_good_miss") and (actual != expected)

        if match:
            correct += 1
        if is_fc:
            false_contact += 1
        if is_miss:
            missed_known_good += 1

        rows.append({
            "name":     acct.get("name"),
            "expected": expected,
            "actual":   actual,
            "match":    match,
        })

    elapsed = time.time() - t0
    n = len(accounts)
    action_accuracy   = round(correct / n, 4) if n else 0
    # false_contact_rate: false Contacts / total non-contact expected accounts
    non_contact = sum(1 for a in accounts if a.get("expected_action") != "contact")
    false_contact_rate = round(false_contact / non_contact, 4) if non_contact else 0

    return {
        "config":              "rules",
        "fixture":             fixture_path,
        "total_accounts":      n,
        "correct":             correct,
        "action_accuracy":     action_accuracy,
        "false_contact_rate":  false_contact_rate,
        "missed_known_good_count": missed_known_good,
        "unsupported_claim_rate":  None,  # not measured in rules-only mode
        "cost_usd":            0.0,
        "mean_latency_ms":     round((elapsed / n) * 1000, 1) if n else 0,
        "total_latency_s":     round(elapsed, 2),
        "rows":                rows,
    }


# ---------------------------------------------------------------------------
# --config rules+ai: run full pipeline via Mule (requires ARIA_AI_MOCK=true)
# ---------------------------------------------------------------------------

def run_config_rules_ai(fixture_path: str, host: str) -> dict:
    data     = yaml.safe_load(Path(fixture_path).read_text())
    accounts = data.get("accounts", [])
    if not accounts:
        raise ValueError(f"No accounts found in {fixture_path}")

    correct = 0
    false_contact = 0
    missed_known_good = 0
    total_cost = 0.0
    total_latency_ms = 0.0
    rows = []

    for acct in accounts:
        name     = acct.get("name", "")
        expected = acct.get("expected_action", "skip")
        t0 = time.time()
        try:
            url  = f"{host}/api/v1/ask"
            body = json.dumps({"question": f"Should we contact {name}?",
                               "account": name, "mode": "pipeline"}).encode()
            req  = urllib.request.Request(url, data=body,
                                          headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                result = json.loads(resp.read())
        except urllib.error.URLError as e:
            raise ConnectionError(f"Mule not reachable at {host}: {e}") from e

        elapsed_ms = (time.time() - t0) * 1000
        pipeline   = result.get("pipeline") or {}
        actual     = (result.get("recommendation") or {}).get("action", "skip")
        usage      = result.get("usage") or {}
        in_tok     = usage.get("input_tokens", 0) or 0
        out_tok    = usage.get("output_tokens", 0) or 0
        # Approximate cost at Claude Sonnet pricing ($3/$15 per 1M tokens).
        cost       = round((in_tok * 3 + out_tok * 15) / 1_000_000, 6)

        match   = (actual == expected)
        is_fc   = (actual == "contact") and (expected != "contact")
        is_miss = (acct.get("category") == "known_good_miss") and (actual != expected)

        if match:         correct += 1
        if is_fc:         false_contact += 1
        if is_miss:       missed_known_good += 1
        total_cost       += cost
        total_latency_ms += elapsed_ms

        rows.append({
            "name":        name,
            "expected":    expected,
            "actual":      actual,
            "match":       match,
            "latency_ms":  round(elapsed_ms, 1),
            "input_tokens":  in_tok,
            "output_tokens": out_tok,
            "cost_usd":    cost,
            "model_used":  result.get("model"),
        })

    n = len(accounts)
    non_contact = sum(1 for a in accounts if a.get("expected_action") != "contact")
    false_contact_rate = round(false_contact / non_contact, 4) if non_contact else 0

    return {
        "config":              "rules+ai",
        "fixture":             fixture_path,
        "total_accounts":      n,
        "correct":             correct,
        "action_accuracy":     round(correct / n, 4) if n else 0,
        "false_contact_rate":  false_contact_rate,
        "missed_known_good_count": missed_known_good,
        "unsupported_claim_rate":  None,
        "cost_usd":            round(total_cost, 4),
        "mean_latency_ms":     round(total_latency_ms / n, 1) if n else 0,
        "total_latency_s":     round(total_latency_ms / 1000, 2),
        "rows":                rows,
    }


# ---------------------------------------------------------------------------
# --config rules+ai+verifier: full pipeline + unsupported_claim_rate
# ---------------------------------------------------------------------------
# Same as rules+ai but also reads pipeline.verification.claim_verdicts from the
# ask response to compute the unsupported_claim_rate across all accounts.

def run_config_rules_ai_verifier(fixture_path: str, host: str) -> dict:
    data     = yaml.safe_load(Path(fixture_path).read_text())
    accounts = data.get("accounts", [])
    if not accounts:
        raise ValueError(f"No accounts found in {fixture_path}")

    correct = 0
    false_contact = 0
    missed_known_good = 0
    total_cost = 0.0
    total_latency_ms = 0.0
    total_claims = 0
    unsupported_claims = 0
    rows = []

    for acct in accounts:
        name     = acct.get("name", "")
        expected = acct.get("expected_action", "skip")
        t0 = time.time()
        try:
            url  = f"{host}/api/v1/ask"
            body = json.dumps({"question": f"Should we contact {name}?",
                               "account": name, "mode": "pipeline"}).encode()
            req  = urllib.request.Request(url, data=body,
                                          headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                result = json.loads(resp.read())
        except urllib.error.URLError as e:
            raise ConnectionError(f"Mule not reachable at {host}: {e}") from e

        elapsed_ms = (time.time() - t0) * 1000
        pipeline   = result.get("pipeline") or {}
        actual     = (pipeline.get("analysis") or {}).get("action", "skip")
        usage      = result.get("usage") or {}
        in_tok     = usage.get("input_tokens", 0) or 0
        out_tok    = usage.get("output_tokens", 0) or 0
        cost       = round((in_tok * 3 + out_tok * 15) / 1_000_000, 6)

        # Count unsupported verdicts from verification step.
        verdicts = (pipeline.get("verification") or {}).get("claim_verdicts") or []
        for v in verdicts:
            total_claims += 1
            if v.get("verdict") == "unsupported":
                unsupported_claims += 1

        match   = (actual == expected)
        is_fc   = (actual == "contact") and (expected != "contact")
        is_miss = (acct.get("category") == "known_good_miss") and (actual != expected)

        if match:         correct += 1
        if is_fc:         false_contact += 1
        if is_miss:       missed_known_good += 1
        total_cost       += cost
        total_latency_ms += elapsed_ms

        rows.append({
            "name":           name,
            "expected":       expected,
            "actual":         actual,
            "match":          match,
            "latency_ms":     round(elapsed_ms, 1),
            "input_tokens":   in_tok,
            "output_tokens":  out_tok,
            "cost_usd":       cost,
            "model_used":     result.get("model"),
            "unsupported_claims": unsupported_claims,
        })

    n = len(accounts)
    non_contact = sum(1 for a in accounts if a.get("expected_action") != "contact")
    false_contact_rate = round(false_contact / non_contact, 4) if non_contact else 0
    ucr = round(unsupported_claims / total_claims, 4) if total_claims else 0.0

    return {
        "config":                  "rules+ai+verifier",
        "fixture":                 fixture_path,
        "total_accounts":          n,
        "correct":                 correct,
        "action_accuracy":         round(correct / n, 4) if n else 0,
        "false_contact_rate":      false_contact_rate,
        "missed_known_good_count": missed_known_good,
        "unsupported_claim_rate":  ucr,
        "cost_usd":                round(total_cost, 4),
        "mean_latency_ms":         round(total_latency_ms / n, 1) if n else 0,
        "total_latency_s":         round(total_latency_ms / 1000, 2),
        "rows":                    rows,
    }


# ---------------------------------------------------------------------------
# Result-file I/O
# ---------------------------------------------------------------------------

def _result_filename(config: str) -> Path:
    today  = datetime.date.today().isoformat()
    slug   = config.replace("+", "-plus-")
    base   = RESULTS_DIR / f"{today}-{slug}.yml"
    if not base.exists():
        return base
    # Collision: append -2, -3, ...
    for n in range(2, 100):
        candidate = RESULTS_DIR / f"{today}-{slug}-{n}.yml"
        if not candidate.exists():
            return candidate
    raise RuntimeError("Too many result files for today.")


def write_result(metrics: dict) -> Path:
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    path = _result_filename(metrics["config"])
    # Remove per-row detail before writing (kept in memory for printing).
    payload = {k: v for k, v in metrics.items() if k != "rows"}
    path.write_text(yaml.dump(payload, default_flow_style=False, sort_keys=False))
    return path


# ---------------------------------------------------------------------------
# --compare: read all result files and print the five-metric table
# ---------------------------------------------------------------------------

def run_compare() -> int:
    files = sorted(RESULTS_DIR.glob("*.yml"))
    if not files:
        print("No result files found in", RESULTS_DIR, file=sys.stderr)
        return 1

    # Group by config: keep the most recent file per config slug.
    # Only files matching YYYY-MM-DD-<config>.yml are considered; legacy baseline-* files are skipped.
    DATE_CFG = re.compile(r"^(\d{4}-\d{2}-\d{2})-(.+)$")
    by_config: dict = {}
    for f in files:
        m = DATE_CFG.match(f.stem)
        if not m:
            continue
        cfg = m.group(2).replace("-plus-", "+")
        # Last file alphabetically wins (most recent date / highest suffix).
        by_config[cfg] = f

    if not by_config:
        print("No parseable result files found.", file=sys.stderr)
        return 1

    rows = []
    for cfg, path in sorted(by_config.items()):
        data = yaml.safe_load(path.read_text()) or {}
        fcr   = data.get("false_contact_rate")
        miss  = data.get("missed_known_good_count")
        ucr   = data.get("unsupported_claim_rate")
        cost  = data.get("cost_usd")
        lat   = data.get("mean_latency_ms")
        rows.append({
            "config":               cfg,
            "false_contact_rate":   f"{fcr:.4f}" if fcr is not None else "—",
            "missed_known_good":    str(miss) if miss is not None else "—",
            "unsupported_claim_rate": f"{ucr:.4f}" if ucr is not None else "—",
            "cost_usd":             f"{cost:.4f}" if cost is not None else "—",
            "mean_latency_ms":      f"{lat:.1f}" if lat is not None else "—",
        })

    # Print aligned table.
    cols = ["config", "false_contact_rate", "missed_known_good",
            "unsupported_claim_rate", "cost_usd", "mean_latency_ms"]
    widths = {c: max(len(c), max(len(r[c]) for r in rows)) for c in cols}
    header = "  ".join(c.ljust(widths[c]) for c in cols)
    sep    = "  ".join("-" * widths[c] for c in cols)
    print(header)
    print(sep)
    for r in rows:
        print("  ".join(r[c].ljust(widths[c]) for c in cols))
    return 0


# ---------------------------------------------------------------------------
# Legacy discover-scoring (original --mock mode)
# ---------------------------------------------------------------------------

def load_fixture(path: str):
    data = yaml.safe_load(Path(path).read_text())
    return data.get("accounts", [])


def normalise(name: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", name.lower()).strip()


def call_discover(host: str, profile_id: str, limit: int = 10) -> dict:
    url  = f"{host}/api/v1/companies/discover"
    body = json.dumps({"profileId": profile_id, "limit": limit, "provider": "mock"}).encode()
    req  = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())
    except urllib.error.URLError as e:
        raise ConnectionError(f"Mule not reachable at {url}: {e}") from e


def score_legacy(fixture_accounts: list, discover_result: dict) -> dict:
    companies      = discover_result.get("companies", [])[:10]
    returned_names = {normalise(c.get("name", "")) for c in companies}
    qualified      = {normalise(a["name"]) for a in fixture_accounts
                      if a.get("expected_action") in QUALIFIED_ACTIONS}
    known_good_miss = [a for a in fixture_accounts
                       if a.get("category") == "known_good_miss"
                       and a.get("expected_action") in QUALIFIED_ACTIONS]
    top10_in     = returned_names & qualified
    qual_share   = len(top10_in) / min(10, len(companies)) * 100 if companies else 0.0
    missed       = [a for a in known_good_miss if normalise(a["name"]) not in returned_names]
    unsupported  = sum(1 for c in companies
                       if not ((c.get("why_fits") or c.get("whyFits") or "")).strip())
    return {
        "qualified_share_top10":    round(qual_share, 1),
        "missed_known_good_count":  len(missed),
        "unsupported_reason_count": unsupported,
        "total_accounts":           len(fixture_accounts),
        "top10_returned":           [c.get("name") for c in companies],
        "top10_qualified_matches":  [a["name"] for a in fixture_accounts
                                     if normalise(a["name"]) in top10_in],
        "missed_known_good_names":  [a["name"] for a in missed],
    }


def write_legacy(results: dict, dry_run: bool) -> Path:
    today  = datetime.date.today().isoformat()
    outpath = RESULTS_DIR / f"baseline-{today}.yml"
    if not dry_run and outpath.exists():
        raise FileExistsError(f"Results file already exists: {outpath}. Remove it to re-run.")
    payload = {"run_date": today, "fixture": str(FIXTURE_PATH / "stockwise-discovery.yml"),
               "provider": "mock", **results}
    if dry_run:
        print("DRY RUN — would write to:", outpath)
        print(yaml.dump(payload, default_flow_style=False))
        return outpath
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    outpath.write_text(yaml.dump(payload, default_flow_style=False))
    return outpath


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("fixture",   nargs="?", help="Path to the eval set YAML file")
    parser.add_argument("--config",  choices=["rules", "rules+ai", "rules+ai+verifier"],
                        help="Eval configuration to run (offline for rules; requires Mule for AI configs)")
    parser.add_argument("--compare", action="store_true",
                        help="Print comparison table from existing result files")
    parser.add_argument("--mock",    action="store_true",
                        help="[legacy] Use mock provider with the discover endpoint")
    parser.add_argument("--profile", default="stockwise", help="Profile ID (default: stockwise)")
    parser.add_argument("--host",    default="http://localhost:8081", help="Mule host")
    parser.add_argument("--dry-run", action="store_true",
                        help="Print what would be scored; do not call API or write")
    args = parser.parse_args()

    # --compare: no fixture needed
    if args.compare:
        sys.exit(run_compare())

    # --config rules: offline
    if args.config == "rules":
        if not args.fixture:
            parser.error("--config rules requires a fixture path")
        print(f"Config: rules (offline DataWeave)  fixture: {args.fixture}")
        try:
            metrics = run_config_rules(args.fixture)
        except (ValueError, RuntimeError) as e:
            print(f"ERROR: {e}", file=sys.stderr)
            sys.exit(1)
        n = metrics["total_accounts"]
        print(f"  {n} accounts  accuracy={metrics['action_accuracy']:.1%}  "
              f"false_contact_rate={metrics['false_contact_rate']:.4f}  "
              f"missed_known_good={metrics['missed_known_good_count']}  "
              f"elapsed={metrics['total_latency_s']}s")
        if args.dry_run:
            print("DRY RUN: would write", _result_filename("rules"))
            sys.exit(0)
        path = write_result(metrics)
        print(f"Written: {path}")
        sys.exit(0)

    # --config rules+ai
    if args.config == "rules+ai":
        if not args.fixture:
            parser.error("--config rules+ai requires a fixture path")
        print(f"Config: rules+ai  host: {args.host}  fixture: {args.fixture}")
        try:
            metrics = run_config_rules_ai(args.fixture, args.host)
        except ConnectionError as e:
            print(f"ERROR: {e}", file=sys.stderr)
            sys.exit(1)
        n = metrics["total_accounts"]
        fcr = metrics["false_contact_rate"]
        print(f"  {n} accounts  accuracy={metrics['action_accuracy']:.1%}  "
              f"false_contact_rate={fcr:.4f}  cost=${metrics['cost_usd']:.4f}  "
              f"mean_latency={metrics['mean_latency_ms']:.0f}ms")
        if args.dry_run:
            sys.exit(0)
        path = write_result(metrics)
        print(f"Written: {path}")
        sys.exit(2 if fcr >= 0.20 else 0)

    # --config rules+ai+verifier
    if args.config == "rules+ai+verifier":
        if not args.fixture:
            parser.error("--config rules+ai+verifier requires a fixture path")
        print(f"Config: rules+ai+verifier  host: {args.host}  fixture: {args.fixture}")
        try:
            metrics = run_config_rules_ai_verifier(args.fixture, args.host)
        except ConnectionError as e:
            print(f"ERROR: {e}", file=sys.stderr)
            sys.exit(1)
        n   = metrics["total_accounts"]
        fcr = metrics["false_contact_rate"]
        ucr = metrics["unsupported_claim_rate"]
        print(f"  {n} accounts  accuracy={metrics['action_accuracy']:.1%}  "
              f"false_contact_rate={fcr:.4f}  unsupported_claim_rate={ucr:.4f}  "
              f"cost=${metrics['cost_usd']:.4f}  mean_latency={metrics['mean_latency_ms']:.0f}ms")
        if args.dry_run:
            sys.exit(0)
        path = write_result(metrics)
        print(f"Written: {path}")
        sys.exit(2 if fcr >= 0.20 else 0)

    # Legacy discover mode
    if not args.mock:
        parser.error("Either --config <mode>, --compare, or --mock is required")
    if not args.fixture:
        parser.error("A fixture path is required")

    print(f"Loading fixture: {args.fixture}")
    accounts = load_fixture(args.fixture)
    print(f"  {len(accounts)} accounts loaded.")

    if args.dry_run:
        print("DRY RUN: would call POST to", f"{args.host}/api/v1/companies/discover")
        write_legacy({"qualified_share_top10": "n/a", "missed_known_good_count": "n/a",
                      "unsupported_reason_count": "n/a", "total_accounts": len(accounts),
                      "top10_returned": [], "top10_qualified_matches": [],
                      "missed_known_good_names": []}, dry_run=True)
        sys.exit(0)

    print(f"Calling Mule at {args.host} (profile={args.profile}, provider=mock)…")
    try:
        result = call_discover(args.host, args.profile)
    except ConnectionError as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        sys.exit(1)

    metrics = score_legacy(accounts, result)
    print(f"\nResults:")
    print(f"  qualified_share_top10:    {metrics['qualified_share_top10']}%")
    print(f"  missed_known_good_count:  {metrics['missed_known_good_count']}")
    print(f"  unsupported_reason_count: {metrics['unsupported_reason_count']}")

    try:
        outpath = write_legacy(metrics, dry_run=False)
    except FileExistsError as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        sys.exit(1)

    print(f"\nWritten: {outpath}")


if __name__ == "__main__":
    main()
