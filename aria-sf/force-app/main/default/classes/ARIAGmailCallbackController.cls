// Visualforce controller for the Gmail OAuth callback page.
// Google redirects here (browser) with ?code=...&state=sfUserId.
// This controller calls Mule internally (Apex HTTP, headers) so the browser never touches Mule directly.
// That keeps the API Manager Client ID Enforcement policy intact (AC-054).
public with sharing class ARIAGmailCallbackController {

    private static final String MULE_BASE_URL      = 'https://aria-mule-ma-qni36i.5sc6y6-1.usa-e2.cloudhub.io';
    private static final String MULE_CLIENT_ID     = 'd0c958fadb074a9a87443f37045e35e6';
    private static final String MULE_CLIENT_SECRET = '64436d0229ce4B0dAa28843A84Ae9A19';

    // Result surfaced in the VF page template.
    public Boolean success   { get; private set; }
    public String  errorMsg  { get; private set; }
    public String  gmailEmail { get; private set; }

    public ARIAGmailCallbackController() {
        String code    = ApexPages.currentPage().getParameters().get('code');
        String state   = ApexPages.currentPage().getParameters().get('state'); // SF User Id
        String errParam = ApexPages.currentPage().getParameters().get('error');

        if (String.isNotBlank(errParam)) {
            success  = false;
            errorMsg = 'Google denied access: ' + errParam;
            return;
        }

        if (String.isBlank(code) || String.isBlank(state)) {
            success  = false;
            errorMsg = 'Missing code or state parameter.';
            return;
        }

        // Forward to Mule with credentials in headers — never in the URL.
        HttpRequest req = new HttpRequest();
        req.setEndpoint(MULE_BASE_URL + '/api/v1/gmail/oauth/callback'
            + '?code='  + EncodingUtil.urlEncode(code,  'UTF-8')
            + '&state=' + EncodingUtil.urlEncode(state, 'UTF-8'));
        req.setMethod('GET');
        req.setHeader('client_id',    MULE_CLIENT_ID);
        req.setHeader('client_secret', MULE_CLIENT_SECRET);
        req.setTimeout(15000);

        HttpResponse res = new Http().send(req);

        if (res.getStatusCode() == 200 || res.getStatusCode() == 302) {
            // Try to surface the email from a JSON body (Mule may return it).
            try {
                Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(res.getBody());
                gmailEmail = (String) body.get('email');
            } catch (Exception e) {
                gmailEmail = null;
            }
            success = true;
        } else {
            success  = false;
            errorMsg = 'Could not store Gmail token (HTTP ' + res.getStatusCode() + ').';
        }
    }
}
