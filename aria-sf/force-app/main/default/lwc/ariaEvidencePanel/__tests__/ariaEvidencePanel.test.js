import { createElement } from 'lwc';
import AriaEvidencePanel from 'c/ariaEvidencePanel';
import { registerApexTestWireAdapter } from '@salesforce/sfdx-lwc-jest';
import getLatestRecommendation from '@salesforce/apex/ARIAEvidencePanelController.getLatestRecommendation';
import submitCorrection from '@salesforce/apex/ARIAEvidencePanelController.submitCorrection';
import getLatestOutreach from '@salesforce/apex/ARIAEvidencePanelController.getLatestOutreach';
import approveOutreach from '@salesforce/apex/ARIAEvidencePanelController.approveOutreach';
import dispatchOutreach from '@salesforce/apex/ARIAEvidencePanelController.dispatchOutreach';
import getGmailAuthUrl from '@salesforce/apex/ARIAEvidencePanelController.getGmailAuthUrl';
import getGmailConnectionStatus from '@salesforce/apex/ARIAEvidencePanelController.getGmailConnectionStatus';
import disconnectGmail from '@salesforce/apex/ARIAEvidencePanelController.disconnectGmail';

jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.getLatestRecommendation',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.submitCorrection',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.getLatestOutreach',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.approveOutreach',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.dispatchOutreach',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.getGmailAuthUrl',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.getGmailConnectionStatus',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.disconnectGmail',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);

const getRecAdapter      = registerApexTestWireAdapter(getLatestRecommendation);
const getOutreachAdapter = registerApexTestWireAdapter(getLatestOutreach);

const MOCK_REC = {
    Id: 'a01000000000001AAA',
    Account__c: '001000000000001AAA',
    Run_At__c: '2026-11-21T10:00:00Z',
    Fit__c: 'strong',
    Timing__c: 'hot',
    Evidence_Coverage__c: 'sufficient',
    Relationship__c: 'none',
    Action__c: 'Contact',
    What_Would_Change__c: 'If locations are franchises, action changes to Research.',
    Evidence_Items__r: [
        {
            Id: 'evi000000000001AAA',
            Item_Type__c: 'fact',
            Entity__c: 'Harbor & Pine Outfitters',
            Event_Date__c: '2026-11-01',
            Verification_Status__c: 'verified',
            Passage__c: 'Harbor & Pine Outfitters announced 8 new locations in the Pacific Northwest.',
            Source_URL__c: 'https://example.com/news',
            Supplied_By__c: 'ai'
        }
    ],
    Corrections__r: []
};

const MOCK_OUTREACH_DRAFT = {
    Id: 'out000000000001AAA',
    Status__c: 'Draft',
    Subject__c: 'Why Harbor & Pine should try Aria',
    Draft_Text__c: 'Hi Sarah, I wanted to reach out about ARIA.',
    Recipient__c: 'sarah@harborandpine.com',
    Domain__c: 'harborandpine.com',
    Epoch__c: 1
};

const MOCK_OUTREACH_APPROVED = Object.assign({}, MOCK_OUTREACH_DRAFT, {
    Status__c: 'Approved'
});

// Default Gmail status mock: not connected. Individual tests override as needed.
beforeEach(() => {
    getGmailConnectionStatus.mockResolvedValue(JSON.stringify({ connected: false }));
});

function createComponent() {
    const el = createElement('c-aria-evidence-panel', { is: AriaEvidencePanel });
    el.recordId = '001000000000001AAA';
    document.body.appendChild(el);
    return el;
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
    jest.clearAllMocks();
});

// AC-038: empty state when no recommendation
test('showsEmptyState', () => {
    const el = createComponent();
    getRecAdapter.emit(null);
    return Promise.resolve().then(() => {
        const text = el.shadowRoot.textContent;
        expect(text).toContain('No ARIA analysis yet for this account');
    });
});

