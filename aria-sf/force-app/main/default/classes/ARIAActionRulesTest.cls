@IsTest
private class ARIAActionRulesTest {

    // Rule 1: owned relationship → Hand_to_owner
    @IsTest
    static void testRule1_OwnedRelationship() {
        System.assertEquals('Hand_to_owner',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'owned_active', false, false),
            'Rule 1: owned_active');
        System.assertEquals('Hand_to_owner',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'customer', false, false),
            'Rule 1: customer');
        System.assertEquals('Hand_to_owner',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'open_opportunity', false, false),
            'Rule 1: open_opportunity');
    }

    // Rule 2: opted_out or disqualifier → Skip
    @IsTest
    static void testRule2_SkipConditions() {
        System.assertEquals('Skip',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'opted_out', false, false),
            'Rule 2: opted_out');
        System.assertEquals('Skip',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'none', true, false),
            'Rule 2: disqualifier_hit');
    }

    // Rule 3: thin coverage or failed timing evidence → Research
    @IsTest
    static void testRule3_Research() {
        System.assertEquals('Research',
            ARIAActionRules.computeAction('strong', 'hot', 'thin', 'none', false, false),
            'Rule 3: thin coverage');
        System.assertEquals('Research',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'none', false, true),
            'Rule 3: timing evidence failed (franchise case)');
        System.assertEquals('Research',
            ARIAActionRules.computeAction('strong', 'hot', 'unknown', 'none', false, false),
            'Rule 3: unknown coverage');
    }

    // AC-037 specific: franchise correction flips Contact → Research
    @IsTest
    static void testFranchiseFlipGivesResearch() {
        // Before correction: strong fit, hot timing, sufficient coverage → Contact
        String before = ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'none', false, false);
        System.assertEquals('Contact', before, 'Before franchise correction: Contact');

        // After correction: timing evidence failed → Research (rule 3 beats rule 4)
        String after = ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'none', false, true);
        System.assertEquals('Research', after, 'After franchise correction: Research');
    }

    // Rule 4: strong fit + hot + sufficient → Contact
    @IsTest
    static void testRule4_Contact() {
        System.assertEquals('Contact',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'none', false, false),
            'Rule 4: strong+hot+sufficient');
        System.assertEquals('Contact',
            ARIAActionRules.computeAction('mid', 'hot', 'sufficient', 'none', false, false),
            'Rule 4: mid+hot+sufficient');
    }

    // Rule 5: good fit, timing not hot → Watch
    @IsTest
    static void testRule5_Watch() {
        System.assertEquals('Watch',
            ARIAActionRules.computeAction('strong', 'warm', 'sufficient', 'none', false, false),
            'Rule 5: strong+warm');
        System.assertEquals('Watch',
            ARIAActionRules.computeAction('mid', 'none', 'sufficient', 'none', false, false),
            'Rule 5: mid+none');
    }

    // Rule 6: weak fit → Skip
    @IsTest
    static void testRule6_Skip() {
        System.assertEquals('Skip',
            ARIAActionRules.computeAction('weak', 'none', 'thin', 'none', false, false),
            'Rule 6: weak+none+thin');
        System.assertEquals('Skip',
            ARIAActionRules.computeAction('unknown', 'unknown', 'unknown', 'none', false, false),
            'Rule 6: all unknown');
    }

    // recomputeAfterCorrection: disqualifier on record blocks correction from clearing Skip
    @IsTest
    static void testRecomputeRespectsStoredDisqualifier() {
        ARIA_Recommendation__c rec = new ARIA_Recommendation__c(
            Fit__c               = 'strong',
            Timing__c            = 'hot',
            Evidence_Coverage__c = 'sufficient',
            Relationship__c      = 'none',
            Disqualifier_Hit__c  = true,
            Buying_Authority_Unclear__c = false
        );
        // Even with a 'verified' override (rep trying to clear the correction), disqualifier wins
        String action = ARIAActionRules.recomputeAfterCorrection(rec, 'verified');
        System.assertEquals('Skip', action, 'Disqualifier_Hit__c on record locks action to Skip');
    }

    // recomputeAfterCorrection: buying_authority_unclear on record floors action to Research
    @IsTest
    static void testRecomputeRespectsStoredBuyingUnclear() {
        ARIA_Recommendation__c rec = new ARIA_Recommendation__c(
            Fit__c               = 'strong',
            Timing__c            = 'hot',
            Evidence_Coverage__c = 'sufficient',
            Relationship__c      = 'none',
            Disqualifier_Hit__c  = false,
            Buying_Authority_Unclear__c = true
        );
        String action = ARIAActionRules.recomputeAfterCorrection(rec, 'verified');
        System.assertEquals('Research', action, 'Buying_Authority_Unclear__c floors action to Research');
    }

    // Rule 1 takes precedence over rule 4 (earlier rules win)
    @IsTest
    static void testRuleOrdering() {
        // owned_active beats strong+hot+sufficient
        System.assertEquals('Hand_to_owner',
            ARIAActionRules.computeAction('strong', 'hot', 'sufficient', 'owned_active', false, false),
            'Rule 1 beats rule 4');
        // opted_out beats thin coverage
        System.assertEquals('Skip',
            ARIAActionRules.computeAction('strong', 'hot', 'thin', 'opted_out', false, false),
            'Rule 2 beats rule 3');
    }
}
