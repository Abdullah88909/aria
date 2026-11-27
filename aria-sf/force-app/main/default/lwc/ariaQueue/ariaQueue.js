import { LightningElement, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import USER_ID from '@salesforce/user/Id';
import getRepQueue from '@salesforce/apex/ARIAEvidencePanelController.getRepQueue';

// AC-082/085: human-readable labels for Route__c picklist values.
const ROUTE_LABELS = {
    cold_outreach:     'Cold outreach',
    warm_intro:        'Warm intro',
    inbound_follow_up: 'Inbound follow-up',
    research_only:     'Research only',
    none:              null
};

// Badge CSS class per action: Contact=success (green), Watch=warning (yellow), Skip=error (red), Research=default.
const ACTION_BADGE_CLASS = {
    Contact:  'slds-badge slds-theme_success',
    Watch:    'slds-badge slds-theme_warning',
    Skip:     'slds-badge slds-theme_error',
    Research: 'slds-badge slds-theme_shade'
};

const CHANGE_HINT_MAX = 120;

export default class AriaQueue extends NavigationMixin(LightningElement) {

    _queueResult;

    // AC-084: wire getRepQueue for the running user.
    @wire(getRepQueue, { userId: USER_ID })
    wiredQueue(result) {
        this._queueResult = result;
    }

    get isLoading() {
        return !this._queueResult;
    }

    get hasError() {
        return this._queueResult && this._queueResult.error;
    }

    // AC-085: map raw SF records to display rows.
    get rows() {
        var data = this._queueResult && this._queueResult.data;
        if (!data || data.length === 0) return [];
        return data.map(function(r) {
            var hint = r.What_Would_Change__c || '';
            return {
                id:          r.Id,
                accountId:   r.Account__c,
                accountName: r.Account__r ? r.Account__r.Name : r.Account__c,
                actionLabel:      r.Action__c || '—',
                actionBadgeClass: ACTION_BADGE_CLASS[r.Action__c] || 'slds-badge',
                routeLabel:  ROUTE_LABELS[r.Route__c] || null,
                changeHint:  hint.length > CHANGE_HINT_MAX ? hint.slice(0, CHANGE_HINT_MAX) + '…' : (hint || null)
            };
        });
    }

    get hasRows() {
        return this.rows.length > 0;
    }

    get isEmpty() {
        return this._queueResult && this._queueResult.data && this._queueResult.data.length === 0;
    }

    // AC-085: navigate to the Account record page on row click.
    handleRowClick(event) {
        event.preventDefault();
        var accountId = event.currentTarget.dataset.id;
        // Find the Account__c for this row id.
        var row = this.rows.find(function(r) { return r.id === accountId; });
        if (!row) return;
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: {
                recordId:   row.accountId,
                actionName: 'view'
            }
        });
    }
}
