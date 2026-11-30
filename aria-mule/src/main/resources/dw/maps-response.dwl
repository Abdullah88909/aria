%dw 2.0
// Shape Google Maps MCP response into ARIA's location profile.
// Input: payload (raw JSON text string from Maps MCP, or object for tests)
// Output: {location_count, signal, strength, sample_addresses: [String] max 3, company}
output application/java
import try from dw::Runtime
import take from dw::core::Arrays

// Parse: accept both a raw JSON string and a pre-parsed object (for tests).
var parsed = try(() -> if ((payload is String) or (payload is Binary)) read(payload, "application/json") else payload)
var body   = if (parsed.success and (parsed.result is Object)) parsed.result else {}

// Results list from Google Places API (key can be "results" or "places").
var places      = if (body.results is Array) body.results else (if (body.places is Array) body.places else [])
var validPlaces = places filter ((pl) -> pl is Object)
var count       = sizeOf(validPlaces)

// Up to 3 sample addresses using take to avoid null on empty list (never log the full list).
fun addressOf(p) = if (p.formatted_address is String) p.formatted_address as String
                  else if (p.address         is String) p.address         as String
                  else ""
var sampleAddresses = (take(validPlaces, 3) map ((pl) -> addressOf(pl))) filter ((a) -> not isEmpty(a))

// Classify expansion signal (spec AC-129).
var signal   = if (count >= 2) "location_expansion" else if (count == 1) "single_location" else "unknown"

// Strength thresholds: count >= 6 → strong, 3-5 → moderate, 1-2 → weak, 0 → not_available.
var strength = if (count >= 6) "strong" else if (count >= 3) "moderate" else if (count >= 1) "weak" else "not_available"

// Company name from the Maps query or body.
var company  = if (body.query is String) body.query as String else ((vars.toolCall.query default "") as String)
---
{
  location_count:   count,
  signal:           signal,
  strength:         strength,
  sample_addresses: sampleAddresses,
  company:          company
}
