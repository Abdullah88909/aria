%dw 2.0
// Read the ICP (ideal customer profile) settings from src/main/resources/icp.json inside the app.
// Kept as data so the ICP can change without touching code.
output application/java
---
// The whole file as a plain Mule object: {name, version, data_note, tiers, criteria}.
readUrl("classpath://icp.json", "application/json")
