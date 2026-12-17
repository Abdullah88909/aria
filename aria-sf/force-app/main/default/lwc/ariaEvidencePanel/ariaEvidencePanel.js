import { LightningElement, api, wire, track } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import USER_ID from '@salesforce/user/Id';
import getLatestRecommendation from '@salesforce/apex/ARIAEvidencePanelController.getLatestRecommendation';
import submitCorrection from '@salesforce/apex/ARIAEvidencePanelController.submitCorrection';
import outreachContacts from '@salesforce/apex/ARIAEvidencePanelController.outreachContacts';
import recentDraftTasks from '@salesforce/apex/ARIAEvidencePanelController.recentDraftTasks';
import prepareLoggedDraft from '@salesforce/apex/ARIAEvidencePanelController.prepareLoggedDraft';
import getLatestOutreach from '@salesforce/apex/ARIAEvidencePanelController.getLatestOutreach';
import approveOutreach from '@salesforce/apex/ARIAEvidencePanelController.approveOutreach';
import dispatchOutreach from '@salesforce/apex/ARIAEvidencePanelController.dispatchOutreach';
import getGmailAuthUrl from '@salesforce/apex/ARIAEvidencePanelController.getGmailAuthUrl';
import getGmailConnectionStatus from '@salesforce/apex/ARIAEvidencePanelController.getGmailConnectionStatus';
import disconnectGmail from '@salesforce/apex/ARIAEvidencePanelController.disconnectGmail';
import overrideAction from '@salesforce/apex/ARIAEvidencePanelController.overrideAction';

