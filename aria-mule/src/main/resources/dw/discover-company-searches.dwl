%dw 2.0
output application/java
import divideBy from dw::core::Arrays
var intent = vars.icp.intent default {}
var stages = (intent.stages default []) distinctBy $
var budget = min([100, 2 * (vars.discoverRequest.limit default 10)])
// Divide the existing candidate allowance across at most three searches.
var count = max([1, min([3, sizeOf(stages), budget])])
var groups = if (isEmpty(stages)) [[]] else stages divideBy ceil(sizeOf(stages) / count)
var places = vars.clayQuery.used.countries default []
// For stage searches use verifiable requirements instead of the seller's product description.
var requirements = (intent.industries default []) ++ places ++ (intent.other default []) ++ [
  if (intent.minEmployees != null) ("at least " ++ (intent.minEmployees as String) ++ " employees") else null,
  if (intent.maxEmployees != null) ("at most " ++ (intent.maxEmployees as String) ++ " employees") else null
]
---
groups map ((group, i) -> {
  query: if (isEmpty(group)) ([vars.companySearchText,vars.sellerPlan.focus] filter ($ != null)) joinBy ". " else
    ((["Private companies whose latest venture round is " ++ (group joinBy " or ")] ++ ([vars.sellerPlan.focus] filter ($ != null)) ++ (requirements filter ($ != null))) joinBy ". "),
  limit: floor(budget / sizeOf(groups)) + (if (i < mod(budget, sizeOf(groups))) 1 else 0)
})
