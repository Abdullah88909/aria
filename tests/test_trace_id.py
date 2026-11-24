#!/usr/bin/env python3
# AC-111: verify that ask.xml contains all 4 required log milestones, each carrying correlation_id=.
# This is an offline static check — no Mule runtime needed.
import os, re, sys

REPO = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ask_xml = os.path.join(REPO, 'aria-mule', 'src', 'main', 'mule', 'ask.xml')
main_xml = os.path.join(REPO, 'aria-mule', 'src', 'main', 'mule', 'main.xml')

fails = []
def check(name, cond):
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond:
        fails.append(name)

ask_text  = open(ask_xml).read()
main_text = open(main_xml).read()

# AC-111: each milestone must appear in ask.xml and carry correlation_id=.
milestones = [
    ('ARIA ask received',  '"ARIA ask received'),
    ('ARIA model call',    '"ARIA model call'),
    ('ARIA tool',          '"ARIA tool'),
    ('ARIA ask answered',  '"ARIA ask answered'),
]
for label, pattern in milestones:
    present = pattern in ask_text
    check(f'AC-111: milestone "{label}" present in ask.xml', present)
    if present:
        # Find the logger line containing the milestone and confirm it has correlation_id=.
        for line in ask_text.splitlines():
            if pattern in line:
                check(f'AC-111: milestone "{label}" carries correlation_id', 'correlation_id' in line)
                break

# AC-108: main.xml sets X-Aria-Trace-ID header for non-health routes.
check('AC-108: main.xml sets X-Aria-Trace-ID header', 'X-Aria-Trace-ID' in main_text)
check('AC-108: trace header guarded by requestPath != /health check', "requestPath != '/health'" in main_text)

# AC-109: ask.xml forwards X-Aria-Trace-ID to Anthropic.
check('AC-109: ask.xml sends X-Aria-Trace-ID to Anthropic', "'X-Aria-Trace-ID': correlationId" in ask_text)

print('RESULT:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
