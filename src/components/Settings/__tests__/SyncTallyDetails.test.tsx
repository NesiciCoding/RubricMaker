import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SyncTallyDetails from '../SyncTallyDetails';
import { loadHydrateTally, saveHydrateTally } from '../../../store/storage';
import type { HydrateTally } from '../../../services/database/hydrateReport';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, vars?: Record<string, unknown>) => (vars ? `${key} ${JSON.stringify(vars)}` : key),
    }),
}));

const tally: HydrateTally = {
    since: '2026-12-01T00:00:00.000Z',
    hydrates: 4,
    collections: {
        studentRubrics: { delta: 1, full: { 'no-watermark': 1, 'write-trimmed': 2 } },
        students: { delta: 4, full: {} },
        someFutureTable: { delta: 0, full: { 'stale-watermark': 1 } },
    },
};

beforeEach(() => localStorage.clear());

describe('SyncTallyDetails', () => {
    it('shows nothing before the first sync', () => {
        const { container } = render(<SyncTallyDetails />);
        expect(container).toBeEmptyDOMElement();
    });

    it('sums the syncs and breaks them down per kind of data', () => {
        saveHydrateTally(tally);
        render(<SyncTallyDetails />);

        const summary = screen.getByText(/sync_tally_summary/).textContent!;
        expect(summary).toContain('"count":4');
        expect(summary).toContain('"delta":5');
        expect(summary).toContain('"full":4');
        expect(screen.getByRole('status').textContent).toContain('"count":2');

        const grades = screen.getByRole('row', { name: /sync_tally_collection_grades/ });
        expect(
            within(grades)
                .getAllByRole('cell')
                .map((c) => c.textContent)
        ).toEqual(['1', '3', '2']);
        expect(screen.getByRole('rowheader', { name: 'someFutureTable' })).toBeInTheDocument();
    });

    it('leaves out the storage warning when no full download was caused by storage', () => {
        saveHydrateTally({ ...tally, collections: { students: { delta: 2, full: { 'no-watermark': 1 } } } });
        render(<SyncTallyDetails />);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('shows the counts a sync saves while Settings stays open', () => {
        render(<SyncTallyDetails />);
        expect(screen.queryByTestId('sync-tally')).not.toBeInTheDocument();

        act(() => saveHydrateTally(tally));
        expect(screen.getByTestId('sync-tally')).toBeInTheDocument();

        act(() => saveHydrateTally({ ...tally, hydrates: 9 }));
        expect(screen.getByText(/sync_tally_summary/).textContent).toContain('"count":9');
    });

    it('resets the counts', () => {
        saveHydrateTally(tally);
        const { container } = render(<SyncTallyDetails />);
        fireEvent.click(screen.getByRole('button', { name: /sync_tally_action_reset/ }));
        expect(loadHydrateTally()).toBeNull();
        expect(container).toBeEmptyDOMElement();
    });
});
