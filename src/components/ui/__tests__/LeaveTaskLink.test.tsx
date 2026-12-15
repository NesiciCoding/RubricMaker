import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LeaveTaskLink } from '../LeaveTaskLink';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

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
});