const FIT_LABELS          = { strong: 'Strong', mid: 'Mid', weak: 'Weak', unknown: 'Unknown' };
const TIMING_LABELS       = { hot: 'Hot', warm: 'Warm', none: 'None', unknown: 'Unknown' };
const COVERAGE_LABELS     = { sufficient: 'Sufficient', thin: 'Thin', unknown: 'Unknown' };
const RELATIONSHIP_LABELS = {
    none: 'None', customer: 'Customer', open_opportunity: 'Open Opportunity',
    owned_active: 'Owned Active', opted_out: 'Opted Out'
};
// AC-082: Route label map — human-readable display of Route__c picklist values.
const ROUTE_LABELS = {
    cold_outreach:    'Cold outreach',
    warm_intro:       'Warm intro',
    inbound_follow_up: 'Inbound follow-up',
    research_only:    'Research only',
    none:             '—'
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

    // Action override state (AC-088–092)
    @track actionFormOpen        = false;
    @track pendingAction         = null;
    @track actionOverrideReason  = '';
    @track actionFormBusy        = false;

    // Gmail connection state (AC-057). null = not yet loaded; object after load.
    @track gmailStatus = null;
    @track gmailBusy   = false;

    // AC-139: "Why this moved" show-more toggle state.
    @track whyMovedExpanded = false;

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

    // Load Gmail status once after the component is inserted into the DOM.
    connectedCallback() {
        this._loadGmailStatus();
    }

    _loadGmailStatus() {
        var self = this;
        getGmailConnectionStatus({ userId: USER_ID })
            .then(function(json) {
                self.gmailStatus = JSON.parse(json);
            })
            .catch(function() {
                // Non-fatal; the section will show "Connect Gmail" as a safe default.
                self.gmailStatus = { connected: false };
            });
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
        return r && r.Action__c ? r.Action__c.replace('_', ' ') : '';
    }

    // AC-082: Route label — human-readable; hidden when Route__c is null/blank.
    get routeLabel() {
        var r = this.recommendation;
        if (!r || !r.Route__c) return null;
        return ROUTE_LABELS[r.Route__c] || r.Route__c;
    }

    // AC-082: show Route row only when a non-null label exists.
    get hasRoute() {
        return !!this.routeLabel;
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
    @wire(outreachContacts,{accountId:'$recordId'}) crmContacts;
    draftTasks;
    @wire(recentDraftTasks,{accountId:'$recordId'})
    wiredDraftTasks(result) {
        this.draftTasks = result;
        if (result.data && result.data.length && !result.data.some(t=>t.Id === this.selectedTask)) this.selectedTask = result.data[0].Id;
        else if (result.data && !result.data.length) this.selectedTask = null;
    }
    selectedContact;
    selectedTask;
    prepareMessage;
    get contactOptions() { return (this.crmContacts?.data || []).map(c=>({label:[c.Name,c.Title,c.Email].filter(Boolean).join(' · '),value:c.Id})); }
    get taskOptions() { return (this.draftTasks?.data || []).map(t=>({label:t.Subject,value:t.Id})); }
    get canPrepare() { return this.taskOptions.length > 0; }
    get selectedDraft() {
        const task = (this.draftTasks?.data || []).find(t=>t.Id === this.selectedTask);
        if (!task?.Description) return null;
        const markers = ['\n\nARIA EMAIL DRAFT\nSubject: ', '\n\nAPPROVED EMAIL\nSubject: '];
        const marker = markers.find(value=>task.Description.includes(value));
        if (!marker) return null;
        const start = task.Description.indexOf(marker);
        if (start !== task.Description.lastIndexOf(marker)) return null;
        const message = task.Description.substring(start + marker.length);
        const separator = message.indexOf('\n\n');
        if (separator < 1) return null;
        const body = message.substring(separator + 2);
        return {subject: message.substring(0, separator), body: body.length > DRAFT_BODY_MAX ? body.substring(0, DRAFT_BODY_MAX) + '\u2026' : body};
    }
    get contactsLoaded() { return Boolean(this.crmContacts?.data || this.crmContacts?.error); }
    get contactsFailed() { return Boolean(this.crmContacts?.error); }
    get hasEligibleContacts() { return this.contactOptions.length > 0; }
    get prepareDisabled() { return this.outreachBusy || !this.contactsLoaded || this.contactsFailed || (this.hasEligibleContacts && !this.selectedContact) || !this.selectedTask; }
    selectContact(e) { this.selectedContact=e.detail.value; }
    selectTask(e) { this.selectedTask=e.detail.value; this.prepareMessage=null; }
    async prepareDraft() {
        this.outreachBusy=true;
        try {
            await prepareLoggedDraft({accountId:this.recordId,contactId:this.selectedContact,taskId:this.selectedTask});
            await refreshApex(this._outreachResult);
            this.prepareMessage='Review the recipient and full message before approving.';
        } catch (e) {this.prepareMessage=e.body?.message || 'The draft could not be prepared.';}
        finally {this.outreachBusy=false;}
    }
    get showOutreachSection() { return !!this.outreach && this.actionLabel === 'Contact'; }

    // AC-051: Approve button active only when draft is in Draft state.
    get canApprove() {
        return this.outreach && this.outreach.Status__c === 'Draft';
    }

    // AC-051: Send button active only when draft is Approved.
    get canDispatch() {
        return this.outreach && this.outreach.Status__c === 'Approved' && !!this.outreach.Recipient__c;
    }

    // AC-051: truncated body preview in the outreach section.
    get outreachBodyTruncated() {
        var text = (this.outreach && this.outreach.Draft_Text__c) || '';
        return text.length > DRAFT_BODY_MAX
            ? text.substring(0, DRAFT_BODY_MAX) + '\u2026'
            : text;
    }

    // AC-139: "Why this moved" section is shown when at least one AI field is non-null.
    get rec() {
        return this.recommendation;
    }

    get hasWhyMoved() {
        var r = this.recommendation;
        return r && (r.ARIA_Why_Moved__c || r.What_Would_Change__c);
    }

    get hasWhatWouldChange() {
        var r = this.recommendation;
        return r && !!r.What_Would_Change__c;
    }

    // Truncate to 500 chars; show full text when expanded.
    get whyMovedTruncated() {
        var r = this.recommendation;
        var text = (r && r.ARIA_Why_Moved__c) || '';
        if (this.whyMovedExpanded || text.length <= 500) return text;
        return text.substring(0, 500) + '\u2026';
    }

    // Show the toggle button only when the text exceeds 500 chars.
    get showWhyMovedMore() {
        var r = this.recommendation;
        var text = (r && r.ARIA_Why_Moved__c) || '';
        return text.length > 500;
    }

    get whyMovedToggleLabel() {
        return this.whyMovedExpanded ? 'Show less' : 'Show more';
    }

    // AC-140: Run ID — first 8 chars of ARIA_Trace_ID__c.
    get hasTraceId() {
        var r = this.recommendation;
        return r && !!r.ARIA_Trace_ID__c;
    }

    get traceIdShort() {
        var r = this.recommendation;
        return r && r.ARIA_Trace_ID__c ? r.ARIA_Trace_ID__c.substring(0, 8) : '';
    }

    // AC-139: show/hide the full why-moved text.
    handleToggleWhyMoved() {
        this.whyMovedExpanded = !this.whyMovedExpanded;
    }

    // AC-088: four buttons; active action styled brand, others neutral.
    get actionOptions() {
        var current = (this.recommendation && this.recommendation.Action__c) || '';
        return [
            { value: 'Contact',  label: 'Contact',  variant: current === 'Contact'  ? 'brand' : 'neutral' },
            { value: 'Research', label: 'Research', variant: current === 'Research' ? 'brand' : 'neutral' },
            { value: 'Watch',    label: 'Watch',    variant: current === 'Watch'    ? 'brand' : 'neutral' },
            { value: 'Skip',     label: 'Skip',     variant: current === 'Skip'     ? 'brand' : 'neutral' }
        ];
    }

    // AC-090: label for the form heading.
    get pendingActionLabel() {
        return this.pendingAction || '';
    }

    // AC-088/089: ignore clicks on the already-active action; open reason form for others.
    handleActionPick(event) {
        var chosen = event.currentTarget.dataset.action;
        var current = this.recommendation && this.recommendation.Action__c;
        if (chosen === current) {
            return;
        }
        this.pendingAction        = chosen;
        this.actionOverrideReason = '';
        this.actionFormOpen       = true;
    }

    handleOverrideReasonChange(event) {
        this.actionOverrideReason = event.detail.value;
    }

    handleOverrideCancel() {
        this.actionFormOpen  = false;
        this.pendingAction   = null;
    }

    // AC-091/092: validate reason, call overrideAction, refresh wire on success.
    handleOverrideSave() {
        if (!this.actionOverrideReason || !this.actionOverrideReason.trim()) {
            this._toast('error', 'Reason is required before saving an override.');
            return;
        }

        this.actionFormBusy = true;
        var self = this;
        overrideAction({
            recommendationId: this.recommendation.Id,
            newAction:        this.pendingAction,
            reason:           this.actionOverrideReason
        })
        .then(function(newAction) {
            self.actionFormOpen  = false;
            self.pendingAction   = null;
            return refreshApex(self._wiredResult).then(function() {
                self._toast('success', 'Action overridden to ' + newAction + '.');
            });
        })
        .catch(function() {
            self._toast('error', 'Could not save override. Please try again.');
        })
        .finally(function() {
            self.actionFormBusy = false;
        });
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
        approveOutreach({ outreachId: this.outreach.Id, reviewedHash:this.outreach.Draft_Hash__c, reviewedEpoch:this.outreach.Epoch__c, reviewedRecipient:this.outreach.Recipient__c })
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
            .then(async function(reply) {
                const outcome = JSON.parse(reply);
                self.confirmModalOpen = false;
                if (outcome.status === 'delivered') {
                    self._toast('success', 'Gmail accepted the email.');
                } else {
                    self._toast('warning', 'Delivery confirmation is pending. ARIA will check the sender’s Sent folder.');
                }
                await refreshApex(self._outreachResult);
            })
            .catch(function(error) {
                self._toast('error', error?.body?.message || 'Check the outreach record before trying again.');
            })
            .finally(function() {
                self.outreachBusy = false;
            });
    }

    // AC-057: Gmail connection getters.
    get gmailConnected() {
        return !!(this.gmailStatus && this.gmailStatus.connected);
    }

    get gmailEmail() {
        return (this.gmailStatus && this.gmailStatus.email) || '';
    }

    // AC-053: open the Google consent flow in a small pop-up; poll for the token after it closes.
    handleConnectGmail() {
        var self = this;
        this.gmailBusy = true;
        getGmailAuthUrl({ userId: USER_ID })
            .then(function(url) {
                // 600×700 is enough for Google's consent page.
                var popup = window.open(url, 'aria_gmail_oauth', 'width=600,height=700');
                // Poll until the pop-up closes, then refresh the status.
                var timer = setInterval(function() {
                    if (!popup || popup.closed) {
                        clearInterval(timer);
                        self._loadGmailStatus();
                        self.gmailBusy = false;
                    }
                }, 1000);
            })
            .catch(function() {
                self._toast('error', 'Could not start Gmail connection. Please try again.');
                self.gmailBusy = false;
            });
    }

    // AC-057: remove the stored refresh token; revert the UI to "Connect Gmail".
    handleDisconnectGmail() {
        var self = this;
        this.gmailBusy = true;
        disconnectGmail({ userId: USER_ID })
            .then(function() {
                self.gmailStatus = { connected: false };
                self._toast('success', 'Gmail disconnected.');
            })
            .catch(function() {
                self._toast('error', 'Could not disconnect Gmail. Please try again.');
            })
            .finally(function() {
                self.gmailBusy = false;
            });
    }

    _toast(variant, message) {
        this.dispatchEvent(new ShowToastEvent({ title: 'ARIA', message: message, variant: variant }));
    }
}
