%dw 2.0
// Extra rule for AI drafts only (saved profiles may skip it): every criterion needs a reason, there must be 1+ pain points and (0.7.6) an industry criterion.
// Input: vars.icpCheck from icp-validate.dwl. Output: the same {ok, errors, icp}, failing if a reason or pain points are missing.
output application/java
// The validator's answer.
var c = vars.icpCheck
// Criteria in the clean draft that have no reason.
var noReason = if (c.ok) ((c.icp.criteria default []) filter ((x) -> x.reason == null)) map ((x) -> x.id as String) else []
// 0.7.6: AI drafts must score industry, so a draft without an industry criterion is sent back for a retry.
var noIndustry = c.ok and isEmpty((c.icp.criteria default []) filter ((x) -> x.id == "industry"))
// Missing pain points?
var noPain = c.ok and isEmpty(c.icp.pain_points default [])
// The extra problems.
var extra = (if (isEmpty(noReason)) [] else ["every criterion needs a reason (missing for: " ++ (noReason joinBy ", ") ++ ")"]) ++ (if (noPain) ["pain_points must list 3 to 6 buyer pain points"] else []) ++ (if (noIndustry) ["include the industry criterion (id industry, type keyword_groups, field industry)"] else [])
---
// Valid only if the validator passed and nothing extra is missing.
if (not c.ok) c else if (isEmpty(extra)) c else {ok: false, errors: extra, icp: null}
