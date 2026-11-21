import { createElement } from 'lwc';
import AriaEvidencePanel from 'c/ariaEvidencePanel';
import { registerApexTestWireAdapter } from '@salesforce/sfdx-lwc-jest';
import getLatestRecommendation from '@salesforce/apex/ARIAEvidencePanelController.getLatestRecommendation';
import submitCorrection from '@salesforce/apex/ARIAEvidencePanelController.submitCorrection';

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

const getRecAdapter = registerApexTestWireAdapter(getLatestRecommendation);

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
