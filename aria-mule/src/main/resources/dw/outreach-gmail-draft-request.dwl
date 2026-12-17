%dw 2.0
// Builds the Gmail API drafts.create request body (AC-040).
// Encodes the email as RFC 2822, base64url (URL-safe base64, no padding).
// Input: vars.outreachSaveRequest = {subject, body, recipient}
//        vars.gmailSender = sender email address (from property gmail.senderEmail)
// Output: {message: {raw: String}} — the body for POST /gmail/v1/users/me/drafts
import toBase64 from dw::core::Binaries
output application/json
---
{
  message: {
    // RFC 2822 message, base64url encoded (replace +→-, /→_, strip =) per Gmail API spec
    raw: (toBase64((
      (if (vars.approvedMessageId != null) "Message-ID: <" ++ vars.approvedMessageId ++ ">\r\n" else "") ++
      (if (not isEmpty(vars.outreachSaveRequest.recipient default "")) "To: " ++ vars.outreachSaveRequest.recipient ++ "\r\n" else "") ++
      "Subject: " ++ vars.outreachSaveRequest.subject ++ "\r\n" ++
      "MIME-Version: 1.0\r\n" ++
      "Content-Type: text/plain; charset=UTF-8\r\n" ++
      "\r\n" ++
      vars.outreachSaveRequest.body
    ) as Binary {encoding: "UTF-8"}))
      replace /\+/ with "-"
      replace /\// with "_"
      replace /=/ with ""
  }
}
