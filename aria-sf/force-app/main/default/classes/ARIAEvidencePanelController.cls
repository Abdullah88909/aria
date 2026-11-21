public with sharing class ARIAEvidencePanelController {

    // Returns the most recent Recommendation for the Account, with child Evidence Items
    // and Corrections. Returns null when no Recommendation exists (AC-038).
    @AuraEnabled(cacheable=true)
    public static ARIA_Recommendation__c getLatestRecommendation(Id accountId) {
        List<ARIA_Recommendation__c> recs = [
            SELECT Id, Account__c, Run_At__c,
                   Fit__c, Timing__c, Evidence_Coverage__c, Relationship__c,
                   Action__c, What_Would_Change__c,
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
}
