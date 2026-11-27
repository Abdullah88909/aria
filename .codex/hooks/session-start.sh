#!/usr/bin/env bash
# SessionStart hook. Whatever this prints is added to Claude's context at the start of a session.
# Job: say where we are — branch, open phase, last learning-log entry, loop mode.

# Stop on unset variables.
set -u

# Repo root.
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

# Current git branch (or a note if git is unavailable).
branch="$(git -C "$root" branch --show-current 2>/dev/null || echo unknown)"

# Open phase: the "Open phase:" line in the learning log index.
phase="$(grep -m1 '^Open phase:' "$root/docs/learning/README.md" 2>/dev/null | sed 's/^Open phase:[[:space:]]*//')"

# Newest learning entry: files are named YYYY-MM-DD-topic.md, so a sort finds the latest.
last="$(ls "$root"/docs/learning/20*.md 2>/dev/null | sort | tail -1)"
# Its title line (first markdown heading).
last_title="$( [ -n "$last" ] && grep -m1 '^# ' "$last" | sed 's/^# //')"

# Loop mode from env or state file.
mode="${ARIA_LOOP:-}"
if [ -z "$mode" ] && [ -f "$root/.claude/state/loop" ]; then mode="$(tr -d '[:space:]' < "$root/.claude/state/loop")"; fi

# One compact status block.
echo "ARIA status"
echo "- Branch: $branch"
echo "- Open phase: ${phase:-not set (docs/learning/README.md)}"
echo "- Last learning entry: ${last_title:-none yet}${last:+ (${last#"$root"/})}"
echo "- Loop mode: ${mode:-off}${mode:+ — judge-owned files are locked}"
[ "$branch" = "main" ] && echo "- You are on main: create a branch before editing."

# Never fail a session start.
exit 0
