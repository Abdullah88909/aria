---
name: aria-session
description: Open or close an ARIA learning session. Open = one seller question, one concept in plain words, and Abdullah's own prediction before any evidence. Close = the evidence, Abdullah's own-words explanation, and the next question, saved to docs/learning/. Use at the start and end of each piece of work, or when Abdullah says "let's start" or "wrap up".
disable-model-invocation: true
model: sonnet
effort: medium
---

# aria-session

Built from the ARIA handoff §2 (how Abdullah wants to learn) and ECC `commands/save-session.md`
(github.com/affaan-m/ECC, MIT, commit 4adeee6). Changed for ARIA: the log lives in the repo
(`docs/learning/`), not in `~/.claude`, and records a prediction and an own-words explanation.

## Open (`/aria-session open <topic>`)

1. **Seller question.** One sentence a seller would actually ask, tied to the work
   (for example: "If ARIA says 'Contact', how do I know the test that checked that rule really ran?").
2. **One concept.** Explain one idea in plain words, in at most five sentences, using the real file
   and line. Define any new term. No second concept.
3. **Ask for a prediction.** One specific question with an answer that the evidence will confirm or
   refute ("What exit code will the script return when one check fails?"). Then **stop and wait**.
   Do not show the evidence first.

## Close (`/aria-session close`)

1. **Evidence.** The real command and its real output (trimmed). Say what it proves and what it does not.
2. **Compare.** Was the prediction right? If not, why, in one or two sentences.
3. **Own words.** Ask Abdullah to explain the change in two or three sentences, as if to a Salesforce
   engineer. Wait. Record their words as written, without improving them.
4. **Next question.** One seller question for the next session.
5. **Save** `docs/learning/YYYY-MM-DD-<topic>.md` with the template below, and update the
   `Open phase:` line in `docs/learning/README.md` if the phase changed.

## Template

```markdown
# <date> — <topic>

- Phase: <n — name>
- Seller question: ...
- Concept: ...
- Prediction (Abdullah): "..."            <- their words; "not given" if skipped
- Evidence: `<command>` → <result>; proves ...; does not prove ...
- Prediction vs evidence: ...
- Own words (Abdullah): "..."             <- their words; "not given" if skipped
- Next question: ...
- Commit: <sha>
```

Never write Abdullah's prediction or explanation for them. If they skip it, write "not given".
