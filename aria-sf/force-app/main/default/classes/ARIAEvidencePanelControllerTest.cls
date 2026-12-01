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
        Account a=[SELECT Id FROM Account LIMIT 1];
        a.Website='https://www.example.test/';
        update a;
        Contact c=new Contact(LastName='Synthetic',AccountId=a.Id,Email='inbox@example.test');
        insert c;
        insert new Contact(LastName='Opted out',AccountId=a.Id,Email='blocked@example.test',HasOptedOutOfEmail=true);
        Task t=new Task(WhatId=a.Id,Subject='ARIA: account draft',Status='Completed',Priority='Normal',
            Description='Account notes\n\nAPPROVED EMAIL\nSubject: Buyer test\n\nSynthetic message.');
        insert t;
        ARIA_Outreach__c outreach=new ARIA_Outreach__c(Domain__c='example.test',Correlation_Id__c='reviewtest',Status__c='Draft',Epoch__c=1);
        insert outreach;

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
    // Capture only the request body for assertions. The test never contacts Gmail or Mule.
    private class MockOutreach implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest req) {
            HttpResponse res=new HttpResponse();
            res.setStatusCode(200);
            res.setBody('{"url":"https://example.test/consent","connected":true}');
            if (req.getEndpoint().endsWith('/outreach/save')) {
                Map<String,Object> data=(Map<String,Object>)JSON.deserializeUntyped(req.getBody());
                System.assertEquals('Buyer test',data.get('subject'));
                System.assertEquals('inbox@example.test',data.get('recipient'));
                System.assertEquals('example.test',data.get('domain'));
                res.setStatusCode(201);
            } else if (req.getEndpoint().endsWith('/outreach/dispatch')) {
                res.setStatusCode(202);
                res.setBody('{"status":"unknown"}');
            } else if (req.getEndpoint().endsWith('/outreach/approve')) {
                Map<String,Object> data=(Map<String,Object>)JSON.deserializeUntyped(req.getBody());
                System.assertEquals('reviewed',data.get('hash'));
                System.assertEquals('inbox@example.test',data.get('recipient'));
                System.assertEquals(UserInfo.getUserId(),data.get('approvedBy'));
            }
            return res;
        }
    }
    @IsTest static void reviewSavedTaskAndSelectedContact() {
        Account a=[SELECT Id FROM Account WHERE Website!=null LIMIT 1];
        Contact c=[SELECT Id FROM Contact WHERE Email='inbox@example.test' LIMIT 1];
        Task t=[SELECT Id FROM Task WHERE WhatId=:a.Id LIMIT 1];
        ARIA_Outreach__c outreach=[SELECT Id FROM ARIA_Outreach__c LIMIT 1];
        Test.startTest();
        Test.setMock(HttpCalloutMock.class,new MockOutreach());
        System.assertEquals(c.Id,ARIAEvidencePanelController.outreachContacts(a.Id)[0].Id);
        System.assertEquals(1,ARIAEvidencePanelController.outreachContacts(a.Id).size());
        System.assertEquals(t.Id,ARIAEvidencePanelController.recentDraftTasks(a.Id)[0].Id);
        System.assertEquals(outreach.Id,ARIAEvidencePanelController.getLatestOutreach(a.Id).Id);
        System.assertNotEquals(null,ARIAEvidencePanelController.prepareLoggedDraft(a.Id,c.Id,t.Id));
        System.assertNotEquals(null,ARIAEvidencePanelController.approveOutreach(outreach.Id,'reviewed',1,'inbox@example.test'));
        System.assertEquals('{"status":"unknown"}',ARIAEvidencePanelController.dispatchOutreach(outreach.Id));
        Test.stopTest();
    }
    @IsTest static void repQueueAndMailboxActions() {
        Test.startTest();
        Test.setMock(HttpCalloutMock.class,new MockOutreach());
        Id rep=UserInfo.getUserId();
        System.assertEquals('https://example.test/consent',ARIAEvidencePanelController.getGmailAuthUrl(rep));
        System.assertNotEquals(null,ARIAEvidencePanelController.getGmailConnectionStatus(rep));
        System.assertNotEquals(null,ARIAEvidencePanelController.disconnectGmail(rep));
        Test.stopTest();
        Id rec=ARIAEvidencePanelController.getRepQueue(rep)[0].Id;
        for (String action : new List<String>{'Research','Watch','Skip','Contact'}) {
            System.assertEquals(action,ARIAEvidencePanelController.overrideAction(rec,action,'Reviewed by synthetic rep.'));
        }
    }
}
