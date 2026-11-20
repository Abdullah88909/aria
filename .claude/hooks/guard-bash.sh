#!/usr/bin/env bash
# PreToolUse hook for Bash.
# Job: block commands that destroy work, leak secrets, or reach a non-dev environment.
# It is a seatbelt, not a sandbox: settings.json deny rules and human review still apply.
# Exit 0 = allow. Exit 2 = block; Claude Code shows our stderr message to the model.

# Stop on unset variables.
set -u

# Repo root (Claude Code sets CLAUDE_PROJECT_DIR).
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

# The command Claude wants to run, taken from the hook's JSON input on stdin.
cmd="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("command",""))' 2>/dev/null)"

# Small helper: print a reason and block.
block() { echo "ARIA guard: blocked — $1" >&2; exit 2; }

# grep -E on the command text; -q = quiet, just the exit status.
has() { printf '%s' "$cmd" | grep -Eq -- "$1"; }

# 1. Git history must not be rewritten or pushed to main (Abdullah merges).
has 'git[[:space:]]+push.*(--force|[[:space:]]-f([[:space:]]|$)|--force-with-lease)' && block "force push."
has 'git[[:space:]]+push([[:space:]]+[^[:space:]]+)?[[:space:]]+([^[:space:]]*:)?(refs/heads/)?main([[:space:]]|$)' && block "push to main. Open a PR instead."
has 'git[[:space:]]+(reset[[:space:]]+--hard|clean[[:space:]]+-[a-z]*f|checkout[[:space:]]+--[[:space:]]+\.)' && block "discards uncommitted work. Ask Abdullah first."

# 2. Wide deletes.
has 'rm[[:space:]]+-[a-zA-Z]*r[a-zA-Z]*f?[[:space:]]+(/|~|\$HOME|\.|\*|\.\.)([[:space:]]|/?$)' && block "recursive delete of a root, home or whole folder."

# 3. Piping a download straight into a shell.
has '(curl|wget)[^|]*\|[[:space:]]*(sudo[[:space:]]+)?(sh|bash|zsh)([[:space:]]|;|&|\)|$)' && block "download piped into a shell."

# 4. Secrets: never print env files or secret stores.
has '(cat|less|more|head|tail|bat|sed|awk|grep|cp|scp)[^|;&]*(\.env([^.a-zA-Z]|$|\.[a-z])|secrets|\.anypoint-deploy\.env|\.clay-oauth\.json|credentials\.json)' && ! has '\.env\.example' && block "reads a secrets file. Load secrets into a child process privately instead."
has '(^|[[:space:];&|])(printenv|env)([[:space:]]*$|[[:space:]]*\|)' && block "dumps the whole environment, which can contain keys."

# 5. Salesforce: only the dev alias or a scratch org, and never delete an org.
has 'sf[[:space:]]+org[[:space:]]+delete' && block "deleting a Salesforce org."
if has 'sf[[:space:]]+(project[[:space:]]+deploy|data[[:space:]]+(create|update|delete|upsert|import)|apex[[:space:]]+run)'; then
  # Find the target org flag value (-o or --target-org).
  target="$(printf '%s' "$cmd" | sed -nE 's/.*(-o|--target-org)[[:space:]=]+([^[:space:]]+).*/\2/p')"
  # No explicit target means "whatever the default org is": refuse.
  [ -n "$target" ] || block "Salesforce write without --target-org. Name aria-dev or an aria-scratch-* org."
  # Allowed targets only.
  case "$target" in aria-dev|aria-scratch*) : ;; *) block "Salesforce write to '$target'. Only aria-dev or aria-scratch-* are allowed.";; esac
fi

# 6. CloudHub/Exchange deploys happen only in GitHub Actions on main, never from a laptop or loop.
has 'mvn.*[[:space:]]deploy([[:space:]]|$)' && block "Maven deploy publishes to Exchange/CloudHub. That runs only in CI on main."

# 7. In a build loop, Bash must not rewrite judge-owned files either (same list as guard-goalposts.sh).
mode="${ARIA_LOOP:-}"
if [ -z "$mode" ] && [ -f "$root/.claude/state/loop" ]; then mode="$(tr -d '[:space:]' < "$root/.claude/state/loop")"; fi
if [ "$mode" = "build" ] && has '(specs/|evals/expected/|\.github/workflows/|tests/test_dwtest_exit\.py|\.claude/hooks/|\.claude/settings\.json|\.claude/state/)'; then
  # Any write-like verb next to a protected path is refused; plain reads stay allowed.
  has '(>|sed[[:space:]]+-i|[[:space:]]tee[[:space:]]|(^|[[:space:];&|])(rm|mv|cp|truncate|perl|git[[:space:]]+(checkout|restore|rm|mv))[[:space:]])' && block "build loop tried to change a judge-owned file through Bash."
fi

# Everything else is allowed.
exit 0
