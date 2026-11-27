---
name: aria-verify
description: Run every ARIA verification gate (hook tests, exit-code canary, DataWeave checks, web type check, Mule package) and report one PASS/FAIL/SKIP table. Use after any change, before opening a PR, and as the judge of a /goal or build loop.
model: haiku
effort: low
---

# aria-verify

Adapted from ECC `skills/verification-loop` (github.com/affaan-m/ECC, MIT, commit 4adeee6).
Changed for ARIA: the gates live in one script, `scripts/verify.sh`, so this skill and CI
run the same checks and a red result means the same thing in both places.

## Run

```bash
bash scripts/verify.sh                 # all gates
bash scripts/verify.sh dw canary       # only some gates (names: hooks canary dw web mule)
```

The script's **exit code is the verdict**. Do not read PASS from the output if the exit code is not 0.

## Rules

1. Run the script; do not re-implement gates by hand or summarise from memory.
2. Report the table exactly as printed, then a short "what this proves / what it does not" note:
   - `dw` PASS proves the DataWeave scripts give the expected outputs for fixture inputs.
     It does not prove a live Clay, Tavily, model or Salesforce call works.
   - `mule` PASS proves the app packages. It does not prove it starts or deploys.
   - SKIP is not PASS. Name what is missing (for example, a working Java 17 for `mule`).
3. On FAIL: show the first failing line from the gate's log, then stop. Fix in a separate step.
   Never weaken, delete or skip a check to turn a gate green.
4. Target acceptance (from ECC): local gates never prove a deployed environment works.
   Report CloudHub / Salesforce org checks separately as VERIFIED, FAILED or NOT PERFORMED.

## Output

```
ARIA VERIFY  (<branch> @ <sha>)
GATE     RESULT NOTE
hooks    PASS   RESULT: hooks ALL PASS
canary   PASS   ...
dw       PASS   RESULT: ALL PASS
web      SKIP   aria-web/node_modules missing (npm ci)
mule     SKIP   no working JAVA_HOME or mvn
OVERALL: ...
Target:  NOT PERFORMED (no deployed-environment check in this run)
```
