%dw 2.0
// 0.9.0 Monitor: what changed for one account since the last check? Fixed rules, no AI.
// Input: vars.watchEntry.last (the old snapshot, or null on the first check), vars.snapshot (new), vars.brief (for evidence).
// Output: a list of alerts {id, domain, company, kind, title, detail, source_url, verdict, at}.
output application/java
// Old and cur.
var old = vars.watchEntry.last
var cur = vars.snapshot
// The brief, for evidence and links.
var b = vars.brief default {}
// One signal from the brief.
fun sig(name) = ((b.signals default []) filter ((s) -> s.signal == name))[0] default {}
// The name to show.
var who = (cur.company default vars.watchEntry.domain) as String
// Friendly signal names.
var names = {funding: "Funding", hiring_surge: "Hiring", news_mentions: "News"}
// Build one alert.
fun alert(kind, title, detail, url) = {id: uuid(), domain: vars.watchEntry.domain, company: cur.company default null, kind: kind, title: title, detail: detail, source_url: url, verdict: cur.verdict, at: cur.checked_at}
// A good or great fit with hot timing.
var readyNow = ((cur.fit == "strong") or (cur.fit == "mid")) and (cur.timing == "hot")
// Timing signals that got stronger since the last check.
var stronger = if (old == null) [] else (["funding", "hiring_surge", "news_mentions"] filter ((n) -> (cur.strengths[n] default 0) > (old.strengths[n] default 0)))
---
// First check: say so only when the account is ready now.
(if ((old == null) and readyNow) [alert("ready_now", who ++ " is ready now", (cur.verdict default "") as String, sig("funding").source_url default sig("news_mentions").source_url default null)] else [])
// The verdict changed.
++ (if ((old != null) and (old.verdict != cur.verdict)) [alert(if (readyNow) "ready_now" else "verdict_changed", who ++ ": " ++ ((cur.verdict default "unknown") as String), "Was: " ++ ((old.verdict default "unknown") as String), null)] else [])
// A timing signal got stronger.
++ (stronger map ((n) -> alert("signal_up", who ++ ": " ++ (names[n] as String) ++ " signal got stronger", (sig(n).evidence default "") as String, sig(n).source_url default null)))
// Same strength, but a newer funding date: a new round.
++ (if ((old != null) and (cur.funding_as_of != null) and (old.funding_as_of != null) and (cur.funding_as_of > old.funding_as_of) and (not (stronger contains "funding"))) [alert("new_funding", who ++ ": new funding news", (sig("funding").evidence default "") as String, sig("funding").source_url default null)] else [])
