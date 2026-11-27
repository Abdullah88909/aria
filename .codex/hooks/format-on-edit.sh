#!/usr/bin/env bash
# PostToolUse hook for Edit / Write / MultiEdit.
# Job: format the one file that was just touched, if a formatter for it is installed.
# It never fails the edit: a missing formatter is a quiet no-op.

# Stop on unset variables.
set -u

# Repo root.
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

# The edited file, from the hook's JSON input.
path="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("file_path",""))' 2>/dev/null)"

# Nothing to do without a real file.
[ -n "$path" ] && [ -f "$path" ] || exit 0

# Path relative to the repo, for the rules below.
rel="${path#"$root"/}"

case "$rel" in
  # The legacy test file is hand-formatted (one check per line); reformatting it would bury real diffs.
  tests/aria-dwtest.py) exit 0 ;;
  # Python: ruff, only if installed.
  *.py) command -v ruff >/dev/null 2>&1 && ruff format --quiet "$path" ;;
  # Web app sources: prettier from aria-web's own node_modules, only if installed there.
  aria-web/*.ts|aria-web/*.tsx|aria-web/*.js|aria-web/*.mjs|aria-web/*.css|aria-web/*.json)
    [ -x "$root/aria-web/node_modules/.bin/prettier" ] && "$root/aria-web/node_modules/.bin/prettier" --log-level warn --write "$path" ;;
esac

# Always succeed: formatting is a convenience, never a gate.
exit 0
