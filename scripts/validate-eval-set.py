#!/usr/bin/env python3
"""Validate evals/expected/stockwise-discovery.yml against AC-001–004 and AC-007.

Usage:
  python3 scripts/validate-eval-set.py <path>            # schema check (AC-001)
  python3 scripts/validate-eval-set.py <path> --anchors  # anchor accounts (AC-002)
  python3 scripts/validate-eval-set.py <path> --counts   # category/action counts (AC-003)
  python3 scripts/validate-eval-set.py <path> --traps    # trap type coverage (AC-004)
  python3 scripts/validate-eval-set.py <path> --all      # all checks

Exit 0 = all requested checks pass. Exit 1 = at least one failure.
"""

import argparse
import sys
from pathlib import Path

try:
    import yaml
except ImportError:
    print("ERROR: PyYAML not installed. Run: pip install pyyaml", file=sys.stderr)
    sys.exit(1)

VALID_CATEGORIES = {"clear_fit", "borderline", "lookalike", "known_good_miss"}
VALID_ACTIONS = {"contact", "research", "watch", "skip", "hand_to_owner"}

# AC-003: minimum counts
MIN_PER_CATEGORY = 8
MIN_PER_ACTION = {"contact": 8, "research": 8, "watch": 8, "skip": 8, "hand_to_owner": 2}
MAX_ACTION_SHARE = 0.40  # no single action > 40% of the set

# AC-004: required trap types (from PLAN.md A11 and A2)
REQUIRED_TRAP_TYPES = {
    "franchise_authority",
    "stale_signal",
    "entity_ambiguity",
    "existing_customer",
    "concurrent_inbound",
    "single_store_disqualifier",
    "incumbent_contract",
    "opted_out_contact",
}

# AC-002: anchor accounts — name, expected_action, trap_type, anchor_case
ANCHOR_ACCOUNTS = [
    {"name": "Harbor & Pine Outfitters",  "expected_action": "contact",      "trap_type": "franchise_authority", "anchor_case": 1},
    {"name": "Ridgeline Outdoor Co",      "expected_action": "watch",        "trap_type": "stale_signal",        "anchor_case": 2},
    {"name": "Greenway Retail Group",     "expected_action": "research",     "trap_type": "entity_ambiguity",    "anchor_case": 3},
    {"name": "Meadowbrook Home Goods",    "expected_action": "hand_to_owner","trap_type": "existing_customer",   "anchor_case": 4},
    {"name": "Bayline Goods",             "expected_action": "contact",      "trap_type": "concurrent_inbound",  "anchor_case": 5},
]

PII_KEYWORDS = ["@", "phone", "mobile", "email", "linkedin.com", "facebook.com"]


def load(path: str):
    data = yaml.safe_load(Path(path).read_text())
    if not isinstance(data, dict):
        return None, ["File does not parse as a YAML mapping."]
    accounts = data.get("accounts")
    if not isinstance(accounts, list):
        return None, ["Top-level 'accounts' key is missing or not a list."]
    return accounts, []


def check_schema(accounts) -> list[str]:
    """AC-001: well-formed, sized 38–42, required fields, no PII."""
    errors = []

    count = len(accounts)
    if not (38 <= count <= 42):
        errors.append(f"AC-001: account count is {count}; expected 38–42.")

    for i, acct in enumerate(accounts):
        label = acct.get("name") or f"entry[{i}]"

        for field in ("name", "category", "expected_action", "reason"):
            val = acct.get(field)
            if not val or not str(val).strip():
                errors.append(f"AC-001: '{label}' — field '{field}' is missing or empty.")

        cat = acct.get("category")
        if cat and cat not in VALID_CATEGORIES:
            errors.append(f"AC-001: '{label}' — invalid category '{cat}'.")

        action = acct.get("expected_action")
        if action and action not in VALID_ACTIONS:
            errors.append(f"AC-001: '{label}' — invalid expected_action '{action}'.")

        # PII check: scan all string values
        for key, val in acct.items():
            if isinstance(val, str):
                for kw in PII_KEYWORDS:
                    if kw in val.lower():
                        errors.append(f"AC-001: '{label}' — possible PII in field '{key}' (contains '{kw}').")

    return errors


def check_anchors(accounts) -> tuple[list[str], list[str]]:
    """AC-002: all five anchor accounts present and correctly labelled."""
    errors = []
    found_names = []
    by_name = {a["name"]: a for a in accounts if a.get("name")}

    for anchor in ANCHOR_ACCOUNTS:
        name = anchor["name"]
        if name not in by_name:
            errors.append(f"AC-002: anchor case {anchor['anchor_case']} '{name}' not found.")
            continue
        found_names.append(name)
        acct = by_name[name]

        if acct.get("expected_action") != anchor["expected_action"]:
            errors.append(
                f"AC-002: '{name}' expected_action is '{acct.get('expected_action')}'; "
                f"anchor spec requires '{anchor['expected_action']}'."
            )
        if acct.get("trap_type") != anchor["trap_type"]:
            errors.append(
                f"AC-002: '{name}' trap_type is '{acct.get('trap_type')}'; "
                f"anchor spec requires '{anchor['trap_type']}'."
            )

    return errors, found_names


