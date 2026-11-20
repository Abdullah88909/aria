# ADR-0002: Runtime model for interpretation and drafting

**Date:** 2026-11-20
**Status:** Accepted
**Decided by:** Abdullah

## Context

ARIA currently uses a third-party AI gateway (the "free model") for ICP interpretation,
signal extraction, and draft generation. The question is whether to switch the runtime to
the Claude API, and if so, when.

Quality is the priority. Cost is not a constraint at ARIA's volume (~15 accounts/day for a
3-rep team): Claude Haiku + Sonnet costs approximately $20–30/month in production.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| Keep free model, defer decision to Phase 6 eval | No new integration; zero additional cost | Quality unknown; no structured output guarantees; no tool use; model deprecation is a risk with no fallback plan |
| Switch to Claude API from Phase 2 | Structured output, tool use, prompt caching; predictable quality; aligns with the harness; Haiku for extraction, Sonnet for drafting and interpretation | Requires API key and credits setup before Phase 2 |
| Run both in parallel (shadow mode) | Direct comparison on real cases | Double cost during eval; adds complexity before a baseline exists |

## Decision

Use the Claude API from Phase 2 onward.

- **Extraction** (entities, dates, facts from fetched pages): Claude Haiku
- **Interpretation, ICP drafting, signal explanation**: Claude Sonnet
- **Email drafting**: Claude Sonnet

The free model is removed. The eval in Phase 6 still runs — it compares the pipeline
with and without the separate verifier (ADR-0003), not model variants.

If the API is unreachable at runtime, the flow surfaces an explicit error rather than
falling back silently to a lower-quality model.

## Consequences

- Abdullah will add Anthropic API credits at the start of Phase 2 (console.anthropic.com;
  $20 initial top-up covers months of usage at ARIA's volume).
- The API key is stored in Mule secrets — never in a committed `.env` file.
- Phase 2 integration work includes: replace the free model gateway calls, add prompt
  caching on the ICP and system prompt, structured output for extraction, tool use for
  the verifier step.
- If the free model is currently doing work that Claude cannot replicate (e.g. a
  provider-specific capability), document it before Phase 2 begins.
