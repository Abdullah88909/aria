@IsTest
private class ARIARepPermSetTest {

    // AC-031: ARIA_Rep permission set exists in the org
    @IsTest
    static void testPermSetExists() {
        List<PermissionSet> ps = [
            SELECT Id, Name FROM PermissionSet WHERE Name = 'ARIA_Rep'
        ];
        System.assertEquals(1, ps.size(), 'ARIA_Rep permission set must exist exactly once');
    }

    // AC-031: ARIA_Rep grants CRUD on the three custom objects
    @IsTest
    static void testRepCanCRUDCustomObjects() {
        List<ObjectPermissions> perms = [
            SELECT SObjectType, PermissionsCreate, PermissionsRead,
                   PermissionsEdit, PermissionsDelete
            FROM   ObjectPermissions
            WHERE  Parent.Name = 'ARIA_Rep'
            AND    SObjectType IN (
                       'ARIA_Recommendation__c',
                       'ARIA_Evidence_Item__c',
                       'ARIA_Correction__c'
                   )
            LIMIT 999
        ];

        System.assertEquals(3, perms.size(), 'ARIA_Rep must have permissions on all 3 objects');

        for (ObjectPermissions p : perms) {
            System.assert(p.PermissionsCreate, p.SObjectType + ': Create missing');
            System.assert(p.PermissionsRead,   p.SObjectType + ': Read missing');
            System.assert(p.PermissionsEdit,   p.SObjectType + ': Edit missing');
            System.assert(p.PermissionsDelete, p.SObjectType + ': Delete missing');
        }
    }

    // AC-031: ARIA_Rep does not grant Create/Edit/Delete on Account
    @IsTest
    static void testRepCannotEditAccount() {
        List<ObjectPermissions> accountPerms = [
            SELECT PermissionsCreate, PermissionsEdit, PermissionsDelete
            FROM   ObjectPermissions
            WHERE  Parent.Name = 'ARIA_Rep'
            AND    SObjectType = 'Account'
            LIMIT 999
        ];

        // either no Account entry at all, or only Read is granted
        if (!accountPerms.isEmpty()) {
            ObjectPermissions p = accountPerms[0];
            System.assert(!p.PermissionsCreate, 'ARIA_Rep must not grant Account Create');
            System.assert(!p.PermissionsEdit,   'ARIA_Rep must not grant Account Edit');
            System.assert(!p.PermissionsDelete, 'ARIA_Rep must not grant Account Delete');
        }
    }

    // AC-031: ARIA_Rep carries no admin-level system permissions
    @IsTest
    static void testNoAdminPerms() {
        List<PermissionSet> ps = [
            SELECT PermissionsModifyAllData, PermissionsViewAllData, PermissionsManageUsers
            FROM   PermissionSet
            WHERE  Name = 'ARIA_Rep'
            LIMIT 999
        ];

        System.assertEquals(1, ps.size(), 'ARIA_Rep must exist');
        System.assert(!ps[0].PermissionsModifyAllData, 'ModifyAllData must be false');
        System.assert(!ps[0].PermissionsViewAllData,   'ViewAllData must be false');
        System.assert(!ps[0].PermissionsManageUsers,   'ManageUsers must be false');
    }
}
