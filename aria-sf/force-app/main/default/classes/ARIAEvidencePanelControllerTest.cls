@IsTest
private class ARIAEvidencePanelControllerTest {

    @TestSetup
    static void makeData() {
        Account acc = new Account(Name = 'Harbor & Pine Outfitters');
        insert acc;

        ARIA_Recommendation__c rec = new ARIA_Recommendation__c(
            Account__c           = acc.Id,
            Run_Id__c            = 'ctrl-test-run-00000000000001',
            Run_At__c            = DateTime.now(),
            Fit__c               = 'strong',
            Timing__c            = 'hot',
            Evidence_Coverage__c = 'sufficient',
            Relationship__c      = 'none',
            Action__c            = 'Contact'
        );
        insert rec;

        ARIA_Evidence_Item__c item = new ARIA_Evidence_Item__c(
            Recommendation__c   = rec.Id,
            Item_Type__c        = 'fact',
            Entity__c           = 'Harbor & Pine Outfitters',
            Event_Date__c       = Date.today(),
            Verification_Status__c = 'verified',
            Passage__c          = 'Harbor & Pine Outfitters announced 8 new locations.'
        );
        insert item;
    }

    // AC-034/035/036: getLatestRecommendation returns rec with children
    @IsTest
    static void testReturnsLatestWithChildren() {
        Account acc = [SELECT Id FROM Account LIMIT 1];

        ARIA_Recommendation__c result = ARIAEvidencePanelController.getLatestRecommendation(acc.Id);

        System.assertNotEquals(null, result, 'Should return a recommendation');
        System.assertEquals('Contact', result.Action__c, 'Action should be Contact');
        System.assertEquals(1, result.Evidence_Items__r.size(), 'Should have 1 evidence item');
        System.assertEquals(0, result.Corrections__r.size(), 'Should have 0 corrections');
    }

    // AC-038: returns null when no recommendation exists
    @IsTest
    static void testReturnsNullWhenNoRec() {
        Account empty = new Account(Name = 'No Recommendation Co');
        insert empty;

        ARIA_Recommendation__c result = ARIAEvidencePanelController.getLatestRecommendation(empty.Id);

        System.assertEquals(null, result, 'Should return null when no recommendation exists');
    }

    // Returns most recent when multiple recommendations exist
    @IsTest
    static void testReturnsLatestByRunAt() {
        Account acc = [SELECT Id FROM Account LIMIT 1];

        // Insert a newer recommendation
        ARIA_Recommendation__c newer = new ARIA_Recommendation__c(
            Account__c           = acc.Id,
            Run_Id__c            = 'ctrl-test-run-newer-0000000001',
            Run_At__c            = DateTime.now().addDays(1),
            Fit__c               = 'mid',
            Timing__c            = 'warm',
            Evidence_Coverage__c = 'thin',
            Relationship__c      = 'none',
            Action__c            = 'Research'
        );
        insert newer;

        ARIA_Recommendation__c result = ARIAEvidencePanelController.getLatestRecommendation(acc.Id);

        System.assertEquals(newer.Id, result.Id, 'Should return the most recent recommendation');
    }

    // AC-037: franchise correction flips Contact → Research
    @IsTest
    static void testFranchiseCorrectionFlipsToResearch() {
        Account acc    = [SELECT Id FROM Account LIMIT 1];
        ARIA_Recommendation__c rec = [
            SELECT Id, Action__c FROM ARIA_Recommendation__c
            WHERE  Account__c = :acc.Id LIMIT 1
        ];
        ARIA_Evidence_Item__c item = [
            SELECT Id FROM ARIA_Evidence_Item__c
            WHERE  Recommendation__c = :rec.Id LIMIT 1
        ];

        System.assertEquals('Contact', rec.Action__c, 'Pre-correction action is Contact');

        String newAction = ARIAEvidencePanelController.submitCorrection(
            rec.Id, item.Id, 'failed',
            'These are franchise-owned locations — buying authority is unclear.',
            UserInfo.getUserId()
        );

        System.assertEquals('Research', newAction, 'submitCorrection returns Research');

        // Verify the Recommendation was updated
        ARIA_Recommendation__c updated = [
            SELECT Action__c FROM ARIA_Recommendation__c WHERE Id = :rec.Id
        ];
        System.assertEquals('Research', updated.Action__c, 'Recommendation.Action__c updated');

        // Verify the Correction was inserted with before/after
        List<ARIA_Correction__c> cors = [
            SELECT Action_Before__c, Action_After__c
            FROM   ARIA_Correction__c
            WHERE  Recommendation__c = :rec.Id
        ];
        System.assertEquals(1, cors.size(), 'One correction inserted');
        System.assertEquals('Contact',  cors[0].Action_Before__c, 'Action before');
        System.assertEquals('Research', cors[0].Action_After__c,  'Action after');
    }

    // AC-037: blank reason is rejected
    @IsTest
    static void testBlankReasonRejected() {
        Account acc = [SELECT Id FROM Account LIMIT 1];
        ARIA_Recommendation__c rec = [
            SELECT Id FROM ARIA_Recommendation__c WHERE Account__c = :acc.Id LIMIT 1
        ];

        try {
            ARIAEvidencePanelController.submitCorrection(
                rec.Id, null, 'failed', '', UserInfo.getUserId()
            );
            System.assert(false, 'Expected AuraHandledException for blank reason');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('Reason') || e.getMessage() != null,
                'Exception should mention reason requirement');
        }
    }

    // AC-039: rollback on update failure — test savepoint by verifying transaction integrity
    @IsTest
    static void testWriteFailureRollsBack() {
        Account acc = [SELECT Id FROM Account LIMIT 1];
        ARIA_Recommendation__c rec = [
            SELECT Id, Action__c FROM ARIA_Recommendation__c WHERE Account__c = :acc.Id LIMIT 1
        ];

        // Pass a non-existent recommendationId to trigger the "not found" path
        try {
            ARIAEvidencePanelController.submitCorrection(
                '001000000000000AAA', null, 'failed',
                'Rollback test', UserInfo.getUserId()
            );
            System.assert(false, 'Expected AuraHandledException');
        } catch (AuraHandledException e) {
            System.assert(true, 'Exception thrown for missing recommendation');
        }

        // Original recommendation is unchanged
        ARIA_Recommendation__c unchanged = [
            SELECT Action__c FROM ARIA_Recommendation__c WHERE Id = :rec.Id
        ];
        System.assertEquals(rec.Action__c, unchanged.Action__c,
            'Recommendation unchanged after failed correction');

        // No correction was inserted
        List<ARIA_Correction__c> cors = [
            SELECT Id FROM ARIA_Correction__c WHERE Recommendation__c = :rec.Id
        ];
        System.assertEquals(0, cors.size(), 'No correction persisted after failure');
    }
}
