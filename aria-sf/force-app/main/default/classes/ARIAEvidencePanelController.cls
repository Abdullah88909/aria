public with sharing class ARIAEvidencePanelController {

    // API Manager consumer credentials (Anypoint Exchange application "Salesforce").
    // These are API-consumer credentials only — they cannot deploy or admin the platform.
    private static final String MULE_BASE_URL      = 'https://aria-mule-ma-qni36i.5sc6y6-1.usa-e2.cloudhub.io';
    private static final String MULE_CLIENT_ID     = 'd0c958fadb074a9a87443f37045e35e6';
    private static final String MULE_CLIENT_SECRET = '64436d0229ce4B0dAa28843A84Ae9A19';

    // Builds a pre-configured HttpRequest for the ARIA Mule API.
    // Credentials go in headers — the API Manager Client ID Enforcement policy reads headers.
    private static HttpRequest muleRequest(String path, String method, Integer timeoutMs) {
        HttpRequest req = new HttpRequest();
        req.setEndpoint(MULE_BASE_URL + path);
        req.setMethod(method);
        req.setHeader('client_id', MULE_CLIENT_ID);
        req.setHeader('client_secret', MULE_CLIENT_SECRET);
        req.setTimeout(timeoutMs);
        return req;
    }

    // Returns the most recent Recommendation for the Account, with child Evidence Items
    // and Corrections. Returns null when no Recommendation exists (AC-038).
    @AuraEnabled(cacheable=true)
    public static ARIA_Recommendation__c getLatestRecommendation(Id accountId) {
        List<ARIA_Recommendation__c> recs = [
            SELECT Id, Account__c, Run_At__c,
                   Fit__c, Timing__c, Evidence_Coverage__c, Relationship__c,
                   Action__c, Route__c, What_Would_Change__c,
                   ARIA_Why_Moved__c, ARIA_Trace_ID__c,
                   (SELECT Id, Item_Type__c, Entity__c, Event_Date__c, Publication_Date__c,
                           Source_URL__c, Passage__c, Extraction_Method__c,
                           Verification_Status__c, Supplied_By__c
                    FROM   Evidence_Items__r
                    ORDER BY CreatedDate ASC),
                   (SELECT Id, Corrected_Evidence_Item__c, Reason__c,
                           Corrected_By__r.Name, Corrected_At__c,
                           Action_Before__c, Action_After__c
                    FROM   Corrections__r
                    ORDER BY Corrected_At__c DESC)
            FROM   ARIA_Recommendation__c
            WHERE  Account__c = :accountId
            ORDER BY Run_At__c DESC NULLS LAST
            LIMIT  1
        ];

        return recs.isEmpty() ? null : recs[0];
    }

    // Returns the most recent Draft or Approved outreach record for the Account's domain (AC-051).
    // Derives the domain from Account.Website by stripping protocol and www prefix.
    @AuraEnabled(cacheable=true)
    public static ARIA_Outreach__c getLatestOutreach(Id accountId) {
        List<Account> accs = [SELECT Website FROM Account WHERE Id = :accountId LIMIT 1];
        if (accs.isEmpty() || String.isBlank(accs[0].Website)) {
            return null;
        }

        // Strip protocol and www to match the domain stored in ARIA_Outreach__c.Domain__c.
        String domain = accs[0].Website.toLowerCase()
            .removeStart('https://')
            .removeStart('http://')
            .removeStart('www.');
        // Strip any path after the hostname.
        if (domain.contains('/')) {
            domain = domain.substringBefore('/');
        }
        domain = domain.trim();
        if (String.isBlank(domain)) {
            return null;
        }

        List<ARIA_Outreach__c> records = [
            SELECT Id, Status__c, Subject__c, Draft_Text__c,
                   Recipient__c, Domain__c, Epoch__c,
                   Draft_Hash__c, Approved_At__c, Approved_By__c
            FROM   ARIA_Outreach__c
            WHERE  Domain__c = :domain
            AND    Status__c IN ('Draft', 'Approved')
            ORDER BY Epoch__c DESC NULLS LAST, CreatedDate DESC
            LIMIT  1
        ];
        return records.isEmpty() ? null : records[0];
    }

    // Only contacts attached to the selected CRM account can receive a prepared draft.
    @AuraEnabled(cacheable=true)
    public static List<Contact> outreachContacts(Id accountId) {
        // Keep named Apollo contacts visible even when Apollo has no email; sending still requires an address.
        Set<Id> eligible = new Map<Id,Contact>([SELECT Id FROM Contact WHERE AccountId=:accountId AND HasOptedOutOfEmail=false]).keySet();
        return [SELECT Id, Name, Title, Email FROM Contact WHERE Id IN :eligible WITH USER_MODE ORDER BY Name LIMIT 100];
    }

    // Use the saved task's actual draft text and the authenticated Salesforce rep's mailbox.
    @AuraEnabled
    public static String prepareLoggedDraft(Id accountId, Id contactId, Id taskId) {
        Contact recipient;
        String accountWebsite;
        if (contactId != null) {
            if ([SELECT count() FROM Contact WHERE AccountId=:accountId AND Id=:contactId AND HasOptedOutOfEmail=false] != 1) throw new AuraHandledException('Choose an eligible contact at this account.');
            recipient = [SELECT Email,FirstName,Name,Account.Website FROM Contact WHERE AccountId = :accountId AND Id = :contactId WITH USER_MODE LIMIT 1];
            accountWebsite = recipient.Account.Website;
        } else {
            List<Account> accounts = [SELECT Website FROM Account WHERE Id = :accountId WITH USER_MODE LIMIT 1];
            if (accounts.isEmpty()) throw new AuraHandledException('Could not find this Salesforce account.');
            accountWebsite = accounts[0].Website;
            recipient = new Contact(Email=null);
        }
        Task saved = [SELECT Subject,Description FROM Task WHERE WhatId = :accountId AND Id = :taskId WITH USER_MODE LIMIT 1];
        Id rep = UserInfo.getUserId();
        List<Opportunity> ownedElsewhere = [SELECT Owner.Name FROM Opportunity WHERE AccountId = :accountId AND IsClosed = false AND OwnerId != :rep WITH USER_MODE LIMIT 1];
        if (!ownedElsewhere.isEmpty()) throw new AuraHandledException('Coordinate this outreach with the opportunity owner, ' + ownedElsewhere[0].Owner.Name + '.');
        String entry = saved.Description;
        String boundary = entry != null && entry.contains('\n\nARIA EMAIL DRAFT\nSubject: ')
            ? '\n\nARIA EMAIL DRAFT\nSubject: '
            : '\n\nAPPROVED EMAIL\nSubject: ';
        if (entry == null || !saved.Subject.startsWith('ARIA:') || !entry.contains(boundary) || entry.indexOf(boundary) != entry.lastIndexOf(boundary)) {
            throw new AuraHandledException('Choose the ARIA task containing the reviewed email.');
        }
        String mail = entry.substringAfter(boundary);
        String subject = mail.substringBefore('\n\n');
        String body = mail.substringAfter('\n\n');
        if (contactId != null && !String.isBlank(recipient.FirstName)) {
            String greeting = 'Hi ' + recipient.FirstName.trim() + ',';
            String firstLine = body.substringBefore('\n');
            if (firstLine.startsWith('Hi ') || firstLine.startsWith('Hello ') || firstLine.startsWith('Dear ')) {
                body = greeting + (body.contains('\n') ? body.substringAfter('\n') : '');
            } else {
                body = greeting + '\n\n' + body;
            }
        }
        if (String.isBlank(body) || String.isBlank(subject) || subject.contains('\n') || subject.contains('\r') || String.isBlank(accountWebsite)) throw new AuraHandledException('The task has no usable outreach draft.');
        HttpRequest req = muleRequest('/api/v1/outreach/save','POST',60000);
        req.setHeader('Content-Type','application/json');
        req.setBody(JSON.serialize(new Map<String,Object>{'domain'=>accountWebsite.toLowerCase().removeStart('https://').removeStart('http://').removeStart('www.').substringBefore('/'),
            'subject'=>subject,'body'=>body,'recipient'=>recipient.Email,'draftOnly'=>true,'sfUserId'=>UserInfo.getUserId(),
            'correlationId'=>String.valueOf(saved.Id)+'-'+String.valueOf(contactId)+'-'+UserInfo.getUserId()}));
        HttpResponse response = new Http().send(req);
        if (response.getStatusCode() != 201) throw new AuraHandledException('Could not prepare this draft. Check the connected Gmail account and permitted test recipient.');
        return response.getBody();
    }

    @AuraEnabled(cacheable=true)
    public static List<Task> recentDraftTasks(Id accountId) {
        List<Task> tasks = [SELECT Id,Subject,Description FROM Task WHERE WhatId = :accountId AND Subject LIKE 'ARIA:%' WITH USER_MODE ORDER BY CreatedDate DESC LIMIT 30];
        List<Task> drafts = new List<Task>();
        // Return the saved message as well as the label so the Account panel can show
        // the draft immediately after CRM sync, before a contact-specific Gmail draft exists.
        for (Task entry : tasks) if (entry.Description != null && (entry.Description.contains('\n\nARIA EMAIL DRAFT\nSubject: ') || entry.Description.contains('\n\nAPPROVED EMAIL\nSubject: '))) drafts.add(new Task(Id=entry.Id,Subject=entry.Subject,Description=entry.Description));
        return drafts;
    }

    // Calls Mule POST /api/v1/outreach/approve for the given record (AC-051).
    // Passes the approving user's Id so Mule can write Approved_By__c.
    // Requires Named Credential ARIA_Mule configured in Setup → Named Credentials.
    @AuraEnabled
    public static String approveOutreach(Id outreachId, String reviewedHash, Decimal reviewedEpoch, String reviewedRecipient) {
        HttpRequest req = muleRequest('/api/v1/outreach/approve', 'POST', 30000);
        req.setHeader('Content-Type', 'application/json');
        // Serialize so values are properly escaped — never string-build JSON manually.
        req.setBody(JSON.serialize(new Map<String, Object>{
            'id'         => String.valueOf(outreachId),
            'approvedBy' => UserInfo.getUserId(),
            'hash' => reviewedHash, 'epoch' => reviewedEpoch, 'recipient' => reviewedRecipient
        }));
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() == 200) {
            return res.getBody();
        }
        throw new AuraHandledException('Approve failed (' + res.getStatusCode() + ').');
    }

    // Calls Mule POST /api/v1/outreach/dispatch for the given record (AC-051).
    // Mule claims the record, calls Gmail drafts.send, and writes Delivered/Failed/Unknown.
    // Requires Named Credential ARIA_Mule configured in Setup → Named Credentials.
    @AuraEnabled
    public static String dispatchOutreach(Id outreachId) {
        HttpRequest req = muleRequest('/api/v1/outreach/dispatch', 'POST', 30000);
        req.setHeader('Content-Type', 'application/json');
        req.setBody(JSON.serialize(new Map<String, Object>{
            'id' => String.valueOf(outreachId)
        }));
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() == 200 || res.getStatusCode() == 202) {
            return res.getBody();
        }
        throw new AuraHandledException('Dispatch failed (' + res.getStatusCode() + ').');
    }

    // Returns the Google consent URL for the current rep (AC-053).
    // The LWC opens the URL in a pop-up; Google redirects back to the Mule callback, which stores the refresh token.
    @AuraEnabled
    public static String getGmailAuthUrl(String userId) {
        HttpRequest req = muleRequest('/api/v1/gmail/oauth/start?userId=' + EncodingUtil.urlEncode(userId, 'UTF-8'), 'GET', 10000);
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() == 200) {
            Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(res.getBody());
            return (String) body.get('url');
        }
        throw new AuraHandledException('Could not get Gmail auth URL (' + res.getStatusCode() + ').');
    }

    // Returns the rep's Gmail connection status as a JSON string: {connected, email?} (AC-057).
    // Not cacheable: the state changes after the OAuth pop-up completes.
    @AuraEnabled(cacheable=false)
    public static String getGmailConnectionStatus(String userId) {
        HttpRequest req = muleRequest('/api/v1/gmail/oauth/status?userId=' + EncodingUtil.urlEncode(userId, 'UTF-8'), 'GET', 10000);
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() == 200) {
            return res.getBody();
        }
        throw new AuraHandledException('Could not get Gmail status (' + res.getStatusCode() + ').');
    }

    // Removes the rep's stored refresh token (AC-057). Idempotent.
    @AuraEnabled
    public static String disconnectGmail(String userId) {
        HttpRequest req = muleRequest('/api/v1/gmail/oauth/token?userId=' + EncodingUtil.urlEncode(userId, 'UTF-8'), 'DELETE', 10000);
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() == 200 || res.getStatusCode() == 204) {
            return 'disconnected';
        }
        throw new AuraHandledException('Could not disconnect Gmail (' + res.getStatusCode() + ').');
    }

    // Inserts a Correction and updates the Recommendation's Action in one transaction.
    // On any failure the savepoint rolls everything back (AC-039).
    @AuraEnabled
    public static String submitCorrection(
        Id recommendationId,
        Id evidenceItemId,
        String overrideVerificationStatus,
        String reason,
        Id correctedById
    ) {
        if (String.isBlank(reason)) {
            throw new AuraHandledException('Reason is required.');
        }

        // Lock the Recommendation row for update to prevent concurrent correction races
        List<ARIA_Recommendation__c> recs = [
            SELECT Id, Fit__c, Timing__c, Evidence_Coverage__c,
                   Relationship__c, Action__c
            FROM   ARIA_Recommendation__c
            WHERE  Id = :recommendationId
            FOR UPDATE
        ];

        if (recs.isEmpty()) {
            throw new AuraHandledException('Recommendation not found.');
        }

        ARIA_Recommendation__c rec = recs[0];
        String actionBefore = rec.Action__c;
        String actionAfter  = ARIAActionRules.recomputeAfterCorrection(rec, overrideVerificationStatus);

        Savepoint sp = Database.setSavepoint();
        try {
            ARIA_Correction__c cor = new ARIA_Correction__c(
                Recommendation__c          = recommendationId,
                Corrected_Evidence_Item__c = evidenceItemId,
                Reason__c                  = reason,
                Corrected_By__c            = correctedById,
                Corrected_At__c            = DateTime.now(),
                Action_Before__c           = actionBefore,
                Action_After__c            = actionAfter
            );
            insert cor;

            rec.Action__c = actionAfter;
            update rec;

            return actionAfter;
        } catch (Exception e) {
            Database.rollback(sp);
            throw new AuraHandledException('Could not save correction. Please try again.');
        }
    }

    // Directly overrides the recommended action without rerunning the decision model (AC-092).
    // Writes a Correction record and updates Action__c + Route__c on the Recommendation.
    // Rolls back both writes if either fails (AC-095).
    @AuraEnabled
    public static String overrideAction(
        Id     recommendationId,
        String newAction,
        String reason
    ) {
        if (String.isBlank(reason)) {
            throw new AuraHandledException('Reason is required.');
        }

        // Allowed values match the ARIAAction picklist.
        Set<String> allowed = new Set<String>{ 'Contact', 'Research', 'Watch', 'Skip' };
        if (!allowed.contains(newAction)) {
            throw new AuraHandledException('Invalid action value.');
        }

        List<ARIA_Recommendation__c> recs = [
            SELECT Id, Action__c, Relationship__c
            FROM   ARIA_Recommendation__c
            WHERE  Id = :recommendationId
            FOR UPDATE
        ];

        if (recs.isEmpty()) {
            throw new AuraHandledException('Recommendation not found.');
        }

        ARIA_Recommendation__c rec = recs[0];
        String actionBefore = rec.Action__c;

        // Recompute Route__c from the new action and the existing Relationship__c (AC-093, AC-094).
        String newRoute = computeRoute(newAction, rec.Relationship__c);

        Savepoint sp = Database.setSavepoint();
        try {
            insert new ARIA_Correction__c(
                Recommendation__c          = recommendationId,
                Corrected_Evidence_Item__c = null,
                Reason__c                  = reason,
                Corrected_By__c            = UserInfo.getUserId(),
                Corrected_At__c            = DateTime.now(),
                Action_Before__c           = actionBefore,
                Action_After__c            = newAction
            );

            rec.Action__c = newAction;
            rec.Route__c  = newRoute;
            update rec;

            return newAction;
        } catch (Exception e) {
            Database.rollback(sp);
            throw new AuraHandledException('Could not save override. Please try again.');
        }
    }

    // Maps (action, relationship) to a Route__c picklist value (mirrors recommendation-route.dwl).
    private static String computeRoute(String action, String relationship) {
        if (action == 'Research') {
            return 'research_only';
        }
        if (action == 'Contact') {
            if (relationship == 'open_opportunity' || relationship == 'customer' || relationship == 'owned_and_active') {
                return 'warm_intro';
            }
            if (relationship == 'contact_opted_out') {
                return 'none';
            }
            return 'cold_outreach';
        }
        return 'none';
    }

    // AC-084: returns the running rep's top-5 accounts ranked by action priority (Contact first).
    // Uses WITH USER_MODE so the rep only sees records they own or whose Account they own.
    @AuraEnabled(cacheable=true)
    public static List<ARIA_Recommendation__c> getRepQueue(Id userId) {
        // Latest recommendation per Account for accounts owned by the running user.
        // ORDER BY action priority: Contact=1, Research=2, Watch=3, Skip=4.
        // ORDER BY run date descending; ActionComparator below re-sorts by action priority after dedup.
        List<ARIA_Recommendation__c> allRecs = [
            SELECT Id, Account__c, Account__r.Name,
                   Action__c, Route__c, What_Would_Change__c, Run_At__c
            FROM   ARIA_Recommendation__c
            WHERE  Account__r.OwnerId = :userId
            WITH   USER_MODE
            ORDER BY Run_At__c DESC NULLS LAST
            LIMIT  50
        ];
        // Keep only the latest recommendation per Account, then cap at 5.
        Map<Id, ARIA_Recommendation__c> byAccount = new Map<Id, ARIA_Recommendation__c>();
        for (ARIA_Recommendation__c r : allRecs) {
            if (!byAccount.containsKey(r.Account__c)) {
                byAccount.put(r.Account__c, r);
            }
        }
        List<ARIA_Recommendation__c> deduped = byAccount.values();
        // Sort by action priority again after dedup (Map doesn't preserve order).
        deduped.sort(new ActionComparator());
        // Cap at 5 without subList (returns List<Object> in some API versions).
        if (deduped.size() <= 5) {
            return deduped;
        }
        List<ARIA_Recommendation__c> top5 = new List<ARIA_Recommendation__c>();
        for (Integer i = 0; i < 5; i++) {
            top5.add(deduped.get(i));
        }
        return top5;
    }

    // Comparator for action priority: Contact < Research < Watch < Skip.
    private class ActionComparator implements Comparator<ARIA_Recommendation__c> {
        private Integer rank(String action) {
            if (action == 'Contact')  return 1;
            if (action == 'Research') return 2;
            if (action == 'Watch')    return 3;
            return 4;
        }
        public Integer compare(ARIA_Recommendation__c a, ARIA_Recommendation__c b) {
            return rank(a.Action__c) - rank(b.Action__c);
        }
    }
}
