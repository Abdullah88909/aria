%dw 2.0
// How many more Clay results to ask for when the first result is not a clear match (0.7.1).
// Reads the optional clay.lookup.extraResults property (default 9, so up to 10 results per unclear lookup); kept between 1 and 20.
// Each extra result uses Clay quota, so this stays small.
output application/java
// Bring in "try", which turns a crash into a {success, result} answer.
import try from dw::Runtime
// The property as a number, or 9 if it is missing or not a number.
var wanted = try(() -> (p('clay.lookup.extraResults') default "9") as Number).result default 9
---
// Keep it between 1 and 20, whole numbers only.
max([1, min([20, floor(wanted as Number)]) default 9]) default 9