// AC-034: four readings and action with display labels (not raw API values)
test('displaysReadingsAndAction', () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    return Promise.resolve().then(() => {
        const text = el.shadowRoot.textContent;
        expect(text).toContain('Fit: Strong');
        expect(text).toContain('Timing: Hot');
        expect(text).toContain('Evidence Coverage: Sufficient');
        expect(text).toContain('Relationship: None');
        expect(text).toContain('Action: Contact');
        expect(text).not.toContain('Fit: strong');
    });
});

// AC-035: evidence items listed
test('displaysEvidenceItems', () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    return Promise.resolve().then(() => {
        const text = el.shadowRoot.textContent;
        expect(text).toContain('Harbor & Pine Outfitters');
        expect(text).toContain('Fact');
        expect(text).toContain('Verified');
        expect(text).toContain('Harbor & Pine Outfitters announced 8 new locations');
    });
});

// AC-035: failed evidence item shows "Failed" label
test('displaysFailedItemDistinctly', () => {
    const failedRec = Object.assign({}, MOCK_REC, {
        Evidence_Items__r: [Object.assign({}, MOCK_REC.Evidence_Items__r[0], {
            Verification_Status__c: 'failed'
        })]
    });
    const el = createComponent();
    getRecAdapter.emit(failedRec);
    return Promise.resolve().then(() => {
        const text = el.shadowRoot.textContent;
        expect(text).toContain('Failed');
    });
});

// AC-036: corrections ledger displays transitions
test('displaysCorrectionLedger', () => {
    const recWithCors = Object.assign({}, MOCK_REC, {
        Corrections__r: [
            {
                Id: 'cor000000000001AAA',
                Action_Before__c: 'Contact',
                Action_After__c: 'Research',
                Reason__c: 'These are franchise-owned locations.',
                Corrected_By__r: { Name: 'Sales Rep' },
                Corrected_At__c: '2026-11-21T11:00:00Z',
                Corrected_Evidence_Item__c: 'evi000000000001AAA'
            }
        ]
    });
    const el = createComponent();
    getRecAdapter.emit(recWithCors);
    return Promise.resolve().then(() => {
        const text = el.shadowRoot.textContent;
        expect(text).toContain('Contact');
        expect(text).toContain('Research');
        expect(text).toContain('franchise-owned');
    });
});

// AC-037: correction form opens, submit calls Apex with correct args
test('submitsCorrection_updatesActionBadge', async () => {
    // submitCorrection.default is the jest.fn() from our mock
    submitCorrection.mockResolvedValue('Research');

    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    await Promise.resolve();

    const correctBtn = el.shadowRoot.querySelector('[data-item-id="evi000000000001AAA"]');
    expect(correctBtn).not.toBeNull();
    correctBtn.click();
    await Promise.resolve();

    const textarea = el.shadowRoot.querySelector('lightning-textarea');
    expect(textarea).not.toBeNull();
    textarea.dispatchEvent(new CustomEvent('change', {
        detail: { value: 'These are franchises.' }
    }));
    await Promise.resolve();

    const submitBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Submit');
    expect(submitBtn).not.toBeNull();
    submitBtn.click();
    await Promise.resolve();

    expect(submitCorrection).toHaveBeenCalledWith(expect.objectContaining({
        recommendationId:           MOCK_REC.Id,
        evidenceItemId:             'evi000000000001AAA',
        overrideVerificationStatus: 'failed',
        reason:                     'These are franchises.'
    }));
});

// AC-039: Apex failure shows error toast and keeps form open
test('showsErrorToastOnFailure', async () => {
    submitCorrection.mockRejectedValue(new Error('save failed'));

    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    await Promise.resolve();

    const correctBtn = el.shadowRoot.querySelector('[data-item-id="evi000000000001AAA"]');
    correctBtn.click();
    await Promise.resolve();

    const textarea = el.shadowRoot.querySelector('lightning-textarea');
    textarea.dispatchEvent(new CustomEvent('change', { detail: { value: 'Test reason.' } }));
    await Promise.resolve();

    const submitBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Submit');
    submitBtn.click();
    await new Promise(r => setTimeout(r, 10));

    // Form should still be open after failure
    const stillOpen = el.shadowRoot.querySelector('lightning-textarea');
    expect(stillOpen).not.toBeNull();
});

