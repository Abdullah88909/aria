#!/usr/bin/env python3
# Canary for weak point #1: a failing DataWeave check must make tests/aria-dwtest.py exit 1.
# Why: CI trusts exit codes, not the words "FAIL" in a log. If the script exits 0 on a failure,
# CI stays green while a rule is broken.
# How: copy the DataWeave folder, break ONE rule on purpose (the watch feed keeps 49 alerts
# instead of 50), run the real test script against the copy, and check three things.
# This file is judge-owned: a build loop cannot edit it (see .claude/hooks/guard-goalposts.sh).
# Run: python3 tests/test_dwtest_exit.py     (exit 0 = canary passed, exit 1 = canary failed)
import os, shutil, subprocess, sys, tempfile

# Repo root = the folder above tests/.
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The real DataWeave scripts.
DW_DIR = os.path.join(REPO, 'aria-mule', 'src', 'main', 'resources', 'dw')
# The one script we break, and the check that should catch it.
TARGET = 'watch-feed-update.dwl'
CHECK = '0.9.0 watch feed: new alerts first, capped at 50'

# Work in a throwaway folder so the real code is never touched.
tmp = tempfile.mkdtemp(prefix='aria-canary-')
broken = os.path.join(tmp, 'dw')
shutil.copytree(DW_DIR, broken)

# Break the rule: keep 49 alerts instead of 50.
path = os.path.join(broken, TARGET)
src = open(path).read()
# Guard: if the rule changed shape, the canary must say so instead of silently testing nothing.
if src.count(', 50)') != 1:
    print(f'CANARY BROKEN: expected exactly one ", 50)" in {TARGET}; update this canary.')
    sys.exit(1)
open(path, 'w').write(src.replace(', 50)', ', 49)'))

# Ensure ARIA_DW_BIN is set so the subprocess can locate the DW binary even without a login shell.
# verify.sh adds ~/.local/bin to PATH; a subprocess spawned from Python may not inherit that.
if 'ARIA_DW_BIN' not in os.environ:
    candidate = shutil.which('dw') or os.path.expanduser('~/.local/bin/dw')
    if os.path.isfile(candidate):
        os.environ['ARIA_DW_BIN'] = candidate

# Run the real test script against the broken copy (ARIA_DW_DIR tells it where the scripts are).
env = dict(os.environ, ARIA_DW_DIR=broken)
r = subprocess.run([sys.executable, os.path.join(REPO, 'tests', 'aria-dwtest.py')],
                   capture_output=True, text=True, env=env)
out = r.stdout + r.stderr
# The RESULT line is the script's last line on stdout (the dw CLI may write notes to stderr).
lines = [l for l in r.stdout.splitlines() if l.strip()]
shutil.rmtree(tmp, ignore_errors=True)

# The three things that must be true.
checks = [
    # 1. The broken rule is reported as a failed check (it ran, it did not crash).
    (f'FAIL {CHECK}' in out, f'the output contains "FAIL {CHECK}"'),
    # 2. The script ran to the end and counted exactly one failure (nothing else broke by accident).
    (bool(lines) and lines[-1].startswith('RESULT: 1 FAILED'), 'the last line is "RESULT: 1 FAILED ..."'),
    # 3. The point of it all: the exit code says failure.
    (r.returncode == 1, f'the exit code is 1 (got {r.returncode})'),
]
for ok, what in checks:
    print(('PASS ' if ok else 'FAIL ') + what)

# The canary's own exit code: 0 only if all three hold.
bad = sum(1 for ok, _ in checks if not ok)
print('RESULT: canary ' + ('PASS' if not bad else f'FAIL ({bad} of 3)'))
sys.exit(1 if bad else 0)
