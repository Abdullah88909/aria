import { LightningElement, api, wire, track } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getLatestRecommendation from '@salesforce/apex/ARIAEvidencePanelController.getLatestRecommendation';
import submitCorrection from '@salesforce/apex/ARIAEvidencePanelController.submitCorrection';
import getLatestOutreach from '@salesforce/apex/ARIAEvidencePanelController.getLatestOutreach';
import approveOutreach from '@salesforce/apex/ARIAEvidencePanelController.approveOutreach';
import dispatchOutreach from '@salesforce/apex/ARIAEvidencePanelController.dispatchOutreach';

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
const PASSAGE_MAX      = 200;
const DRAFT_BODY_MAX   = 300;

export default class AriaEvidencePanel extends LightningElement {
    @api recordId;

    @track correctionFormOpen = false;
    @track selectedItemId     = null;
    @track correctionReason   = '';
    @track correctionStatus   = 'failed';
    @track submitting         = false;

    // Outreach section state (AC-051)
    @track outreachBusy    = false;
    @track confirmModalOpen = false;

    _wiredResult;
    _outreachResult;

    @wire(getLatestRecommendation, { accountId: '$recordId' })
    wiredRec(result) {
        this._wiredResult = result;
    }

    @wire(getLatestOutreach, { accountId: '$recordId' })
    wiredOutreach(result) {
        this._outreachResult = result;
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

    // AC-051: outreach record from the wire result.
    get outreach() {
        return (this._outreachResult && this._outreachResult.data)
            ? this._outreachResult.data
            : null;
    }

    // AC-051: show section only when action is Contact and a draft exists.
    get showOutreachSection() {
        return this.recommendation
            && this.recommendation.Action__c === 'Contact'
            && this.outreach !== null;
    }

    // AC-051: Approve button active only when draft is in Draft state.
    get canApprove() {
        return this.outreach && this.outreach.Status__c === 'Draft';
    }

    // AC-051: Send button active only when draft is Approved.
    get canDispatch() {
        return this.outreach && this.outreach.Status__c === 'Approved';
    }

    // AC-051: truncated body preview in the outreach section.
    get outreachBodyTruncated() {
        var text = (this.outreach && this.outreach.Draft_Text__c) || '';
        return text.length > DRAFT_BODY_MAX
            ? text.substring(0, DRAFT_BODY_MAX) + '\u2026'
            : text;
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

    // AC-051: Approve — calls Mule approve endpoint, then refreshes the outreach wire.
    handleApprove() {
        this.outreachBusy = true;
        var self = this;
        approveOutreach({ outreachId: this.outreach.Id })
            .then(function() {
                return refreshApex(self._outreachResult);
            })
            .then(function() {
                self._toast('success', 'Draft approved.');
            })
            .catch(function() {
                self._toast('error', 'Could not approve draft. Please try again.');
            })
            .finally(function() {
                self.outreachBusy = false;
            });
    }

    // AC-051: Send click — open the confirmation modal; no action yet.
    handleSendClick() {
        this.confirmModalOpen = true;
    }

    // AC-051: Modal cancel — close without dispatching.
    handleConfirmCancel() {
        this.confirmModalOpen = false;
    }

    // AC-051: Modal confirm — calls Mule dispatch endpoint; closes modal on success.
    handleConfirmSend() {
        this.outreachBusy = true;
        var self = this;
        dispatchOutreach({ outreachId: this.outreach.Id })
            .then(function() {
                self.confirmModalOpen = false;
                return refreshApex(self._outreachResult);
            })
            .then(function() {
                self._toast('success', 'Email sent.');
            })
            .catch(function() {
                self._toast('error', 'Could not send email. Please try again.');
            })
            .finally(function() {
                self.outreachBusy = false;
            });
    }

    _toast(variant, message) {
        this.dispatchEvent(new ShowToastEvent({ title: 'ARIA', message: message, variant: variant }));
    }
}
