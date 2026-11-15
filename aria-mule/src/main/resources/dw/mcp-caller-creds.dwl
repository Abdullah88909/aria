%dw 2.0
// 0.8.0 MCP: who is calling? Reads the session id and the client_id / client_secret headers that the MCP Connector
// passes in additionalProperties (the HTTP headers of the request). Works for a new session (payload) and a tool call (attributes).
// Never log this variable: it holds the secret.
output application/java
// The connector's request info: payload on a new session, attributes on a tool call.
var req = if (payload is Object and (payload.sessionId != null)) payload else attributes
// The request headers (header names may arrive in any case).
var props = req.additionalProperties default {}
// Read one header by name, ignoring case; the first value if there are several.
fun header(name) = do {
  var hits = (props pluck ((v, k) -> {k: lower(k as String), v: v})) filter ((e) -> e.k == name)
  ---
  if (isEmpty(hits)) null else (if (hits[0].v is Array) (hits[0].v[0] default null) else hits[0].v) as String default null
}
---
{
  // The MCP session id the connector assigned.
  sessionId: req.sessionId default null,
  // The API Manager client id the caller sent.
  clientId: trim(header("client_id") default ""),
  // The secret (only used for the API Manager check; never stored or logged).
  clientSecret: trim(header("client_secret") default ""),
  // Both headers present and non-empty.
  present: (not isEmpty(trim(header("client_id") default ""))) and (not isEmpty(trim(header("client_secret") default "")))
}
