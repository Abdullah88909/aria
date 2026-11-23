public with sharing class ARIAActionRules {

    // Mirrors the six rules in aria-mule/src/main/resources/dw/decision-action.dwl (Phase 2).
    // Rule order is strict: earlier rules take precedence.
    public static String computeAction(
        String fit,
        String timing,
        String coverage,
        String relationship,
        Boolean disqualifierHit,
        Boolean timingEvidenceFailed
    ) {
        // Rule 1: existing CRM relationship blocks cold outreach
        if (relationship == 'customer' ||
            relationship == 'open_opportunity' ||
            relationship == 'owned_active') {
            return 'Hand_to_owner';
        }

        // Rule 2: opt-out or confirmed disqualifier stops the account
        if (relationship == 'opted_out' || disqualifierHit == true) {
            return 'Skip';
        }

        // Rule 3: decisive unknowns or failed verification → Research
        // timingEvidenceFailed covers the franchise case: buying authority unclear
        if (coverage == 'thin' || timingEvidenceFailed == true || coverage == 'unknown') {
            return 'Research';
        }

        // Rule 4: everything positive → Contact
        if ((fit == 'strong' || fit == 'mid') &&
             timing == 'hot' &&
             coverage == 'sufficient') {
            return 'Contact';
        }

        // Rule 5: good fit but no trigger event yet → Watch
        if (fit == 'strong' || fit == 'mid') {
            return 'Watch';
        }

        // Rule 6: does not meet any positive threshold → Skip
        return 'Skip';
    }

    // Recomputes the action given a Recommendation and an overridden evidence item status.
    // Called by ARIAEvidencePanelController.submitCorrection.
    public static String recomputeAfterCorrection(
        ARIA_Recommendation__c rec,
        String overrideVerificationStatus
    ) {
        // Disqualifier_Hit__c is written by Mule's signal-disqualifier-check; a correction
        // cannot clear a disqualifier — only a fresh Mule run with new signal data can do that.
        Boolean disqHit = (rec.Disqualifier_Hit__c == true);

        // A failed timing/franchise evidence item means buying authority is unclear → Research.
        // Buying_Authority_Unclear__c from Mule also floors the action to Research.
        Boolean buyingUnclear = (overrideVerificationStatus == 'failed') || (rec.Buying_Authority_Unclear__c == true);

        return computeAction(
            rec.Fit__c,
            rec.Timing__c,
            rec.Evidence_Coverage__c,
            rec.Relationship__c,
            disqHit,
            buyingUnclear
        );
    }
}
