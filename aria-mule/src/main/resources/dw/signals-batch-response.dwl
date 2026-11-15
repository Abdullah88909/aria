%dw 2.0
// Build the reply for POST /api/v1/signals.
output application/json
---
{
  // One row per domain: {domain, company, signals, summary, clay_error?, match_warning?, error?}.
  results: vars.signalRows default [],
  // How many Tavily searches were made (1 basic credit each).
  tavily_calls: vars.tavilyCalls default 0,
  // Reminder about data limits.
  data_note: "Signals come from fixed keyword and date rules over Tavily web results and Clay data. The AI also reads the results, but its findings only count when Mule finds the exact quote in the source (method ai_verified). not_available means unknown, not negative. Web and Clay data can be incomplete or out of date.",
  // Trace ID for support.
  correlation_id: correlationId
}
