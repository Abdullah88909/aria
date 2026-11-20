#!/usr/bin/env bash
# PreToolUse hook for Edit / Write / MultiEdit / NotebookEdit.
# Job: during a build loop, the builder may not edit the things that judge it
# (acceptance criteria, labelled eval answers, CI gates, the canary, this harness).
# "Build loop" = env var ARIA_LOOP=build, or the file .claude/state/loop containing "build".
# Exit 0 = allow. Exit 2 = block; Claude Code shows our stderr message to the model.

# Stop on unset variables; do not use -e so a parse problem cannot accidentally allow.
set -u

# Repo root: Claude Code sets CLAUDE_PROJECT_DIR; fall back to this script's grandparent.
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

# Read loop mode from the env var first, then from the state file.
mode="${ARIA_LOOP:-}"
# The state file lets a session switch build mode on just before a /goal.
if [ -z "$mode" ] && [ -f "$root/.claude/state/loop" ]; then mode="$(tr -d '[:space:]' < "$root/.claude/state/loop")"; fi

# Outside a build loop, this hook has nothing to guard.
[ "$mode" = "build" ] || exit 0

# Pull the target path out of the hook's JSON input (stdin). Python is always present here.
path="$(python3 -c 'import json,sys; t=json.load(sys.stdin).get("tool_input",{}); print(t.get("file_path") or t.get("notebook_path") or "")' 2>/dev/null)"

# If we cannot tell what is being edited during a build loop, fail closed.
if [ -z "$path" ]; then echo "ARIA build loop: could not read the target path, so the edit is blocked." >&2; exit 2; fi

# Make the path relative to the repo so the patterns below are simple.
rel="${path#"$root"/}"

# The judge-owned paths. Add new gate files here (and nowhere else).
case "$rel" in
  specs/*|evals/expected/*|.github/workflows/*|tests/test_dwtest_exit.py|.claude/hooks/*|.claude/settings.json|.claude/state/*)
    # Explain why, so the model reports back instead of retrying.
    echo "ARIA build loop: '$rel' is judge-owned (specs, expected answers, CI gates, canary, harness). The builder cannot edit it. Stop and ask Abdullah if the criteria are wrong." >&2
    # Exit 2 blocks the tool call.
    exit 2 ;;
esac

# Anything else is allowed.
exit 0
