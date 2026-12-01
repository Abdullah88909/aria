%dw 2.0
output application/java
// Apply only the validated provider selection.
---
(vars.discoverConfig - 'provider') ++ {provider:vars.sellerPlan.provider}
