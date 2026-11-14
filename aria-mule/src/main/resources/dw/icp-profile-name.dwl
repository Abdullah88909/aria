%dw 2.0
// Check a saved-ICP profile name (from the URL path or a request): lower-case letters, digits and hyphens, 2-40 characters.
// "default" and "likely-mulesoft-buyer" mean the built-in icp.json and can never be saved over or deleted.
output application/java
// The raw name: vars.profileName (tool or body) or the last part of the URL path.
var raw = if (vars.profileName is String) vars.profileName as String else if ((attributes.requestPath default "") startsWith "/api/v1/icp/profiles/") (attributes.requestPath as String)[sizeOf("/api/v1/icp/profiles/") to -1] else ""
// Trimmed and lower-case.
var name = lower(trim(raw))
// Names that mean the built-in default.
var defaultNames = ["default", "likely-mulesoft-buyer"]
---
{
  // true if the name has the allowed shape.
  ok: name matches /[a-z0-9][a-z0-9\-]{1,39}/,
  // The tidied name (shown back cut to 40 characters when wrong).
  name: if (sizeOf(name) > 40) name[0 to 39] else name,
  // true if it names the built-in default ICP.
  isDefault: defaultNames contains name
}
