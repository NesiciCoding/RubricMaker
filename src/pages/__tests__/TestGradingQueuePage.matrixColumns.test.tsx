import React from 'react';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type AppSettings, type Student, type StudentTest, type Test } from '../../types';
import { clearGradeQueueSession, gradeQueueSessionKey, loadGradeQueueSession } from '../../utils/gradeQueueSession';

const settings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'light',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    gradeQueueView: 'matrix',
};

const student: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const test: Test = {
    id: 't1',
    name: 'Unit test',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    sections: [
        { id: 'secA', title: 'Reading' },
        { id: 'secB', title: 'Writing' },
    ],
    questions: [
        { id: 'q1', type: 'open', prompt: 'Explain why.', points: 5, sectionId: 'secB' },
        { id: 'q2', type: 'open', prompt: 'Summarise.', points: 3, sectionId: 'secA' },
        { id: 'q3', type: 'open', prompt: 'Describe.', points: 2, sectionId: 'secB' },
    ],
};

const attempt: StudentTest = {
    id: 'st1',
    testId: 't1',
    studentId: 's1',
    answers: [
        { questionId: 'q1', response: 'Because it rained.' },
        { questionId: 'q2', response: 'It was wet.', pointsEarned: 3 },
        { questionId: 'q3', response: 'Grey.' },
    ],
    status: 'submitted',
    startedAt: '2026-01-01T09:00:00.000Z',
};

const showToast = vi.fn();
const updateSettings = vi.fn();

vi.mock('../../context/useStore', () => ({
    useStoreSelector: (selector: (state: unknown) => unknown) =>
        selector({ tests: [test], studentTests: [attempt], students: [student] }),
    useStoreActions: () => ({
        saveStudentTest: vi.fn(),
        updateTest: vi.fn(),
        recordCommentBankUsage: vi.fn(),
        addCommentBankItem: vi.fn(),
    }),
}));

vi.mock('../../context/AppContext', () => ({
    useSettings: () => ({ settings, updateSettings }),
}));

vi.mock('../../hooks/useSharedMaterials', () => ({
    useOwnOrSharedItem: () => ({ item: test, entry: undefined, loading: false }),
}));

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: false, userId: 'u1', status: 'offline' }),
}));

vi.mock('../../hooks/useClassRoles', () => ({
    useCanEditStudentWork: () => () => true,
    useMyClassRoles: () => null,
}));

vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast, dismissToast: vi.fn() }),
}));

vi.mock('../../components/Layout/Topbar', () => ({
    default: ({ title, actions }: { title: string; actions?: React.ReactNode }) => (
        <div>
            {title}
            {actions}
        </div>
    ),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en' },
    }),
}));

async function renderQueue() {
    const Page = (await import('../TestGradingQueuePage')).default;
    const router = createMemoryRouter([{ path: '/tests/:testId/grade', element: <Page /> }], {
        initialEntries: ['/tests/t1/grade'],
    });
    return render(<RouterProvider router={router} />);
}

function columnHeaders(): string[] {
    const table = screen.getByRole('table', { name: 'tests.queue.matrix_label' });
    const rows = within(table).getAllByRole('row');
    const header = rows.find((r) => within(r).queryByText('tests.queue.student_col'))!;
    return within(header)
        .getAllByRole('columnheader')
        .slice(2)
        .map((th) => th.textContent?.replace(/\s+/g, '') ?? '');
}

const key = gradeQueueSessionKey('t1', 'u1');

function cellButtons(): HTMLElement[] {
    return screen.getAllByRole('button', { name: 'tests.queue.cell_open_aria' });
}

function columnHeaderOf(cell: HTMLElement): string {
    const td = cell.closest('td')!;
    const index = Array.from(td.parentElement!.children).indexOf(td);
    const table = screen.getByRole('table', { name: 'tests.queue.matrix_label' });
    const header = within(table)
        .getAllByRole('row')
        .find((r) => within(r).queryByText('tests.queue.student_col'))!;
    return header.children[index].textContent?.replace(/\s+/g, '') ?? '';
}

function selectedCell(): HTMLElement | undefined {
    return cellButtons().find((b) => b.style.border.startsWith('2px'));
}

