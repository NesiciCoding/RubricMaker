import React from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type AppSettings, type Student, type StudentTest, type Test } from '../../types';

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
        { questionId: 'q2', response: 'It was wet.' },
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
    default: ({ title }: { title: string }) => <div>{title}</div>,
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
        .slice(1)
        .map((th) => th.textContent?.replace(/\s+/g, '') ?? '');
}

describe('test grading queue matrix grouping and filtering', () => {
    afterEach(() => cleanup());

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
});
