import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeaveTaskLink } from '../LeaveTaskLink';
import { buildSebQuitUrl, quitSafeExamBrowser } from '../../../utils/sebConfig';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../utils/sebConfig', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../../utils/sebConfig')>()),
    quitSafeExamBrowser: vi.fn(),
}));

const originalUserAgent = window.navigator.userAgent;

function runInSeb() {
    Object.defineProperty(window.navigator, 'userAgent', { value: 'Mozilla/5.0 SEB/3.10', configurable: true });
}

function renderAt(url: string, portalOnly?: boolean) {
    return render(
        <MemoryRouter initialEntries={[url]}>
            <LeaveTaskLink portalOnly={portalOnly} />
        </MemoryRouter>
    );
}

describe('LeaveTaskLink (#1526)', () => {
    it('leads back to the portal tab named by ?from=', () => {
        renderAt('/test/x?from=%2Fportal%2Fs1%3Ftab%3Dassignments');
        expect(screen.getByRole('link', { name: 'sharedPages.back_to_portal' })).toHaveAttribute(
            'href',
            '/portal/s1?tab=assignments'
        );
    });

    it('falls back to the start page, never the teacher dashboard wording', () => {
        renderAt('/feedback/x');
        expect(screen.getByRole('link', { name: 'sharedPages.go_start' })).toHaveAttribute('href', '/');
    });

    it('renders nothing without a portal to return to when asked to', () => {
        const { container } = renderAt('/test/x?from=%2Fsettings', true);
        expect(container).toBeEmptyDOMElement();
    });

    describe('inside Safe Exam Browser', () => {
        afterEach(() => {
            Object.defineProperty(window.navigator, 'userAgent', { value: originalUserAgent, configurable: true });
        });

        it('quits the browser instead of opening the app in the kiosk', () => {
            runInSeb();
            renderAt('/test/x?from=%2Fportal%2Fs1%3Ftab%3Dassignments');
            expect(screen.queryByRole('link')).toBeNull();
            fireEvent.click(screen.getByRole('button', { name: 'tests.taking.seb_quit' }));
            expect(quitSafeExamBrowser).toHaveBeenCalledWith(buildSebQuitUrl());
        });

        it('renders nothing when only a way back to the portal was wanted', () => {
            runInSeb();
            const { container } = renderAt('/test/x?from=%2Fportal%2Fs1%3Ftab%3Dassignments', true);
            expect(container).toBeEmptyDOMElement();
        });
    });
});
