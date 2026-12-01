trigger ARIAOutreachGuard on ARIA_Outreach__c (before update, after update) {
    if (Trigger.isBefore) {
        // Re-check opt-outs at the moment of dispatch, including changes since approval.
        Set<String> candidates = new Set<String>();
        for (ARIA_Outreach__c row : Trigger.new) {
            if (row.Status__c == 'Claimed' && row.Dispatch_Claim__c != Trigger.oldMap.get(row.Id).Dispatch_Claim__c && row.Recipient__c != null) candidates.add(row.Recipient__c);
        }
        Set<String> optedOut = new Set<String>();
        if (!candidates.isEmpty()) {
            for (Contact person : [SELECT Email FROM Contact WHERE Email IN :candidates AND HasOptedOutOfEmail = true]) optedOut.add(person.Email.toLowerCase());
        }
        for (ARIA_Outreach__c draft : Trigger.new) {
            ARIA_Outreach__c prior = Trigger.oldMap.get(draft.Id);
            Boolean edited = draft.Recipient__c != prior.Recipient__c || !String.valueOf(draft.Subject__c).equals(String.valueOf(prior.Subject__c))
                || !String.valueOf(draft.Draft_Text__c).equals(String.valueOf(prior.Draft_Text__c)) || draft.Domain__c != prior.Domain__c
                || draft.Gmail_Draft_Id__c != prior.Gmail_Draft_Id__c;
            if (draft.Status__c == 'Draft' && prior.Status__c != 'Draft' && prior.Status__c != 'Approved') {
                draft.addError('This delivery or hold cannot be reopened. Review its history.');
                continue;
            }
            if (!edited && (draft.Draft_Hash__c != prior.Draft_Hash__c || draft.Epoch__c != prior.Epoch__c)) {
                draft.addError('The draft revision can only change when its contents change.');
                continue;
            }
            if (edited) {
                if (String.isBlank(draft.Subject__c) || String.isBlank(draft.Draft_Text__c) || draft.Subject__c.contains('\r') || draft.Subject__c.contains('\n')) {
                    draft.addError('A single-line subject and a message are required.');
                    continue;
                }
                if (prior.Status__c != 'Draft' && prior.Status__c != 'Approved') {
                    draft.addError('Create a new draft after dispatch or a hold.');
                    continue;
                }
                // A recipient or text change requires a new review of the exact revision.
                draft.Epoch__c = (prior.Epoch__c == null ? 0 : prior.Epoch__c) + 1;
                draft.Draft_Hash__c = EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',
                    Blob.valueOf(draft.Subject__c.trim() + '\n' + draft.Draft_Text__c.trim()))).toLowerCase();
                draft.Status__c = 'Draft';
                draft.Approval_Hash__c = null;
                draft.Approval_Epoch__c = null;
                draft.Approved_By__c = null;
                draft.Approved_At__c = null;
            } else if (draft.Status__c == 'Approved' && prior.Status__c != 'Approved') {
                if (prior.Status__c != 'Draft' || draft.Approval_Hash__c == null || draft.Approval_Hash__c != prior.Draft_Hash__c
                    || draft.Approval_Epoch__c != prior.Epoch__c || draft.Approved_By__c == null) {
                    draft.addError('The reviewed draft has changed. Refresh before approving.');
                }
            } else if (draft.Dispatch_Claim__c != prior.Dispatch_Claim__c || (draft.Status__c == 'Claimed' && prior.Status__c != 'Claimed')) {
                // Salesforce evaluates this transition while holding the record lock.
                if (draft.Recipient__c == null || optedOut.contains(draft.Recipient__c.toLowerCase()) || prior.Status__c != 'Approved' || draft.Status__c != 'Claimed' || String.isBlank(draft.Dispatch_Claim__c)
                    || prior.Dispatch_Claim__c != null || prior.Approval_Hash__c == null || prior.Approval_Hash__c != prior.Draft_Hash__c
                    || prior.Approval_Epoch__c != prior.Epoch__c || draft.Approval_Epoch__c != prior.Epoch__c || draft.Approval_Hash__c != prior.Draft_Hash__c) {
                    draft.addError('The approved revision has already been claimed or changed.');
                }
            }
        }
    } else {
        Set<String> domains = new Set<String>();
        for (ARIA_Outreach__c sent : Trigger.new) {
            if (sent.Status__c == 'Replied' && Trigger.oldMap.get(sent.Id).Status__c != 'Replied' && sent.Domain__c != null) domains.add(sent.Domain__c);
        }
        if (!domains.isEmpty()) {
            // Pause pending outreach to this account in the same transaction as recording the reply.
            List<ARIA_Outreach__c> pending = [SELECT Id,Status__c FROM ARIA_Outreach__c WHERE Domain__c IN :domains AND Status__c IN ('Draft','Approved') FOR UPDATE];
            for (ARIA_Outreach__c draft : pending) draft.Status__c = 'OnHold';
            update pending;
        }
    }
}
