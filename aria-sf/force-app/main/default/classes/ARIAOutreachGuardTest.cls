@IsTest
private class ARIAOutreachGuardTest {
    private static ARIA_Outreach__c draft(String key) {
        ARIA_Outreach__c row = new ARIA_Outreach__c(Status__c='Draft', Subject__c='Test', Draft_Text__c='Message', Draft_Hash__c='snapshot',
            Epoch__c=1, Recipient__c='inbox@example.test', Domain__c='example.test', Correlation_Id__c=key);
        insert row;
        return row;
    }
    private static void approve(ARIA_Outreach__c row) {
        update new ARIA_Outreach__c(Id=row.Id,Status__c='Approved',Approval_Hash__c=row.Draft_Hash__c,
            Approval_Epoch__c=row.Epoch__c,Approved_By__c=UserInfo.getUserId());
    }
    @IsTest static void editedRevisionRequiresReview() {
        ARIA_Outreach__c row=draft('edit');
        approve(row);
        update new ARIA_Outreach__c(Id=row.Id,Recipient__c='other@example.test');
        ARIA_Outreach__c changed=[SELECT Status__c,Epoch__c,Approval_Hash__c FROM ARIA_Outreach__c WHERE Id=:row.Id];
        System.assertEquals('Draft',changed.Status__c);
        System.assertEquals(2,changed.Epoch__c);
        System.assertEquals(null,changed.Approval_Hash__c);
        Database.SaveResult stale=Database.update(new ARIA_Outreach__c(Id=row.Id,Status__c='Approved',Approval_Hash__c='snapshot',Approval_Epoch__c=1,Approved_By__c=UserInfo.getUserId()),false);
        System.assertEquals(false,stale.isSuccess());
    }
    @IsTest static void competingClaimsAndReply() {
        ARIA_Outreach__c row=draft('first');
        approve(row);
        ARIA_Outreach__c claim=new ARIA_Outreach__c(Id=row.Id,Status__c='Claimed',Dispatch_Claim__c='first');
        update claim;
        // The second request prepared its claim against the same approved revision.
        claim.Dispatch_Claim__c='second';
        System.assertEquals(false,Database.update(claim,false).isSuccess());
        update new ARIA_Outreach__c(Id=row.Id,Status__c='Delivered');
        System.assertEquals(false,Database.update(new ARIA_Outreach__c(Id=row.Id,Status__c='Draft'),false).isSuccess());
        ARIA_Outreach__c following=draft('follow-up');
        approve(following);
        update new ARIA_Outreach__c(Id=row.Id,Status__c='Replied');
        System.assertEquals('OnHold',[SELECT Status__c FROM ARIA_Outreach__c WHERE Id=:following.Id].Status__c);
    }
}