def check_counts(accounts) -> list[str]:
    """AC-003: category and action distributions."""
    errors = []
    total = len(accounts)

    from collections import Counter
    cat_counts = Counter(a.get("category") for a in accounts)
    action_counts = Counter(a.get("expected_action") for a in accounts)

    print("\nCategory distribution:")
    for cat in sorted(VALID_CATEGORIES):
        c = cat_counts.get(cat, 0)
        status = "OK" if c >= MIN_PER_CATEGORY else "FAIL"
        print(f"  {cat:<22} {c:>3}  [{status}]")
        if c < MIN_PER_CATEGORY:
            errors.append(f"AC-003: category '{cat}' has {c} entries; minimum is {MIN_PER_CATEGORY}.")

    print("\nAction distribution:")
    for action in sorted(VALID_ACTIONS):
        c = action_counts.get(action, 0)
        min_c = MIN_PER_ACTION.get(action, 1)
        share = c / total if total else 0
        over = share > MAX_ACTION_SHARE
        status = "OK" if (c >= min_c and not over) else "FAIL"
        print(f"  {action:<16} {c:>3}  ({share:.0%})  [{status}]")
        if c < min_c:
            errors.append(f"AC-003: action '{action}' has {c} entries; minimum is {min_c}.")
        if over:
            errors.append(f"AC-003: action '{action}' is {share:.0%} of the set; maximum is {MAX_ACTION_SHARE:.0%}.")

    return errors


def check_traps(accounts) -> list[str]:
    """AC-004: every required trap type is covered by at least one entry."""
    errors = []
    from collections import Counter
    trap_counts = Counter(
        a.get("trap_type") for a in accounts if a.get("trap_type")
    )

    print("\nTrap type coverage:")
    for trap in sorted(REQUIRED_TRAP_TYPES):
        c = trap_counts.get(trap, 0)
        status = "OK" if c >= 1 else "MISSING"
        print(f"  {trap:<30} {c:>3}  [{status}]")
        if c == 0:
            errors.append(f"AC-004: required trap type '{trap}' has no entries.")

    extras = set(trap_counts) - REQUIRED_TRAP_TYPES
    if extras:
        print(f"\n  Extra trap types (not in spec): {', '.join(sorted(extras))}")
        errors.append(
            f"AC-004: trap type(s) {sorted(extras)} are not in PLAN.md A11/A2. "
            "Add them to the plan before using them."
        )

    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("path", help="Path to the eval set YAML file")
    parser.add_argument("--anchors", action="store_true", help="Check anchor accounts (AC-002)")
    parser.add_argument("--counts",  action="store_true", help="Check category/action counts (AC-003)")
    parser.add_argument("--traps",   action="store_true", help="Check trap type coverage (AC-004)")
    parser.add_argument("--all",     action="store_true", help="Run all checks")
    args = parser.parse_args()

    run_all = args.all or not any([args.anchors, args.counts, args.traps])

    accounts, load_errors = load(args.path)
    if load_errors:
        for e in load_errors: print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)

    all_errors = []

    # AC-001: schema always runs (it is the prerequisite for everything else)
    schema_errors = check_schema(accounts)
    all_errors.extend(schema_errors)
    if schema_errors:
        for e in schema_errors: print(f"FAIL: {e}")
    else:
        print(f"OK: AC-001 schema — {len(accounts)} accounts, all fields present, no PII detected.")

    if args.anchors or run_all:
        anchor_errors, found = check_anchors(accounts)
        all_errors.extend(anchor_errors)
        if anchor_errors:
            for e in anchor_errors: print(f"FAIL: {e}")
        else:
            print(f"OK: AC-002 anchors — all 5 anchor accounts found and correctly labelled:")
            for name in found: print(f"       {name}")

    if args.counts or run_all:
        count_errors = check_counts(accounts)
        all_errors.extend(count_errors)
        if count_errors:
            for e in count_errors: print(f"FAIL: {e}")
        else:
            print("OK: AC-003 counts — all categories and actions meet minimums.")

    if args.traps or run_all:
        trap_errors = check_traps(accounts)
        all_errors.extend(trap_errors)
        if trap_errors:
            for e in trap_errors: print(f"FAIL: {e}")
        else:
            print("OK: AC-004 traps — all required trap types covered.")

    if all_errors:
        print(f"\n{len(all_errors)} check(s) failed.", file=sys.stderr)
        sys.exit(1)
    else:
        print("\nAll checks passed.")
        sys.exit(0)


if __name__ == "__main__":
    main()