describe('test grading queue matrix grouping and filtering', () => {
    beforeEach(() => clearGradeQueueSession(key));
    afterEach(() => {
        cleanup();
        clearGradeQueueSession(key);
    });

    it('shows every question in authored order by default', async () => {
        await renderQueue();
        expect(columnHeaders()).toEqual(['Q1/5', 'Q2/3', 'Q3/2']);
        expect(screen.queryByTestId('matrix-group-row')).not.toBeInTheDocument();
    });

    it('groups the columns by section under a band', async () => {
        await renderQueue();
        fireEvent.change(screen.getByTestId('matrix-group-by'), { target: { value: 'section' } });
        expect(columnHeaders()).toEqual(['Q2/3', 'Q1/5', 'Q3/2']);
        const band = screen.getByTestId('matrix-group-row');
        expect(within(band).getByText('Reading')).toHaveAttribute('colspan', '1');
        expect(within(band).getByText('Writing')).toHaveAttribute('colspan', '2');
    });

    it('filters to one section, then clears back to every question', async () => {
        await renderQueue();
        fireEvent.change(screen.getByTestId('matrix-column-filter'), { target: { value: 'section::secA' } });
        expect(columnHeaders()).toEqual(['Q2/3']);
        fireEvent.click(screen.getByRole('button', { name: 'tests.matrix_columns.clear_filter' }));
        expect(columnHeaders()).toEqual(['Q1/5', 'Q2/3', 'Q3/2']);
    });

    it('still counts a draft on a question the filter hides as unsaved', async () => {
        await renderQueue();
        fireEvent.click(cellButtons()[0]);
        fireEvent.change(screen.getByLabelText('tests.queue.points_aria'), { target: { value: '2' } });
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        expect(screen.getByText('tests.queue.unsaved_badge')).toBeInTheDocument();
        fireEvent.change(screen.getByTestId('matrix-column-filter'), { target: { value: 'section::secA' } });
        expect(columnHeaders()).toEqual(['Q2/3']);
        expect(screen.getByText('tests.queue.unsaved_badge')).toBeInTheDocument();
    });

    it('keeps the session while answers the filter hides are still open', async () => {
        await renderQueue();
        fireEvent.click(cellButtons()[0]);
        fireEvent.click(screen.getByRole('button', { name: 'tests.queue.skip' }));
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        // Only the already-saved Q2 is left on screen: settled, but Q1's skip and Q3 are not.
        fireEvent.change(screen.getByTestId('matrix-column-filter'), { target: { value: 'section::secA' } });
        await waitFor(() => expect(loadGradeQueueSession(key)?.skipped).toContain('st1:q1'), { timeout: 2000 });
        await new Promise((r) => setTimeout(r, 500));
        expect(loadGradeQueueSession(key)?.skipped).toContain('st1:q1');
    });

    it("shows each student's % over the questions the filter leaves on screen", async () => {
        await renderQueue();
        // Unfiltered only Q2 (3/3) is decided; Q1 and Q3 still wait for a decision and are left out.
        expect(screen.getByTestId('matrix-row-pct-header')).toHaveTextContent('tests.monitor.grid.totals');
        expect(screen.getByTestId('matrix-row-pct')).toHaveTextContent('100%');

        fireEvent.change(screen.getByTestId('matrix-column-filter'), { target: { value: 'section::secB' } });
        expect(screen.getByTestId('matrix-row-pct-header')).toHaveTextContent('tests.matrix_columns.totals_filtered');
        expect(screen.getByTestId('matrix-row-pct')).toHaveTextContent('—');

        fireEvent.click(cellButtons()[0]);
        fireEvent.change(screen.getByLabelText('tests.queue.points_aria'), { target: { value: '1' } });
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        // Writing shows Q1 (draft 1/5) and Q3 (undecided): 1 of 5 points.
        expect(screen.getByTestId('matrix-row-pct')).toHaveTextContent('20%');

        fireEvent.change(screen.getByTestId('matrix-column-filter'), { target: { value: 'section::secA' } });
        expect(screen.getByTestId('matrix-row-pct')).toHaveTextContent('100%');
    });

    it('resumes on the same answer after the grouping that moved it is gone', async () => {
        const first = await renderQueue();
        fireEvent.change(screen.getByTestId('matrix-group-by'), { target: { value: 'section' } });
        const q1 = cellButtons().find((b) => columnHeaderOf(b) === 'Q1/5')!;
        fireEvent.click(q1);
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        await waitFor(() => expect(loadGradeQueueSession(key)?.selectedKey).toBe('st1:q1'), { timeout: 2000 });
        first.unmount();

        await renderQueue();
        await waitFor(() => expect(columnHeaderOf(selectedCell()!)).toBe('Q1/5'));
    });
});
