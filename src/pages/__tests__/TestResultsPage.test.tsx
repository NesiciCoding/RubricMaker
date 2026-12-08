import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Routes, Route } from 'react-router-dom';
import { MemoryRouter } from '../../test-utils/dataMemoryRouter';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, GradeScale, Test as RmTest, StudentTest, Student } from '../../types';
import type { StoreData } from '../../store/storage';
import { resetClassRolesCache } from '../../hooks/useClassRoles';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 0, max: 59, label: 'F', color: '#ef4444' },
        { min: 60, max: 79, label: 'C', color: '#f59e0b' },
        { min: 80, max: 100, label: 'A', color: '#22c55e' },
    ],
};

const mockTest: RmTest = {
    id: 't1',
    name: 'Vocabulary Quiz',
    questions: [
        {
            id: 'q-mc',
            prompt: 'Pick the correct option',
            type: 'multiple-choice',
            points: 4,
            options: [
                { id: 'a', text: 'Wrong', isCorrect: false },
                { id: 'b', text: 'Right', isCorrect: true },
            ],
        },
        {
            id: 'q-open',
            prompt: 'Explain your reasoning',
            type: 'open',
            points: 6,
        },
    ],
    requireSEB: false,
    shuffleQuestions: false,
    gradeScaleId: 'gs1',
    createdAt: '2026-01-01T00:00:00.000Z',
};

const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockStudentTest: StudentTest = {
    id: 'st1',
    testId: 't1',
    studentId: 's1',
    answers: [
        { questionId: 'q-mc', response: 'b' },
        { questionId: 'q-open', response: 'My reasoning', pointsEarned: 3 },
    ],
    status: 'submitted',
    startedAt: '2026-01-01T09:00:00.000Z',
    submittedAt: '2026-01-01T09:30:00.000Z',
    events: [
        { type: 'tab_switch', at: '2026-01-01T09:05:00.000Z' },
        { type: 'tab_switch', at: '2026-01-01T09:06:00.000Z' },
    ],
};

const mockSaveStudentTest = vi.fn();

const mockUseApp = {
    tests: [mockTest],
    studentTests: [mockStudentTest],
    students: [mockStudent],
    studentRubrics: [],
    gradeScales: [mockGradeScale],
    classes: [],
    settings: mockSettings,
    updateSettings: vi.fn(),
    saveStudentTest: mockSaveStudentTest,
};

vi.mock('../../context/AppContext', () => ({
    useRoster: () => mockUseApp,
    useStudents: () => mockUseApp,
    useClasses: () => mockUseApp,
    useGrading: () => mockUseApp,
    useAuthoring: () => mockUseApp,
    useAssessment: () => mockUseApp,
    useEssays: () => mockUseApp,
    useFlashcards: () => mockUseApp,
    useSettings: () => mockUseApp,
    usePlatform: () => mockUseApp,
}));

vi.mock('../../context/useStore', () => ({
    useStoreSelector: <T,>(selector: (state: StoreData) => T): T => selector(mockUseApp as unknown as StoreData),
    useStoreActions: () => mockUseApp,
}));

const resultsDb = vi.hoisted(() => ({ isConnected: false }));
// The class-role hook loads the database module lazily (it is read by the app-wide roster
// provider, which must not pull supabase-js into the entry chunk), so connectivity is stubbed at
// the loader and the real adapter still carries the fetchMyClassRoles spy.
vi.mock('../../services/database/supabaseConfig', () => ({
    loadSupabaseConfig: () => ({ supabaseUrl: 'https://example.test', supabaseAnonKey: 'anon' }),
}));
vi.mock('../../services/database/lazyDb', async () => {
    const real = await import('../../services/database');
    return {
        loadDb: async () => ({
            storageSync: {
                isConnected: () => resultsDb.isConnected,
                getCurrentUserId: () => (resultsDb.isConnected ? 'me' : null),
                subscribe: () => () => {},
                adapter: real.storageSync.adapter,
            },
        }),
        getDb: () => null,
    };
});
vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: resultsDb.isConnected, userId: resultsDb.isConnected ? 'me' : null }),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => {
            if (params) return `${key}:${JSON.stringify(params)}`;
            return key;
        },
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
}));

