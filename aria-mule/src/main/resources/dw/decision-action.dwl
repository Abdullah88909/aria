%dw 2.0
// Apply the six action rules (A3) in declared order. First match wins.
// Input: payload = {fit, timing, coverage, relationship, evidence_against}
//        vars.owner = owner name string when relationship is owned_and_active/customer/open_opportunity, else null.
// Output: {action, reason}
output application/java

var fit        = (payload.fit        default "unknown") as String
var timing     = (payload.timing     default "unknown") as String
var coverage   = (payload.coverage   default "thin")    as String
var relationship = (payload.relationship default "none") as String
var ea = if (payload.evidence_against is Array) payload.evidence_against else []
var owner = vars.owner

// Rule helpers.
var hasDisqualifier  = not isEmpty(ea filter ((e) -> e."type" == "disqualifier_hit"))
// Franchise authority or entity ambiguity makes buying authority unclear (rule 3).
var buyingUnclear    = not isEmpty(ea filter ((e) -> ["entity_ambiguity", "franchise_authority"] contains e."type"))
// Relationship types that route to the account owner (rule 1).
var ownerRelationships = ["customer", "open_opportunity", "owned_and_active"]

// Derive the action by evaluating rules in order.
var action =
  if (ownerRelationships contains relationship) "hand_to_owner"
  else if ((relationship == "opted_out") or hasDisqualifier) "skip"
  else if ((coverage == "thin") or buyingUnclear) "research"
  else if ((["strong", "mid"] contains fit) and (timing == "hot") and (coverage == "sufficient") and (isEmpty(ea))) "contact"
  else if (["strong", "mid"] contains fit) "watch"
  else "skip"

// Build the reason string.
var firstEa = if (isEmpty(ea)) null else ea[0]
var resolvePath =
  if (firstEa == null) "gather missing ICP data"
  else if (firstEa."type" == "entity_ambiguity") "confirm which entity is the prospect"
  else if (firstEa."type" == "franchise_authority") "identify who selects software centrally"
  else if (firstEa."type" == "stale_signal") "search for a fresh signal"
  else "resolve: " ++ (firstEa."type" default "unknown")

var reason =
  if (action == "hand_to_owner")
    "Route to owner" ++ (if ((owner != null) and (owner is String)) ": " ++ (owner as String) else "")
  else if (action == "skip" and relationship == "opted_out")
    "Contact opted out of outreach"
  else if (action == "skip" and hasDisqualifier)
    "Disqualifier confirmed: " ++ ((ea filter ((e) -> e."type" == "disqualifier_hit"))[0].detail default "disqualifier hit")
  else if (action == "skip")
    "Fit " ++ fit ++ " — does not meet contact threshold"
  else if (action == "research")
    "Coverage thin or buying authority unclear — most important unknown: " ++ (firstEa."type" default "fit criteria") ++ "; fastest path: " ++ resolvePath
  else if (action == "contact")
    "Fit " ++ fit ++ ", timing hot, coverage sufficient"
  else // watch
    "Fit " ++ fit ++ " but timing " ++ timing ++ " — would move to contact on a hot signal"

---
{
  action: action,
  reason: reason
}
