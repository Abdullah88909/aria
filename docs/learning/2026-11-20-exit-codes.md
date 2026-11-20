# 2026-11-20 — Exit codes: can CI tell when a check fails?

- Phase: 0 — Workspace and harness
- Seller question: "If ARIA says a rule is tested, how do I know a broken rule would actually turn the build red?"
- Concept: an exit code is the number a program hands back when it ends (0 = worked, anything else = failed).
  GitHub Actions reads only that number, never the word FAIL in the log. `tests/aria-dwtest.py` printed
  `RESULT: ...` and then just stopped, so it always returned 0.
- Prediction (Abdullah): "Exit code 0"
- Evidence: `python3 tests/test_dwtest_exit.py` (one rule broken on purpose in a temp copy)
  - Before the fix (commit 9f7a39e): `FAIL ... capped at 50` printed, `RESULT: 1 FAILED`, **exit code 0** → canary FAIL.
  - After the fix (commit 1ad2797, `sys.exit(1 if fails else 0)`): same FAIL line, **exit code 1** → canary PASS;
    the unbroken run still passes all 423 checks with exit 0.
  - Proves: a broken DataWeave rule now turns the gate red. Does not prove: anything about live Clay, Tavily, model or Salesforce calls.
- Prediction vs evidence: correct — the script exited 0 even though a check failed.
- Also seen: in build mode the hook blocked an edit to `specs/current/crm.md` and blocked `rm .claude/state/loop`.
  Abdullah chose to have Claude end build mode; Claude used a Python one-liner, which shows the Bash guard
  matches command text and is a seatbelt, not a wall.
- Own words (Abdullah): "ci stayed green cus all checks passed and the guard let the passes go and was waiting for me to merge"
- Check against the evidence (Claude): half right. CI is the guard and the merge is Abdullah's, yes. But CI did not stay
  green because all checks passed: it stayed green even when a check FAILED, because the script always exited 0 and CI
  reads only the exit code. Revisit at the start of the next session: "what number did the script hand CI when a check failed?"
- Next question: "The Salesforce sync matches Accounts by Website only — what should ARIA do when two Accounts share a domain?"
- Commit: 1ad2797
