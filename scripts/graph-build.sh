#!/usr/bin/env bash
# Build ARIA's knowledge graph: graphify's free code pass + our Mule fragment, merged into one graph.json.
# No model calls, no network. Safe to run any time; git hooks run it after commit/checkout/merge.
# Run: bash scripts/graph-build.sh
set -euo pipefail

# Repo root.
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

# graphify lives in ~/.local/bin on Abdullah's Mac; skip quietly where it is not installed (CI, other machines).
PATH="$HOME/.local/bin:$PATH"
command -v graphify >/dev/null 2>&1 || { echo "graph-build: graphify not installed, skipped"; exit 0; }

# 1. Code pass (tree-sitter AST, free). --force: the merged graph has more nodes than a code-only rebuild,
#    and graphify refuses to shrink graph.json without it.
graphify update . --force > graphify-out/.code-build.log 2>&1

# 2. Mule pass: flows, routes, .dwl, Object Stores, connectors (graphify cannot parse these).
python3 scripts/mule-graph.py -o graphify-out/mule-graph.json

# 3. Merge both into the graph.json that `graphify query` reads by default.
graphify merge-graphs graphify-out/graph.json graphify-out/mule-graph.json --out graphify-out/merged-graph.json > graphify-out/.merge.log 2>&1
mv graphify-out/merged-graph.json graphify-out/graph.json

# One summary line.
python3 -c "import json; g=json.load(open('graphify-out/graph.json')); print(f'graph-build: {len(g[\"nodes\"])} nodes, {len(g[\"links\"])} links')"
