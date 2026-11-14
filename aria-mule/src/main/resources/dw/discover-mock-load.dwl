%dw 2.0
// The mock provider's reply: fictional companies on .example domains, in Clay's documented run-reply shape (no Clay results used).
output application/json
---
readUrl("classpath://mock/clay-discover-mock.json", "application/json")
