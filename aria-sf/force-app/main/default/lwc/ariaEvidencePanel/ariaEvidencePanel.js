import { LightningElement, api, wire, track } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getLatestRecommendation from '@salesforce/apex/ARIAEvidencePanelController.getLatestRecommendation';
import submitCorrection from '@salesforce/apex/ARIAEvidencePanelController.submitCorrection';

const FIT_LABELS          = { strong: 'Strong', mid: 'Mid', weak: 'Weak', unknown: 'Unknown' };
const TIMING_LABELS       = { hot: 'Hot', warm: 'Warm', none: 'None', unknown: 'Unknown' };
const COVERAGE_LABELS     = { sufficient: 'Sufficient', thin: 'Thin', unknown: 'Unknown' };
const RELATIONSHIP_LABELS = {
    none: 'None', customer: 'Customer', open_opportunity: 'Open Opportunity',
    owned_active: 'Owned Active', opted_out: 'Opted Out'
};
const VERIFICATION_LABELS = {
    verified: 'Verified', unverified: 'Unverified', failed: 'Failed', unknown: 'Unknown'
};
const PASSAGE_MAX = 200;

export default class AriaEvidencePanel extends LightningElement {
    @api recordId;

    @track correctionFormOpen = false;
    @track selectedItemId     = null;
    @track correctionReason   = '';
    @track correctionStatus   = 'failed';
    @track submitting         = false;

    _wiredResult;

    @wire(getLatestRecommendation, { accountId: '$recordId' })
    wiredRec(result) {
        this._wiredResult = result;
    }

    get recommendation() {
        if (this._wiredResult && this._wiredResult.data) {
            return this._wiredResult.data;
        }
        return null;
    }

    get hasRecommendation() {
        return this.recommendation !== null;
    }

    get fitLabel() {
        var r = this.recommendation;
        return r ? (FIT_LABELS[r.Fit__c] || r.Fit__c) : '';
    }

    get timingLabel() {
        var r = this.recommendation;
        return r ? (TIMING_LABELS[r.Timing__c] || r.Timing__c) : '';
    }

    get coverageLabel() {
        var r = this.recommendation;
        return r ? (COVERAGE_LABELS[r.Evidence_Coverage__c] || r.Evidence_Coverage__c) : '';
    }

    get relationshipLabel() {
        var r = this.recommendation;
        return r ? (RELATIONSHIP_LABELS[r.Relationship__c] || r.Relationship__c) : '';
    }

    get actionLabel() {
        var r = this.recommendation;
        return r ? r.Action__c.replace('_', ' ') : '';
    }

    get runAtFormatted() {
        var r = this.recommendation;
        return r && r.Run_At__c ? new Date(r.Run_At__c).toLocaleDateString() : '';
    }

    get evidenceItems() {
        var r = this.recommendation;
        var items = (r && r.Evidence_Items__r) ? r.Evidence_Items__r : [];
        return items.map(function(i) {
            var passage = i.Passage__c || '';
            return Object.assign({}, i, {
                itemTypeLabel:     i.Item_Type__c === 'fact' ? 'Fact' : 'Inference',
                verificationLabel: VERIFICATION_LABELS[i.Verification_Status__c] || i.Verification_Status__c,
                passageTruncated:  passage.length > PASSAGE_MAX
                    ? passage.substring(0, PASSAGE_MAX) + '\u2026'
                    : passage,
                isFailed:  i.Verification_Status__c === 'failed',
                hasSource: !!i.Source_URL__c
            });
        });
    }

    get corrections() {
        var r = this.recommendation;
        var cors = (r && r.Corrections__r) ? r.Corrections__r : [];
        return cors.map(function(c) {
            var by = c.Corrected_By__r ? c.Corrected_By__r.Name : 'Unknown';
            var at = c.Corrected_At__c ? new Date(c.Corrected_At__c).toLocaleDateString() : '';
            return Object.assign({}, c, {
                correctedByName:      by,
                correctedAtFormatted: at,
                transition: (c.Action_Before__c || '\u2014') + ' \u2192 ' + (c.Action_After__c || '\u2014')
            });
        });
    }

    get hasCorrections() {
        return this.corrections.length > 0;
    }

    handleCorrectClick(event) {
        this.selectedItemId     = event.currentTarget.dataset.itemId;
        this.correctionReason   = '';
        this.correctionStatus   = 'failed';
        this.correctionFormOpen = true;
    }

    handleReasonChange(event) {
        this.correctionReason = event.detail.value;
    }

    handleStatusChange(event) {
        this.correctionStatus = event.detail.value;
    }

    handleCancelCorrection() {
        this.correctionFormOpen = false;
        this.selectedItemId     = null;
    }

    handleSubmitCorrection() {
        if (!this.correctionReason || !this.correctionReason.trim()) {
            this._toast('error', 'Reason is required before submitting a correction.');
            return;
        }

        this.submitting = true;
        var self = this;

        submitCorrection({
            recommendationId:            this.recommendation.Id,
            evidenceItemId:              this.selectedItemId,
            overrideVerificationStatus:  this.correctionStatus,
            reason:                      this.correctionReason,
            correctedById:               null
        })
        .then(function() {
            self.correctionFormOpen = false;
            self.selectedItemId     = null;
            self.correctionReason   = '';
            return refreshApex(self._wiredResult);
        })
        .catch(function() {
            self._toast('error', 'Could not save correction. Please try again.');
        })
        .finally(function() {
            self.submitting = false;
        });
    }

    _toast(variant, message) {
        this.dispatchEvent(new ShowToastEvent({ title: 'ARIA', message: message, variant: variant }));
    }
}
