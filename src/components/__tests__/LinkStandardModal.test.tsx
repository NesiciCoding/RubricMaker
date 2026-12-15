import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import LinkStandardModal from '../Standards/LinkStandardModal';
import { STANDARDS_KEY_SETTINGS_PATH } from '../../utils/standardsKeyLink';

const mockSettings = vi.hoisted(() => ({ standardsApiKey: '' as string | undefined }));

vi.mock('../../context/AppContext', () => ({
    useSettings: () => ({ settings: mockSettings }),
}));

vi.mock('../Standards/StandardsPickerModal', () => ({
    default: () => <div>mock-picker</div>,
}));

function renderModal(onClose = vi.fn()) {
    const router = createMemoryRouter(
        [
            { path: '/rubrics/r1', element: <LinkStandardModal onSelect={vi.fn()} onClose={onClose} /> },
            { path: '/settings', element: <div>settings-page</div> },
        ],
        { initialEntries: ['/rubrics/r1'] }
    );
    render(<RouterProvider router={router} />);
    return { router, onClose };
}

describe('LinkStandardModal', () => {
    beforeEach(() => {
        mockSettings.standardsApiKey = '';
    });

    it('opens the picker when a key is set', () => {
        mockSettings.standardsApiKey = 'k';
        renderModal();
        expect(screen.getByText('mock-picker')).toBeInTheDocument();
    });

    it('without a key, links to the standards card in Settings → Teaching (#1509)', () => {
        const { router, onClose } = renderModal();
        expect(screen.getByText('tests.standards_api_key_required')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.action_open_settings'));
        expect(onClose).toHaveBeenCalled();
        const { pathname, search, hash } = router.state.location;
        expect(`${pathname}${search}${hash}`).toBe(STANDARDS_KEY_SETTINGS_PATH);
        expect(screen.getByText('settings-page')).toBeInTheDocument();
    });
});
