%dw 2.0
// Discover settings from properties (0.7.1: moved out of the XML). Keys are never read out: only "is it set?" yes/no.
// Output: {provider, periodBudget, reserve, signalsMax, clayKeySet, aiKeySet, searchKeySet}.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// A whole number from a property, or the default when missing or not a number.
fun num(name, dflt) = try(() -> (p(name) default dflt) as Number).result default (dflt as Number)
// True when a key property has a non-blank value (the value itself is not kept).
fun isSet(name) = not isEmpty(trim((p(name) default "") as String))
---
{
  // Company-search provider: clay or mock (anything else is refused with 501).
  provider: lower(trim((p('discover.provider') default "clay") as String)),
  // Clay results discover may use per rolling 30 days.
  periodBudget: num('clay.discover.periodBudget', "10000"),
  // Results kept back for single-company lookups.
  reserve: num('clay.discover.reserve', "100"),
  // Companies that get buying signals per call.
  signalsMax: num('discover.signalsMax', "10"),
  // Clay key set?
  clayKeySet: isSet('clay.apiKey'),
  // AI gateway key set?
  aiKeySet: isSet('anthropic.apiKey'),
  // Tavily key set?
  searchKeySet: isSet('search.apiKey'),
  apolloKeySet: isSet('apollo.apiKey')
}