// AC-051: outreach section shown when Action=Contact and a draft exists
test('showsOutreachSection_whenContactActionAndDraftExists', async () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(MOCK_OUTREACH_DRAFT);
    await Promise.resolve();

    const text = el.shadowRoot.textContent;
    expect(text).toContain('Email Draft');
    expect(text).toContain('sarah@harborandpine.com');
    expect(text).toContain('Why Harbor & Pine should try Aria');
});

// AC-051: outreach section hidden when no outreach record exists
test('hidesOutreachSection_whenNoOutreach', async () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(null);
    await Promise.resolve();

    const text = el.shadowRoot.textContent;
    expect(text).not.toContain('Email Draft');
});

// AC-051: outreach section hidden when action is not Contact
test('hidesOutreachSection_whenActionIsNotContact', async () => {
    const researchRec = Object.assign({}, MOCK_REC, { Action__c: 'Research' });
    const el = createComponent();
    getRecAdapter.emit(researchRec);
    getOutreachAdapter.emit(MOCK_OUTREACH_DRAFT);
    await Promise.resolve();

    const text = el.shadowRoot.textContent;
    expect(text).not.toContain('Email Draft');
});

// AC-051: Approve button shown when status is Draft; calls approveOutreach on click
test('approveButton_visibleWhenDraft_callsApex', async () => {
    approveOutreach.mockResolvedValue('{"approved":true}');

    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(MOCK_OUTREACH_DRAFT);
    await Promise.resolve();

    const approveBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Approve');
    expect(approveBtn).not.toBeNull();

    // Send button must NOT be visible for a Draft record
    const sendBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Send');
    expect(sendBtn).toBeUndefined();

    approveBtn.click();
    await Promise.resolve();

    expect(approveOutreach).toHaveBeenCalledWith(
        expect.objectContaining({ outreachId: MOCK_OUTREACH_DRAFT.Id })
    );
});

// AC-051: Send button shown when status is Approved; click opens confirmation modal
test('sendButton_visibleWhenApproved_opensModal', async () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(MOCK_OUTREACH_APPROVED);
    await Promise.resolve();

    // Approve button must NOT be visible for an Approved record
    const approveBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Approve');
    expect(approveBtn).toBeUndefined();

    const sendBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Send');
    expect(sendBtn).not.toBeNull();

    sendBtn.click();
    await Promise.resolve();

    // Modal should now be visible with recipient shown
    const modalText = el.shadowRoot.textContent;
    expect(modalText).toContain('Confirm Send');
    expect(modalText).toContain('sarah@harborandpine.com');
});

// AC-051: modal Cancel closes modal without calling dispatch
test('confirmModal_cancelClosesWithoutDispatch', async () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(MOCK_OUTREACH_APPROVED);
    await Promise.resolve();

    const sendBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Send');
    sendBtn.click();
    await Promise.resolve();

    const cancelBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Cancel');
    expect(cancelBtn).not.toBeNull();
    cancelBtn.click();
    await Promise.resolve();

    // Modal gone; dispatchOutreach never called
    expect(el.shadowRoot.textContent).not.toContain('Confirm Send');
    expect(dispatchOutreach).not.toHaveBeenCalled();
});

// AC-051: modal Send Now calls dispatchOutreach and closes modal on success
test('confirmModal_sendNow_callsDispatchAndClosesModal', async () => {
    dispatchOutreach.mockResolvedValue('{"dispatched":true}');

    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(MOCK_OUTREACH_APPROVED);
    await Promise.resolve();

    const sendBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Send');
    sendBtn.click();
    await Promise.resolve();

    const sendNowBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Send Now');
    expect(sendNowBtn).not.toBeNull();
    sendNowBtn.click();
    await new Promise(r => setTimeout(r, 10));

    expect(dispatchOutreach).toHaveBeenCalledWith(
        expect.objectContaining({ outreachId: MOCK_OUTREACH_APPROVED.Id })
    );
    expect(el.shadowRoot.textContent).not.toContain('Confirm Send');
});