describe('TestResultsPage', () => {
    beforeEach(() => {
        mockSaveStudentTest.mockClear();
        resetClassRolesCache();
        resultsDb.isConnected = false;
        mockUseApp.studentTests = [mockStudentTest];
        mockUseApp.tests = [mockTest];
    });

    async function renderResults() {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );
    }

    it('shows the stored parallel version and ignores later versionCount changes', async () => {
        mockUseApp.tests = [{ ...mockTest, versionCount: 3 }];
        mockUseApp.studentTests = [{ ...mockStudentTest, testVersion: 'B' }];
        await renderResults();
        expect(screen.getByText('tests.versioning_badge:{"version":"B"}')).toBeInTheDocument();
    });

    it('shows "no score" instead of 0 % for a test made only of unscored items', async () => {
        mockUseApp.tests = [{ ...mockTest, questions: [{ ...mockTest.questions[1], points: 0 }] }];
        mockUseApp.studentTests = [{ ...mockStudentTest, answers: [{ questionId: 'q-open', response: 'Fine' }] }];
        await renderResults();
        expect(screen.getByTestId('no-score')).toHaveTextContent('tests.results.no_score');
        expect(screen.getByText('tests.results.percentage')).not.toBeVisible();
    });

    it('shows no version badge for an attempt that never recorded one, even when the test has versions', async () => {
        mockUseApp.tests = [{ ...mockTest, versionCount: 2 }];
        await renderResults();
        expect(screen.queryByText(/tests\.versioning_badge/)).not.toBeInTheDocument();
    });

    it('shows who last changed the result and stamps me when I save while connected', async () => {
        resultsDb.isConnected = true;
        mockUseApp.studentTests = [{ ...mockStudentTest, lastEditedBy: 'me', updatedAt: '2026-01-02T10:00:00.000Z' }];
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByTestId('last-edited-note')).toHaveTextContent('gradeStudent.last_edited_you');

        fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], { target: { value: '5' } });
        fireEvent.click(screen.getAllByText('tests.results.save_score')[1]);
        expect((mockSaveStudentTest.mock.calls[0][0] as StudentTest).lastEditedBy).toBe('me');
    });

    it('keeps manual scores read-only in a class shared with me as "Can view"', async () => {
        resultsDb.isConnected = true;
        const { storageSync } = await import('../../services/database');
        const spy = vi.spyOn(storageSync.adapter, 'fetchMyClassRoles').mockResolvedValue({ c1: 'viewer' });
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );
        expect(await screen.findByText('gradeStudent.view_only_class')).toBeInTheDocument();
        for (const button of screen.getAllByText('tests.results.save_score')) expect(button).toBeDisabled();
        spy.mockRestore();
    });

    it('shows no note and does not stamp while offline', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.queryByTestId('last-edited-note')).not.toBeInTheDocument();
        fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], { target: { value: '5' } });
        fireEvent.click(screen.getAllByText('tests.results.save_score')[1]);
        expect(mockSaveStudentTest.mock.calls[0][0]).not.toHaveProperty('lastEditedBy');
    });

    it('renders question results, totals, and grade mapping', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('Vocabulary Quiz')).toBeInTheDocument();
        expect(screen.getByText('Pick the correct option')).toBeInTheDocument();
        expect(screen.getByText('Explain your reasoning')).toBeInTheDocument();
        // 4 (auto MC) + 3 (manual open) = 7 / 10 = 70% -> grade C
        expect(screen.getByText('7.00 / 10')).toBeInTheDocument();
        expect(screen.getByText('70.0%')).toBeInTheDocument();
        expect(screen.getByText('C')).toBeInTheDocument();
        // session integrity badge for tab switches
        expect(screen.getByText(/tests.results.event_type_tab_switch: 2/)).toBeInTheDocument();
    });

    it('updates pointsEarned via the save helper when a manual score is entered', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );

        const pointsInputs = screen.getAllByLabelText('tests.results.manual_points_label');
        const openPointsInput = pointsInputs[1] as HTMLInputElement;
        fireEvent.change(openPointsInput, { target: { value: '5' } });

        const saveButtons = screen.getAllByText('tests.results.save_score');
        fireEvent.click(saveButtons[1]);

        expect(mockSaveStudentTest).toHaveBeenCalledTimes(1);
        const saved = mockSaveStudentTest.mock.calls[0][0] as StudentTest;
        const openAnswer = saved.answers.find((a) => a.questionId === 'q-open');
        expect(openAnswer?.pointsEarned).toBe(5);
        expect(saved.rawTotalPoints).toBe(9); // 4 (MC) + 5 (open)
    });

    it('explains how an out-of-range manual score is saved (#697)', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );

        const openPointsInput = screen.getAllByLabelText('tests.results.manual_points_label')[1] as HTMLInputElement;

        // The open question is worth 6 points, so 99 is clamped on save — say so before saving.
        fireEvent.change(openPointsInput, { target: { value: '99' } });
        expect(screen.getByText(/^tests\.results\.manual_points_clamped:/)).toHaveTextContent('"saved":6');
        // A negative mark clamps to 0 the same way.
        fireEvent.change(openPointsInput, { target: { value: '-3' } });
        expect(screen.getByText(/^tests\.results\.manual_points_clamped:/)).toHaveTextContent('"saved":0');
        // A value already in range saves exactly what was typed, so it stays quiet.
        fireEvent.change(openPointsInput, { target: { value: '4' } });
        expect(screen.queryByText(/manual_points_clamped/)).not.toBeInTheDocument();
    });

    it('shows a late-submission badge when submittedAt is after the test due date', async () => {
        mockUseApp.tests = [{ ...mockTest, dueDate: '2026-01-01T09:15:00.000Z' }];
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('tests.results.late_submission')).toBeInTheDocument();
        mockUseApp.tests = [mockTest];
    });

    it('does not show a late-submission badge when submitted before the due date', async () => {
        mockUseApp.tests = [{ ...mockTest, dueDate: '2026-01-02T00:00:00.000Z' }];
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.queryByText('tests.results.late_submission')).not.toBeInTheDocument();
        mockUseApp.tests = [mockTest];
    });

    it('strips HTML tags from a rich-text question prompt', async () => {
        const richQuestion = {
            id: 'q-html',
            prompt: '<p>What is <strong>5</strong> plus 3?</p>',
            type: 'open' as const,
            points: 2,
        };
        mockUseApp.tests = [{ ...mockTest, questions: [...mockTest.questions, richQuestion] }];
        mockUseApp.studentTests = [
            {
                ...mockStudentTest,
                answers: [...mockStudentTest.answers, { questionId: 'q-html', response: 'Eight', pointsEarned: 2 }],
            },
        ];
        const { default: TestResultsPage } = await import('../TestResultsPage');
        const { container } = render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('What is 5 plus 3?')).toBeInTheDocument();
        expect(container.textContent).not.toMatch(/<p>|<strong>/);

        mockUseApp.tests = [mockTest];
        mockUseApp.studentTests = [mockStudentTest];
    });

    it('shows a not-found message for an unknown submission', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/missing']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('tests.results.not_found')).toBeInTheDocument();
    });
});

