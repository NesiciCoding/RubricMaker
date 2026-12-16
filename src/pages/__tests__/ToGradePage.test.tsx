import { screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import type { StoreData } from '../../store/storage';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
        i18n: { language: 'en' },
    }),
}));

const mockModerationQueue = vi.fn();
vi.mock('../../utils/coGradingModerationQueue', async () => {
    const actual = await vi.importActual<object>('../../utils/coGradingModerationQueue');
    return { ...actual, getModerationQueue: (...args: unknown[]) => mockModerationQueue(...args) };
});

let store: Partial<StoreData>;
vi.mock('../../context/useStore', () => ({
    useStoreSelector: <T,>(selector: (state: StoreData) => T): T => selector(store as StoreData),
}));

vi.mock('../../components/Layout/Topbar', () => ({
    default: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

import ToGradePage from '../ToGradePage';

function makeStore(): Partial<StoreData> {
    return {
        students: [
            { id: 's1', name: 'Alice', classId: 'c1' },
            { id: 's2', name: 'Bob', classId: 'c2' },
        ],
        classes: [
            { id: 'c1', name: '3A' },
            { id: 'c2', name: '3B' },
        ],
        rubrics: [{ id: 'r1', name: 'Essay rubric' }] as StoreData['rubrics'],
        studentRubrics: [],
        peerReviews: [],
        tests: [{ id: 't1', name: 'Unit quiz', mode: 'assessment', questions: [] }] as unknown as StoreData['tests'],
        studentTests: [
            { id: 'a1', testId: 't1', studentId: 's2', status: 'submitted', submittedAt: '2026-12-02T00:00:00Z' },
        ] as StoreData['studentTests'],
        essayAssignments: [{ teacherKey: 'k1', title: 'Argument essay' }] as StoreData['essayAssignments'],
        essaySubmissions: [
            {
                teacherKey: 'k1',
                assignmentStudentId: 's1',
                assignmentRubricId: 'r1',
                submittedAt: '2026-12-05T00:00:00Z',
            },
        ] as StoreData['essaySubmissions'],
        settings: {} as StoreData['settings'],
    };
}

describe('ToGradePage', () => {
    beforeEach(() => {
        store = makeStore();
        mockModerationQueue.mockReset().mockReturnValue([]);
    });

    it('lists essays and tests waiting for a grade, each linking into its grading screen', () => {
        renderWithRouter(<ToGradePage />, { initialRoute: '/to-grade' });
        expect(screen.getByRole('heading', { name: /Argument essay/ })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /Unit quiz/ })).toBeInTheDocument();
        expect(screen.getByText('toGrade.total:{"count":2}')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /Alice/ })).toHaveAttribute(
            'href',
            '/rubrics/r1/grade/s1?from=%2Fto-grade'
        );
        expect(screen.getByRole('link', { name: /Bob/ })).toHaveAttribute(
            'href',
            '/tests/t1/results/a1?from=%2Fto-grade'
        );
    });

    it('narrows the list to one class', () => {
        renderWithRouter(<ToGradePage />, { initialRoute: '/to-grade' });
        fireEvent.change(screen.getByLabelText('toGrade.class_filter'), { target: { value: 'c1' } });
        expect(screen.getByRole('link', { name: /Alice/ })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /Bob/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: /Unit quiz/ })).not.toBeInTheDocument();
    });

    it('shows disputed second-marker grades per rubric, linking to moderation', () => {
        mockModerationQueue.mockReturnValue([
            { rubricId: 'r1', studentId: 's1' },
            { rubricId: 'r1', studentId: 's2' },
        ]);
        renderWithRouter(<ToGradePage />, { initialRoute: '/to-grade' });
        const link = screen.getByRole('link', { name: /toGrade\.disputed_count/ });
        expect(link).toHaveAttribute('href', '/second-marking');
        expect(link).toHaveTextContent('toGrade.disputed_count:{"count":2}');
    });

    it('shows the all-caught-up state when nothing waits', () => {
        store = { ...makeStore(), studentTests: [], essaySubmissions: [] };
        renderWithRouter(<ToGradePage />, { initialRoute: '/to-grade' });
        expect(screen.getByText('toGrade.empty_title')).toBeInTheDocument();
    });
});