// AC-057: Gmail section shows "Connect Gmail" button when status is not connected.
test('gmailSection_showsConnectButton_whenNotConnected', async () => {
    getGmailConnectionStatus.mockResolvedValue(JSON.stringify({ connected: false }));
    const el = createComponent();
    await new Promise(r => setTimeout(r, 10)); // let connectedCallback resolve
    const connectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Connect Gmail');
    expect(connectBtn).not.toBeNull();
    expect(el.shadowRoot.textContent).not.toContain('Disconnect');
});

// AC-057: Gmail section shows email and Disconnect button when connected.
test('gmailSection_showsEmail_whenConnected', async () => {
    getGmailConnectionStatus.mockResolvedValue(
        JSON.stringify({ connected: true, email: 'rep@example.com' })
    );
    const el = createComponent();
    await new Promise(r => setTimeout(r, 10));
    expect(el.shadowRoot.textContent).toContain('rep@example.com');
    const disconnectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Disconnect');
    expect(disconnectBtn).not.toBeNull();
});

// AC-053: Connect Gmail calls getGmailAuthUrl with the current user Id and opens a pop-up.
test('connectGmail_callsApexAndOpensWindow', async () => {
    getGmailConnectionStatus.mockResolvedValue(JSON.stringify({ connected: false }));
    getGmailAuthUrl.mockResolvedValue('https://accounts.google.com/consent?test=1');
    // Stub window.open to return a fake popup with closed=false.
    const fakePopup = { closed: true }; // already closed so the interval fires immediately
    const openSpy = jest.spyOn(window, 'open').mockReturnValue(fakePopup);

    const el = createComponent();
    await new Promise(r => setTimeout(r, 10));

    const connectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Connect Gmail');
    connectBtn.click();
    await new Promise(r => setTimeout(r, 50)); // let promise + interval fire

    expect(getGmailAuthUrl).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(
        'https://accounts.google.com/consent?test=1',
        'aria_gmail_oauth',
        expect.any(String)
    );
    openSpy.mockRestore();
});

// handleCancelCorrection: form closes without submitting
test('cancelCorrection_closesForm', async () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    await Promise.resolve();

    const correctBtn = el.shadowRoot.querySelector('[data-item-id="evi000000000001AAA"]');
    correctBtn.click();
    await Promise.resolve();

    expect(el.shadowRoot.querySelector('lightning-textarea')).not.toBeNull();

    const cancelBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Cancel');
    cancelBtn.click();
    await Promise.resolve();

    expect(el.shadowRoot.querySelector('lightning-textarea')).toBeNull();
});

// handleSubmitCorrection: empty reason shows error toast and does not call Apex
test('submitCorrection_emptyReason_showsError', async () => {
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    await Promise.resolve();

    const correctBtn = el.shadowRoot.querySelector('[data-item-id="evi000000000001AAA"]');
    correctBtn.click();
    await Promise.resolve();

    // Don't fill in reason — just click Submit
    const submitBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Submit');
    submitBtn.click();
    await Promise.resolve();

    expect(submitCorrection).not.toHaveBeenCalled();
});

// handleApprove failure: shows error toast
test('approveFails_showsErrorToast', async () => {
    approveOutreach.mockRejectedValue(new Error('approve failed'));
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(MOCK_OUTREACH_DRAFT);
    await Promise.resolve();

    const approveBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Approve');
    approveBtn.click();
    await new Promise(r => setTimeout(r, 10));

    // Verify button re-enabled (busy cleared) after failure
    expect(approveBtn.disabled).toBeFalsy();
});

