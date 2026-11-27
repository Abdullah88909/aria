#!/usr/bin/env bash
# ARIA verification gates: one PASS/FAIL/SKIP table, and an exit code you can trust.
# Used by the /aria-verify skill and by CI, so "green" means the same thing in both places.
# Run from anywhere: bash scripts/verify.sh            (all gates)
#                    bash scripts/verify.sh dw hooks   (only the named gates)
# Exit 0 = every gate that ran passed. Exit 1 = at least one FAIL. SKIP never counts as PASS in CI.

# Stop on unset variables; each gate handles its own failures.
set -u

# Repo root = the folder above this script.
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root" || exit 1

# Local tool locations on Abdullah's Mac (CI sets its own and these are simply absent).
[ -d "$HOME/.local/bin" ] && PATH="$HOME/.local/bin:$PATH"
[ -z "${DW_HOME:-}" ] && [ -d "$HOME/.local/opt/dw-2.12.3" ] && export DW_HOME="$HOME/.local/opt/dw-2.12.3"

# Which gates to run: arguments, or all of them.
gates="${*:-hooks canary graph mirror dw web mule}"

# Where each gate's full output goes (the table only shows the verdict).
logs="${ARIA_VERIFY_LOGS:-$(mktemp -d)}"

# Results table rows, and a failure flag.
rows=""; failed=0; skipped=0

# record <gate> <PASS|FAIL|SKIP> <note>
record() { rows="$rows$(printf '%-8s %-5s %s' "$1" "$2" "$3")\n"; [ "$2" = FAIL ] && failed=1; [ "$2" = SKIP ] && skipped=1; return 0; }

# run_gate <name> <command...>: run it, keep the log, record PASS/FAIL from the exit code alone.
run_gate() { name="$1"; shift; if "$@" > "$logs/$name.log" 2>&1; then record "$name" PASS "$(tail -1 "$logs/$name.log")"; else record "$name" FAIL "exit $? — see $logs/$name.log: $(grep -m1 '^FAIL' "$logs/$name.log" || grep -m1 -iE 'error' "$logs/$name.log")"; fi; }

for g in $gates; do
  case "$g" in
    # The hooks still block what they should.
    hooks) run_gate hooks bash .claude/hooks/test-hooks.sh ;;
    # The canary: a failing DataWeave check must make the test script exit 1.
    canary) run_gate canary python3 tests/test_dwtest_exit.py ;;
    # The Mule flow map (scripts/mule-graph.py) still reads the flows correctly (plain Python).
    graph) run_gate graph python3 tests/test_mule_graph.py ;;
    # The real DataWeave checks (needs the dw CLI).
    dw) if command -v dw >/dev/null 2>&1 || [ -n "${ARIA_DW_BIN:-}" ]; then run_gate dw python3 tests/aria-dwtest.py; else record dw SKIP "dw CLI not found"; fi ;;
    # Web type check (needs aria-web/node_modules; run 'npm ci' in aria-web first).
    web) if [ -d aria-web/node_modules ]; then run_gate web npm --prefix aria-web run typecheck; else record web SKIP "aria-web/node_modules missing (npm ci)"; fi ;;
    # Mule package (needs a working Java 17 and the Exchange login in ~/.m2/settings.xml).
    mule) if [ -n "${JAVA_HOME:-}" ] && "$JAVA_HOME/bin/java" -version >/dev/null 2>&1 && command -v mvn >/dev/null 2>&1; then run_gate mule mvn -B -ntp -q -f aria-mule/pom.xml package -DskipTests; else record mule SKIP "no working JAVA_HOME or mvn"; fi ;;
    # The Codex copy of the harness (.agents/, .codex/) matches the Claude skills and agents.
    mirror) run_gate mirror python3 scripts/harness-mirror.py --check ;;
    # A typo in a gate name is a failure, not a silent skip.
    *) record "$g" FAIL "unknown gate" ;;
  esac
done

# Print the table.
echo "ARIA VERIFY  ($(git branch --show-current 2>/dev/null) @ $(git rev-parse --short HEAD 2>/dev/null))"
printf 'GATE     RESULT NOTE\n'
printf '%b' "$rows"
# Overall verdict. In CI (CI=true) a SKIP is also a failure: CI must run every gate it claims.
if [ "$failed" = 1 ]; then echo "OVERALL: FAIL"; exit 1; fi
if [ "$skipped" = 1 ] && [ "${CI:-}" = "true" ]; then echo "OVERALL: FAIL (a gate was skipped in CI)"; exit 1; fi
if [ "$skipped" = 1 ]; then echo "OVERALL: PASS for the gates that ran (some skipped, see above)"; exit 0; fi
echo "OVERALL: PASS"; exit 0
