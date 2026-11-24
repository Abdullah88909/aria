%dw 2.0
// AC-147: build a Slack incoming webhook payload for a monitor alert.
// Input: vars.monitorAlert {type, account, domain, message, evidence}
// Output: Slack webhook body {text, blocks}
output application/json

var alert    = vars.monitorAlert default {}
var account  = (alert.account default alert.domain default "unknown") as String
var message  = (alert.message  default "ARIA monitor alert") as String
var evidence = (alert.evidence default "") as String

// Block kit: one section block with the alert content.
var bodyText = "*" ++ account ++ "*: " ++ message
  ++ (if (sizeOf(evidence) > 0) "\n" ++ evidence else "")
---
{
  text: account ++ " — " ++ message,
  blocks: [
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": bodyText
      }
    }
  ]
}