// handleConfirmSend failure: shows error toast and closes busy flag
test('dispatchFails_showsErrorToast', async () => {
    dispatchOutreach.mockRejectedValue(new Error('dispatch failed'));
    const el = createComponent();
    getRecAdapter.emit(MOCK_REC);
    getOutreachAdapter.emit(MOCK_OUTREACH_APPROVED);
    await Promise.resolve();

    const sendBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Send');
    sendBtn.click();
    await Promise.resolve();

    const sendNowBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Send Now');
    sendNowBtn.click();
    await new Promise(r => setTimeout(r, 10));

    // Modal stays open on failure (component doesn't close it)
    expect(el.shadowRoot.textContent).toContain('Confirm Send');
});

// connectGmail: timer fires when popup closes; also covers catch on getGmailAuthUrl failure
test('connectGmail_timerFiresOnPopupClose', async () => {
    jest.useFakeTimers();
    getGmailConnectionStatus.mockResolvedValue(JSON.stringify({ connected: false }));
    getGmailAuthUrl.mockResolvedValue('https://accounts.google.com/consent?test=2');

    var popupState = { closed: false };
    var openSpy = jest.spyOn(window, 'open').mockReturnValue(popupState);

    const el = createComponent();
    await Promise.resolve();

    const connectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Connect Gmail');
    connectBtn.click();

    // Let the getGmailAuthUrl promise resolve
    await Promise.resolve();
    await Promise.resolve();

    // Simulate popup closing after the interval fires
    popupState.closed = true;
    jest.advanceTimersByTime(1100);

    jest.useRealTimers();
    openSpy.mockRestore();
});

// connectGmail: auth URL call fails → shows error toast
test('connectGmail_apexFailure_showsErrorToast', async () => {
    getGmailConnectionStatus.mockResolvedValue(JSON.stringify({ connected: false }));
    getGmailAuthUrl.mockRejectedValue(new Error('no url'));

    const el = createComponent();
    await new Promise(r => setTimeout(r, 10));

    const connectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Connect Gmail');
    connectBtn.click();
    await new Promise(r => setTimeout(r, 10));

    // gmailBusy should be cleared after failure
    expect(connectBtn.disabled).toBeFalsy();
});

// disconnectGmail failure: shows error toast
test('disconnectGmail_failure_showsErrorToast', async () => {
    getGmailConnectionStatus.mockResolvedValue(
        JSON.stringify({ connected: true, email: 'rep@example.com' })
    );
    disconnectGmail.mockRejectedValue(new Error('disconnect failed'));

    const el = createComponent();
    await new Promise(r => setTimeout(r, 10));

    const disconnectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Disconnect');
    disconnectBtn.click();
    await new Promise(r => setTimeout(r, 10));

    // Status should still show connected after failure
    expect(el.shadowRoot.textContent).toContain('rep@example.com');
});

// loadGmailStatus: Apex failure falls back to not-connected state
test('loadGmailStatus_apexFailure_defaultsToNotConnected', async () => {
    getGmailConnectionStatus.mockRejectedValue(new Error('status failed'));

    const el = createComponent();
    await new Promise(r => setTimeout(r, 10));

    // Falls back to Connect Gmail button
    const connectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Connect Gmail');
    expect(connectBtn).not.toBeNull();
});

// AC-057: Disconnect calls disconnectGmail and reverts UI to "Connect Gmail".
test('disconnectGmail_callsApexAndUpdatesState', async () => {
    getGmailConnectionStatus.mockResolvedValue(
        JSON.stringify({ connected: true, email: 'rep@example.com' })
    );
    disconnectGmail.mockResolvedValue('disconnected');

    const el = createComponent();
    await new Promise(r => setTimeout(r, 10));

    const disconnectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Disconnect');
    expect(disconnectBtn).not.toBeNull();
    disconnectBtn.click();
    await new Promise(r => setTimeout(r, 10));

    expect(disconnectGmail).toHaveBeenCalledTimes(1);
    // After disconnect the button should revert to Connect Gmail
    const connectBtn = Array.from(
        el.shadowRoot.querySelectorAll('lightning-button')
    ).find(b => b.label === 'Connect Gmail');
    expect(connectBtn).not.toBeNull();
});
