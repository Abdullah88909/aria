%dw 2.0
output application/java
---
(vars.discoverConfig - "provider") ++ {provider:"exa"}
