%dw 2.0
// Builds the Google OAuth 2.0 consent URL for Gmail access (AC-053).
// Input: vars.gmailUserId (Salesforce User ID passed as state)
//        p('google.clientId'), p('google.redirectUri')
// Output: String — the full consent URL
import encodeURIComponent from dw::core::URL
output application/java
---
"https://accounts.google.com/o/oauth2/v2/auth" ++
  "?client_id="     ++ encodeURIComponent(p('google.clientId') default '') ++
  "&redirect_uri="  ++ encodeURIComponent(p('google.redirectUri') default '') ++
  "&response_type=code" ++
  "&scope="         ++ encodeURIComponent("https://mail.google.com/") ++
  "&access_type=offline" ++
  "&prompt=consent" ++
  "&state="         ++ encodeURIComponent(vars.gmailUserId)