describe('TestResultsPage unsaved-edits guard', () => {
    beforeEach(() => {
        mockSaveStudentTest.mockClear();
        resetClassRolesCache();
        resultsDb.isConnected = false;
        mockUseApp.studentTests = [mockStudentTest];
        mockUseApp.tests = [mockTest];
    });

    async function renderResults() {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <MemoryRouter initialEntries={['/tests/t1/results/st1']}>
                <Routes>
                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                    <Route path="/tests/:id/scores" element={<div>score sheet page</div>} />
                </Routes>
            </MemoryRouter>
        );
    }

    it('asks before leaving with an unsaved points edit, and stays when told to', async () => {
        await renderResults();
        fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], { target: { value: '5' } });
        fireEvent.click(screen.getByText('tests.scoreSheet.title'));

        expect(await screen.findByText('common.unsaved_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.unsaved_stay'));
        expect(screen.queryByText('score sheet page')).not.toBeInTheDocument();
    });

    it('leaves once the teacher confirms', async () => {
        await renderResults();
        fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], { target: { value: '5' } });
        fireEvent.click(screen.getByText('tests.scoreSheet.title'));
        fireEvent.click(await screen.findByText('common.unsaved_leave'));

        expect(await screen.findByText('score sheet page')).toBeInTheDocument();
    });

    it('does not ask after the edit was saved', async () => {
        await renderResults();
        fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], { target: { value: '5' } });
        fireEvent.click(screen.getAllByText('tests.results.save_score')[1]);
        fireEvent.click(screen.getByText('tests.scoreSheet.title'));

        expect(await screen.findByText('score sheet page')).toBeInTheDocument();
        expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument();
    });

    it('does not ask when nothing was edited', async () => {
        await renderResults();
        fireEvent.click(screen.getByText('tests.scoreSheet.title'));

        expect(await screen.findByText('score sheet page')).toBeInTheDocument();
    });

    it('does not ask when an edit is put back to the saved value', async () => {
        await renderResults();
        const input = screen.getAllByLabelText('tests.results.manual_points_label')[1];
        const original = (input as HTMLInputElement).value;
        fireEvent.change(input, { target: { value: '5' } });
        fireEvent.change(input, { target: { value: original } });
        fireEvent.click(screen.getByText('tests.scoreSheet.title'));

        expect(await screen.findByText('score sheet page')).toBeInTheDocument();
    });
});
