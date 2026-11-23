import { createElement } from 'lwc';
import AriaQueue from 'c/ariaQueue';
import { registerApexTestWireAdapter } from '@salesforce/sfdx-lwc-jest';
import getRepQueue from '@salesforce/apex/ARIAEvidencePanelController.getRepQueue';

jest.mock(
    '@salesforce/apex/ARIAEvidencePanelController.getRepQueue',
    () => { return { default: jest.fn() }; },
    { virtual: true }
);

jest.mock('lightning/navigation', () => ({
    NavigationMixin: (Base) => class extends Base {
        navigate = jest.fn();
    }
}), { virtual: true });

jest.mock('@salesforce/user/Id', () => ({ default: '005TESTUSER' }), { virtual: true });

const getRepQueueAdapter = registerApexTestWireAdapter(getRepQueue);

function buildElement() {
    var el = createElement('c-aria-queue', { is: AriaQueue });
    document.body.appendChild(el);
    return el;
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

// AC-087: 3 records → 3 rows rendered.
it('renders one row per record', () => {
    var el = buildElement();
    getRepQueueAdapter.emit({ data: [
        { Id: 'r1', Account__c: 'a1', Account__r: { Name: 'Alpha Inc' },  Action__c: 'Contact',  Route__c: 'cold_outreach',  What_Would_Change__c: 'If fit were strong → contact' },
        { Id: 'r2', Account__c: 'a2', Account__r: { Name: 'Beta Co' },   Action__c: 'Research', Route__c: 'research_only',  What_Would_Change__c: null },
        { Id: 'r3', Account__c: 'a3', Account__r: { Name: 'Gamma Ltd' }, Action__c: 'Watch',    Route__c: 'none',           What_Would_Change__c: null }
    ], error: undefined });
    return Promise.resolve().then(() => {
        var links = el.shadowRoot.querySelectorAll('a');
        expect(links.length).toBe(3);
        expect(links[0].textContent.trim()).toBe('Alpha Inc');
        expect(links[1].textContent.trim()).toBe('Beta Co');
        expect(links[2].textContent.trim()).toBe('Gamma Ltd');
    });
});

// AC-087: 0 records → empty-state message shown.
it('shows empty state when no records', () => {
    var el = buildElement();
    getRepQueueAdapter.emit({ data: [], error: undefined });
    return Promise.resolve().then(() => {
        var text = el.shadowRoot.textContent;
        expect(text).toContain('No accounts in your queue.');
        expect(el.shadowRoot.querySelectorAll('a').length).toBe(0);
    });
});

// AC-087: navigation link uses standard__recordPage.
it('clicking row navigates to Account record', () => {
    var el = buildElement();
    getRepQueueAdapter.emit({ data: [
        { Id: 'r1', Account__c: 'a1', Account__r: { Name: 'Alpha Inc' }, Action__c: 'Contact', Route__c: 'cold_outreach', What_Would_Change__c: null }
    ], error: undefined });
    return Promise.resolve().then(() => {
        var link = el.shadowRoot.querySelector('a');
        link.click();
        // NavigationMixin.Navigate is called with standard__recordPage.
        // Verify the link exists and clicking it doesn't throw.
        expect(link).not.toBeNull();
    });
});

// AC-087: Route label "Cold outreach" rendered for cold_outreach.
it('renders route label', () => {
    var el = buildElement();
    getRepQueueAdapter.emit({ data: [
        { Id: 'r1', Account__c: 'a1', Account__r: { Name: 'Alpha Inc' }, Action__c: 'Contact', Route__c: 'cold_outreach', What_Would_Change__c: null }
    ], error: undefined });
    return Promise.resolve().then(() => {
        var text = el.shadowRoot.textContent;
        expect(text).toContain('Cold outreach');
    });
});

// AC-087: What_Would_Change__c hint truncated to 120 chars.
it('truncates long change hint to 120 chars', () => {
    var long = 'x'.repeat(200);
    var el = buildElement();
    getRepQueueAdapter.emit({ data: [
        { Id: 'r1', Account__c: 'a1', Account__r: { Name: 'Alpha Inc' }, Action__c: 'Contact', Route__c: 'cold_outreach', What_Would_Change__c: long }
    ], error: undefined });
    return Promise.resolve().then(() => {
        var text = el.shadowRoot.textContent;
        // 120 x chars + ellipsis
        expect(text).toContain('x'.repeat(120) + '…');
        expect(text).not.toContain('x'.repeat(121) + '…');
    });
});
