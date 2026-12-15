import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type TestQuestion, type LinkedCefrDescriptor } from '../../types';
import type { AppSettings, GradeScale, Test as RmTest, StudentTest, Student } from '../../types';
import type { StoreData } from '../../store/storage';
import { resetClassRolesCache } from '../../hooks/useClassRoles';
import React from 'react';
import { encodeAudioResponse } from '../../utils/audioResponseCode';
import { ToastContext } from '../../context/ToastContext';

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
const mockAddFlashcardDeck = vi.fn();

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
    addFlashcardDeck: mockAddFlashcardDeck,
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
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
        );
    }

    it('returns to the page named by ?from= instead of the test list', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        const router = createMemoryRouter(
            [
                { path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> },
                { path: '/to-grade', element: <p>to-grade-page</p> },
            ],
            { initialEntries: ['/tests/t1/results/st1?from=%2Fto-grade'] }
        );
        render(<RouterProvider router={router} />);
        expect(screen.queryByText('tests.back_to_list')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('common.back'));
        expect(await screen.findByText('to-grade-page')).toBeInTheDocument();
    });

    it('opens the review deck it just made from the toast', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        const showToast = vi.fn();
        mockUseApp.studentTests = [
            {
                ...mockStudentTest,
                answers: [
                    { questionId: 'q-mc', response: 'a' },
                    { questionId: 'q-open', response: 'My reasoning', pointsEarned: 3 },
                ],
            },
        ];
        const router = createMemoryRouter(
            [
                { path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> },
                { path: '/flashcards/:deckId', element: <p>deck-page</p> },
            ],
            { initialEntries: ['/tests/t1/results/st1'] }
        );
        render(
            <ToastContext.Provider value={{ showToast, dismissToast: vi.fn() }}>
                <RouterProvider router={router} />
            </ToastContext.Provider>
        );
        fireEvent.click(screen.getByText('tests.review_deck_button'));
        const deck = mockAddFlashcardDeck.mock.calls.at(-1)?.[0] as { id: string };
        const [, , options] = showToast.mock.calls.at(-1) as [string, string, { action: { onClick: () => void } }];
        await act(async () => options.action.onClick());
        expect(router.state.location.pathname).toBe(`/flashcards/${deck.id}`);
        expect(await screen.findByText('deck-page')).toBeInTheDocument();
    });

    it('ignores a ?from= that is not a path in the app', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1?from=%2F%2Fevil.example'] }
                )}
            />
        );
        expect(screen.getByText('tests.back_to_list')).toBeInTheDocument();
    });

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
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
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
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
        );
        expect(await screen.findByText('gradeStudent.view_only_class')).toBeInTheDocument();
        for (const button of screen.getAllByText('tests.results.save_score')) expect(button).toBeDisabled();
        spy.mockRestore();
    });

    it('shows no note and does not stamp while offline', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
        );
        expect(screen.queryByTestId('last-edited-note')).not.toBeInTheDocument();
        fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], { target: { value: '5' } });
        fireEvent.click(screen.getAllByText('tests.results.save_score')[1]);
        expect(mockSaveStudentTest.mock.calls[0][0]).not.toHaveProperty('lastEditedBy');
    });

    it('renders question results, totals, and grade mapping', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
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
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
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
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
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
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
        );

        expect(screen.getByText('tests.results.late_submission')).toBeInTheDocument();
        mockUseApp.tests = [mockTest];
    });

    it('does not show a late-submission badge when submitted before the due date', async () => {
        mockUseApp.tests = [{ ...mockTest, dueDate: '2026-01-02T00:00:00.000Z' }];
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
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
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/st1'] }
                )}
            />
        );

        expect(screen.getByText('What is 5 plus 3?')).toBeInTheDocument();
        expect(container.textContent).not.toMatch(/<p>|<strong>/);

        mockUseApp.tests = [mockTest];
        mockUseApp.studentTests = [mockStudentTest];
    });

    it('shows a not-found message for an unknown submission', async () => {
        const { default: TestResultsPage } = await import('../TestResultsPage');
        render(
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: ['/tests/t1/results/missing'] }
                )}
            />
        );

        expect(screen.getByText('tests.results.not_found')).toBeInTheDocument();
    });
    describe('unsaved-changes guard (#1477)', () => {
        async function renderWithElsewhere() {
            const { default: TestResultsPage } = await import('../TestResultsPage');
            const router = createMemoryRouter(
                [
                    { path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> },
                    { path: '/tests', element: <div>tests page</div> },
                ],
                { initialEntries: ['/tests/t1/results/st1'] }
            );
            render(<RouterProvider router={router} />);
            return router;
        }

        it('asks before in-app navigation discards an unsaved mark', async () => {
            const router = await renderWithElsewhere();
            fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], {
                target: { value: '5' },
            });
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('common.unsaved_title')).toBeInTheDocument();
            expect(router.state.location.pathname).toBe('/tests/t1/results/st1');
            fireEvent.click(screen.getByText('common.unsaved_stay'));
            await waitFor(() => expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument());
        });

        it('navigates without a prompt when nothing changed', async () => {
            const router = await renderWithElsewhere();
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('tests page')).toBeInTheDocument();
            expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument();
        });

        it('navigates without a prompt after saving', async () => {
            mockSaveStudentTest.mockImplementation((saved: StudentTest) => {
                mockUseApp.studentTests = [saved];
            });
            const router = await renderWithElsewhere();
            fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], {
                target: { value: '5' },
            });
            fireEvent.click(screen.getAllByText('tests.results.save_score')[1]);
            // The mocked store does not push the saved answer back, so re-read it the way the context would.
            fireEvent.change(screen.getAllByLabelText('tests.results.manual_points_label')[1], {
                target: { value: '5.0' },
            });
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('tests page')).toBeInTheDocument();
            mockSaveStudentTest.mockReset();
        });
    });
});

describe('TestResultsPage', () => {
    function q(
        partial: Partial<TestQuestion> & { id: string; prompt: string; type: TestQuestion['type']; points: number }
    ): TestQuestion {
        return partial as TestQuestion;
    }

    const edgeQuestions: TestQuestion[] = [
        q({
            id: 'e-mr-empty',
            prompt: 'Pick none',
            type: 'multiple-response',
            points: 2,
            options: [{ id: 'a', text: 'A', isCorrect: true }],
        }),
        q({
            id: 'e-mr-bad',
            prompt: 'Bad MR',
            type: 'multiple-response',
            points: 2,
            options: [{ id: 'a', text: 'A', isCorrect: true }],
        }),
        q({ id: 'e-tf', prompt: 'True or false', type: 'true-false', points: 2 }),
        q({ id: 'e-cloze-bad', prompt: 'The {{quick}} fox', type: 'cloze', points: 2 }),
        q({ id: 'e-cloze-plain', prompt: 'Plain text, no gaps', type: 'cloze', points: 2 }),
        q({ id: 'e-cloze-wrong', prompt: 'The {{quick}} fox', type: 'cloze', points: 2 }),
        q({ id: 'e-drop-wrong', prompt: 'Pick {{one|two}}', type: 'cloze-dropdown', points: 2 }),
        q({ id: 'e-match-none', prompt: 'No pairs', type: 'matching', points: 2, matchingPairs: [] }),
        q({
            id: 'e-match-bad',
            prompt: 'Bad match',
            type: 'matching',
            points: 2,
            matchingPairs: [{ id: 'm1', left: 'A', right: '1' }],
        }),
        q({
            id: 'e-match-unknown',
            prompt: 'Unknown pick',
            type: 'matching',
            points: 2,
            matchingPairs: [{ id: 'm1', left: 'A', right: '1' }],
        }),
        q({ id: 'e-order-none', prompt: 'No order', type: 'ordering', points: 2, orderItems: [] }),
        q({
            id: 'e-order-bad',
            prompt: 'Bad order',
            type: 'ordering',
            points: 2,
            orderItems: [{ id: 'o1', text: 'First' }],
        }),
        q({
            id: 'e-order-wrong',
            prompt: 'Wrong order',
            type: 'ordering',
            points: 2,
            orderItems: [
                { id: 'o1', text: 'First' },
                { id: 'o2', text: 'Second' },
            ],
        }),
        q({
            id: 'e-cat-none',
            prompt: 'No cats',
            type: 'categorize',
            points: 2,
            categories: [{ id: 'c1', label: 'G' }],
            categorizeItems: [],
        }),
        q({
            id: 'e-cat-bad',
            prompt: 'Bad cat',
            type: 'categorize',
            points: 2,
            categories: [{ id: 'c1', label: 'G' }],
            categorizeItems: [{ id: 'i1', text: 'X', categoryId: 'c1' }],
        }),
        q({
            id: 'e-cat-unknown',
            prompt: 'Unknown cat',
            type: 'categorize',
            points: 2,
            categories: [{ id: 'c1', label: 'G' }],
            categorizeItems: [{ id: 'i1', text: 'X', categoryId: 'c1' }],
        }),
        q({ id: 'e-hot-plain', prompt: 'No fragments', type: 'hot-text', points: 2, hotTextPassage: 'nothing here' }),
        q({
            id: 'e-hot-bad',
            prompt: 'Bad hot',
            type: 'hot-text',
            points: 2,
            hotTextPassage: 'The [[quick]] fox',
            hotTextCorrectIndices: [0],
        }),
        q({
            id: 'e-hot-nocorrect',
            prompt: 'No correct',
            type: 'hot-text',
            points: 2,
            hotTextPassage: 'The [[quick]] fox',
        }),
        q({ id: 'e-audio-bad', prompt: 'Bad audio', type: 'audio-response', points: 2 }),
        q({ id: 'e-open', prompt: 'Open question', type: 'open', points: 2 }),
        q({ id: 'e-open-answered', prompt: 'Answered open', type: 'open', points: 2 }),
        q({
            id: 'e-mc-wrong',
            prompt: 'Wrong pick',
            type: 'multiple-choice',
            points: 4,
            options: [
                { id: 'a', text: 'Wrong', isCorrect: false },
                { id: 'b', text: 'Right', isCorrect: true },
            ],
        }),
        q({
            id: 'e-mc-unknown',
            prompt: 'Unknown option',
            type: 'multiple-choice',
            points: 2,
            options: [{ id: 'a', text: 'Only option', isCorrect: true }],
        }),
        q({
            id: 'e-mr-unknown',
            prompt: 'Unknown MR ids',
            type: 'multiple-response',
            points: 2,
            options: [{ id: 'a', text: 'A', isCorrect: true }],
        }),
        q({
            id: 'e-match-wrong',
            prompt: 'Wrong match',
            type: 'matching',
            points: 2,
            matchingPairs: [
                { id: 'm1', left: 'L1', right: 'R1' },
                { id: 'm2', left: 'L2', right: 'R2' },
            ],
        }),
        q({ id: 'e-match-nopairs', prompt: 'No pair field', type: 'matching', points: 2 }),
        q({ id: 'e-order-noitems', prompt: 'No item field', type: 'ordering', points: 2 }),
        q({
            id: 'e-cat-noitems',
            prompt: 'No cat items',
            type: 'categorize',
            points: 2,
            categories: [{ id: 'c1', label: 'G' }],
        }),
        q({
            id: 'e-cat-nocats',
            prompt: 'No cat cats',
            type: 'categorize',
            points: 2,
            categorizeItems: [{ id: 'i1', text: 'X', categoryId: 'c1' }],
        }),
        q({
            id: 'e-cat-wrong',
            prompt: 'Wrong cat',
            type: 'categorize',
            points: 2,
            categories: [
                { id: 'c1', label: 'G' },
                { id: 'c2', label: 'H' },
            ],
            categorizeItems: [{ id: 'i1', text: 'X', categoryId: 'c1' }],
        }),
        q({ id: 'e-hot-nopassage', prompt: 'No passage', type: 'hot-text', points: 2 }),
    ];

    const edgeAnswers = [
        { questionId: 'e-match-none', response: '{}' },
        { questionId: 'e-order-none', response: '[]' },
        { questionId: 'e-cat-none', response: '{}' },
        { questionId: 'e-hot-plain', response: '[]' },
        { questionId: 'e-hot-nocorrect', response: '[]' },
        { questionId: 'e-open-answered', response: 'my raw answer' },
        { questionId: 'e-mc-unknown', response: 'zzz' },
        { questionId: 'e-mr-unknown', response: JSON.stringify(['zzz']) },
        { questionId: 'e-match-wrong', response: JSON.stringify({ m1: 'm2', m2: 'm2' }) },
        { questionId: 'e-match-nopairs', response: '{}' },
        { questionId: 'e-order-noitems', response: '[]' },
        { questionId: 'e-cat-noitems', response: '{}' },
        { questionId: 'e-cat-nocats', response: JSON.stringify({ i1: 'c1' }) },
        { questionId: 'e-cat-wrong', response: JSON.stringify({ i1: 'c2' }) },
        { questionId: 'e-hot-nopassage', response: '[]' },
        { questionId: 'e-mr-empty', response: '[]' },
        { questionId: 'e-mr-bad', response: 'not-json' },
        { questionId: 'e-tf', response: 'true' },
        { questionId: 'e-cloze-bad', response: 'not-json' },
        { questionId: 'e-cloze-plain', response: '{}' },
        { questionId: 'e-cloze-wrong', response: JSON.stringify({ 0: 'slow' }) },
        { questionId: 'e-drop-wrong', response: JSON.stringify({ 0: 'two' }) },
        { questionId: 'e-match-bad', response: 'not-json' },
        { questionId: 'e-match-unknown', response: JSON.stringify({ m1: 'zzz' }) },
        { questionId: 'e-order-bad', response: 'not-json' },
        { questionId: 'e-order-wrong', response: JSON.stringify(['o2', 'o1']) },
        { questionId: 'e-cat-bad', response: 'not-json' },
        { questionId: 'e-cat-unknown', response: JSON.stringify({ i1: 'zzz' }) },
        { questionId: 'e-hot-bad', response: 'not-json' },
        { questionId: 'e-audio-bad', response: 'garbage-code' },
        { questionId: 'e-mc-wrong', response: 'a' },
    ];

    const mockTest: RmTest = {
        id: 't1',
        name: 'Edge Quiz',
        questions: edgeQuestions,
        requireSEB: false,
        shuffleQuestions: false,
        gradeScaleId: 'gs1',
        createdAt: '2026-01-01T00:00:00.000Z',
    };

    function makeStudentTest(overrides: Partial<StudentTest> = {}): StudentTest {
        return {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: edgeAnswers,
            status: 'submitted',
            startedAt: '2026-01-01T09:00:00.000Z',
            submittedAt: '2026-01-01T09:30:00.000Z',
            ...overrides,
        };
    }

    function renderPage(route = '/tests/t1/results/st1') {
        return render(
            <RouterProvider
                router={createMemoryRouter(
                    [
                        { path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> },
                        { path: '/tests', element: <div>TESTS-ROUTE</div> },
                    ],
                    { initialEntries: [route] }
                )}
            />
        );
    }

    let TestResultsPage: React.ComponentType;

    beforeEach(async () => {
        vi.clearAllMocks();
        mockUseApp.tests = [mockTest];
        mockUseApp.studentTests = [makeStudentTest()];
        mockUseApp.students = [mockStudent];
        mockUseApp.gradeScales = [mockGradeScale];
        const mod = await import('../TestResultsPage');
        TestResultsPage = mod.default;
    });

    it('renders every response-formatting edge arm', () => {
        renderPage();
        // Multiple-response: empty selection and invalid JSON both → no_response.
        expect(screen.getAllByText('tests.results.no_response').length).toBeGreaterThanOrEqual(4);
        // True-false renders the localized label.
        expect(screen.getByText('tests.true_false_true')).toBeInTheDocument();
        // Cloze: bad JSON renders blanks; plain prompt → no_response.
        expect(screen.getAllByText('___').length).toBeGreaterThan(0);
        // Wrong cloze answer renders in red (and the dropdown wrong answer too).
        expect(screen.getAllByText('slow').length).toBeGreaterThan(0);
        expect(screen.getAllByText('two').length).toBeGreaterThan(0);
        // Matching: unknown chosen id renders a blank.
        expect(screen.getAllByText('A').length).toBeGreaterThan(0);
        // Ordering: wrong order renders red and unknown/empty fallbacks appear.
        expect(screen.getByText('1. Second')).toBeInTheDocument();
        // Categorize: unknown category renders a blank label.
        expect(screen.getAllByText('X').length).toBeGreaterThan(0);
        // Hot-text: bad JSON renders all fragments unselected.
        expect(screen.getAllByText('quick').length).toBeGreaterThan(0);
        // Audio: invalid code falls through to no_response (counted above).
        // Wrong MC answer shows the red X and full points lost.
        expect(screen.getAllByText(/tests.results.auto_scored/).length).toBeGreaterThan(0);
    });

    it('shows no grade when the scale is none or missing', () => {
        mockUseApp.tests = [{ ...mockTest, gradeScaleId: 'none' }];
        renderPage();
        expect(screen.queryByText('tests.results.grade')).not.toBeInTheDocument();

        mockUseApp.tests = [{ ...mockTest, gradeScaleId: 'missing-scale' }];
        mockUseApp.gradeScales = [];
        renderPage();
        expect(screen.queryByText('tests.results.grade')).not.toBeInTheDocument();
    });

    it('renders the student id when the student is unknown and the back buttons navigate', () => {
        mockUseApp.students = [];
        renderPage();
        expect(screen.getByText(/s1/)).toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.back_to_list'));
        expect(screen.getByText('TESTS-ROUTE')).toBeInTheDocument();
    });

    it('navigates back from the not-found state', () => {
        renderPage('/tests/missing/results/nope');
        expect(screen.getByText('tests.results.not_found')).toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.back_to_list'));
        expect(screen.getByText('TESTS-ROUTE')).toBeInTheDocument();
    });

    it('shows a negative adjustment without a plus sign', () => {
        mockUseApp.studentTests = [makeStudentTest({ adjustmentPoints: -2, events: undefined })];
        renderPage();
        expect(screen.getByText(/tests.results.raw_points/)).toBeInTheDocument();
        expect(screen.queryByText(/\+-2/)).toBeNull();
    });

    it('appends a new answer and keeps the status when saving an un-answered open question', () => {
        renderPage();
        const openCard = screen.getByText('Open question').closest('.card') as HTMLElement;
        const pointsInput = openCard.querySelector('input[type="number"]') as HTMLInputElement;
        fireEvent.change(pointsInput, { target: { value: '1' } });
        fireEvent.click(within(openCard).getByText('tests.results.save_score'));
        expect(mockSaveStudentTest).toHaveBeenCalledTimes(1);
        const saved = mockSaveStudentTest.mock.calls[0][0] as StudentTest;
        const openAnswer = saved.answers.find((a) => a.questionId === 'e-open');
        expect(openAnswer).toEqual(expect.objectContaining({ questionId: 'e-open', pointsEarned: 1, feedback: '' }));
        // Status is 'submitted' → flips to 'graded' in the submitted arm.
        expect(saved.status).toBe('graded');
    });

    it('keeps a non-submitted status and clamps an empty manual score to zero', () => {
        mockUseApp.studentTests = [
            makeStudentTest({
                status: 'graded',
                answers: [{ questionId: 'e-mc-wrong', response: 'a' }],
            }),
        ];
        renderPage();
        const wrongCard = screen.getByText('Wrong pick').closest('.card') as HTMLElement;
        fireEvent.click(within(wrongCard).getByText('tests.results.save_score'));
        const saved = mockSaveStudentTest.mock.calls[0][0] as StudentTest;
        expect(saved.status).toBe('graded');
        expect(saved.answers[0].pointsEarned).toBe(0);
    });

    it('renders staged path steps with a fallback title and no level suffix', () => {
        const stagedTest: RmTest = {
            ...mockTest,
            mode: 'placement',
            placementEngine: 'mst',
            sections: [
                {
                    id: 'sec1',
                    title: 'Reading',
                    routing: { thresholdPct: 70, passSectionId: 'sec2', failSectionId: 'sec2' },
                },
            ],
            questions: edgeQuestions.map((qq) => ({ ...qq, sectionId: 'sec1' })),
        };
        mockUseApp.tests = [stagedTest];
        mockUseApp.studentTests = [makeStudentTest({ sectionPath: ['sec1', 'unknown-sec'], events: undefined })];
        renderPage();
        // Known section renders its title; unknown section falls back to its id.
        expect(screen.getByText(/Reading/)).toBeInTheDocument();
        expect(screen.getByText(/unknown-sec/)).toBeInTheDocument();
    });

    it('renders staircase steps with a missing question, down-override, and prompt fallbacks', () => {
        const staircaseTest: RmTest = { ...mockTest, mode: 'placement', placementEngine: 'staircase' };
        mockUseApp.tests = [staircaseTest];
        mockUseApp.studentTests = [
            makeStudentTest({
                levelPath: [
                    { sectionId: 'sec1', level: 'A2', questionId: 'e-mc-wrong', correct: false, overridden: 'down' },
                    { sectionId: 'sec2', level: 'B1', questionId: 'missing-q', correct: true },
                ],
                events: undefined,
            }),
        ];
        renderPage();
        expect(screen.getByText('▼ tests.results.placement_overridden_label')).toBeInTheDocument();
        // The missing question renders no prompt suffix.
        expect(screen.getAllByText(/placement_path_step/).length).toBe(2);
    });

    it('saves a manual score on a staged submission, filtering off-path answers', () => {
        const stagedTest: RmTest = {
            ...mockTest,
            mode: 'placement',
            placementEngine: 'mst',
            sections: [
                {
                    id: 'sec1',
                    title: 'Reading',
                    routing: { thresholdPct: 70, passSectionId: 'sec2', failSectionId: 'sec2' },
                },
            ],
            questions: edgeQuestions.map((qq) => ({ ...qq, sectionId: 'sec1' })),
        };
        mockUseApp.tests = [stagedTest];
        // Include an off-path answer so the path filter's non-match arm runs.
        mockUseApp.studentTests = [
            makeStudentTest({
                sectionPath: ['sec1'],
                answers: [...edgeAnswers, { questionId: 'off-path', response: 'x' }],
            }),
        ];
        renderPage();
        const firstCard = screen.getAllByText(/tests.results.manual_points_label/)[0].closest('.card') as HTMLElement;
        fireEvent.click(within(firstCard).getByText('tests.results.save_score'));
        expect(mockSaveStudentTest).toHaveBeenCalledTimes(1);
    });

    it('falls back to the description for a standard without a notation', () => {
        const noNotationTest: RmTest = {
            ...mockTest,
            questions: [
                q({
                    id: 'e-std',
                    prompt: 'Standard question',
                    type: 'open',
                    points: 2,
                    linkedStandards: [
                        {
                            guid: 'g-no-not',
                            description: 'Standard description only',
                            standardSetTitle: 'S',
                            jurisdictionTitle: 'J',
                        },
                    ],
                }),
            ],
        };
        mockUseApp.tests = [noNotationTest];
        mockUseApp.studentTests = [makeStudentTest({ answers: [{ questionId: 'e-std', response: 'answer' }] })];
        renderPage();
        expect(screen.getByText('Standard description only')).toBeInTheDocument();
    });
});

describe('TestResultsPage', () => {
    const std = {
        guid: 'std-1',
        statementNotation: 'L.1',
        description: 'Use language',
        standardSetTitle: 'S',
        jurisdictionTitle: 'J',
    };

    const cefrDesc: LinkedCefrDescriptor = {
        descriptorId: 'd1',
        level: 'B1',
        skill: 'reading',
        descriptionEn: 'Can read short texts',
        descriptionNl: '',
    };

    const mcQ: TestQuestion = {
        id: 'q-mc',
        prompt: 'Pick the correct option',
        type: 'multiple-choice',
        points: 4,
        linkedStandards: [std],
        linkedCefrDescriptors: [cefrDesc],
        options: [
            { id: 'a', text: 'Wrong', isCorrect: false },
            { id: 'b', text: 'Right', isCorrect: true },
        ],
    };

    const mrQ: TestQuestion = {
        id: 'q-mr',
        prompt: 'Pick both',
        type: 'multiple-response',
        points: 4,
        options: [
            { id: 'a', text: 'Alpha', isCorrect: true },
            { id: 'b', text: 'Beta', isCorrect: true },
            { id: 'c', text: 'Gamma', isCorrect: false },
        ],
    };

    const clozeQ: TestQuestion = {
        id: 'q-cloze',
        prompt: 'The {{quick}} brown fox',
        type: 'cloze',
        points: 2,
    };

    const dropdownQ: TestQuestion = {
        id: 'q-drop',
        prompt: 'Pick {{one|two}}',
        type: 'cloze-dropdown',
        points: 2,
    };

    const matchingQ: TestQuestion = {
        id: 'q-match',
        prompt: 'Match them',
        type: 'matching',
        points: 4,
        matchingPairs: [
            { id: 'm1', left: 'A', right: '1' },
            { id: 'm2', left: 'B', right: '2' },
        ],
    };

    const orderingQ: TestQuestion = {
        id: 'q-order',
        prompt: 'Order the steps',
        type: 'ordering',
        points: 2,
        orderItems: [
            { id: 'o1', text: 'First' },
            { id: 'o2', text: 'Second' },
        ],
    };

    const categorizeQ: TestQuestion = {
        id: 'q-cat',
        prompt: 'Categorize',
        type: 'categorize',
        points: 3,
        categories: [
            { id: 'cat1', label: 'Animals' },
            { id: 'cat2', label: 'Vehicles' },
        ],
        categorizeItems: [
            { id: 'ci1', text: 'Dog', categoryId: 'cat1' },
            { id: 'ci2', text: 'Car', categoryId: 'cat2' },
        ],
    };

    const hotTextQ: TestQuestion = {
        id: 'q-hot',
        prompt: 'Select the fragments',
        type: 'hot-text',
        points: 2,
        hotTextPassage: 'The [[quick]] brown [[fox]]',
        hotTextCorrectIndices: [0],
    };

    const audioQ: TestQuestion = {
        id: 'q-audio',
        prompt: 'Say your name',
        type: 'audio-response',
        points: 2,
    };

    const mockTest: RmTest = {
        id: 't1',
        name: 'Comprehensive Quiz',
        questions: [mcQ, mrQ, clozeQ, dropdownQ, matchingQ, orderingQ, categorizeQ, hotTextQ, audioQ],
        requireSEB: false,
        shuffleQuestions: false,
        gradeScaleId: 'gs1',
        durationMinutes: 120,
        createdAt: '2026-01-01T00:00:00.000Z',
    };

    function makeStudentTest(overrides: Partial<StudentTest> = {}): StudentTest {
        return {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: [
                { questionId: 'q-mc', response: 'b' },
                { questionId: 'q-mr', response: JSON.stringify(['a', 'b']) },
                { questionId: 'q-cloze', response: JSON.stringify({ 0: 'quick' }) },
                { questionId: 'q-drop', response: JSON.stringify({ 0: 'one' }) },
                { questionId: 'q-match', response: JSON.stringify({ m1: 'm1', m2: 'm2' }) },
                { questionId: 'q-order', response: JSON.stringify(['o1', 'o2']) },
                { questionId: 'q-cat', response: JSON.stringify({ ci1: 'cat1', ci2: 'cat2' }) },
                { questionId: 'q-hot', response: JSON.stringify([0]) },
                {
                    questionId: 'q-audio',
                    response: encodeAudioResponse({
                        dataUri: 'data:audio/webm;base64,abc',
                        mimeType: 'audio/webm',
                        durationSec: 5,
                    }),
                },
            ],
            status: 'submitted',
            startedAt: '2026-01-01T09:00:00.000Z',
            submittedAt: '2026-01-01T09:30:00.000Z',
            ...overrides,
        };
    }

    function renderPage(route = '/tests/t1/results/st1') {
        return render(
            <RouterProvider
                router={createMemoryRouter(
                    [{ path: '/tests/:testId/results/:studentTestId', element: <TestResultsPage /> }],
                    { initialEntries: [route] }
                )}
            />
        );
    }

    let TestResultsPage: React.ComponentType;

    beforeEach(async () => {
        vi.clearAllMocks();
        mockUseApp.tests = [mockTest];
        mockUseApp.studentTests = [makeStudentTest()];
        const mod = await import('../TestResultsPage');
        TestResultsPage = mod.default;
    });

    it('renders standards and CEFR rollups with earned points', () => {
        renderPage();
        expect(screen.getByText('tests.results.standards_rollup_title')).toBeInTheDocument();
        expect(screen.getByText('L.1')).toBeInTheDocument();
        // Standards and CEFR rollups both show the same earned/max row
        expect(screen.getAllByText(/4\.00 \/ 4 \(100%\)/).length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('tests.results.cefr_rollup_title')).toBeInTheDocument();
        expect(screen.getByText('Can read short texts')).toBeInTheDocument();
        expect(screen.getByText('B1')).toBeInTheDocument();
    });

    it('shows the time-on-task line with an outlier badge and no-events message when events are absent', () => {
        // 20 minutes against a 120-minute limit (ratio 0.2) is an outlier
        mockUseApp.studentTests = [
            makeStudentTest({
                startedAt: '2026-01-01T09:00:00.000Z',
                submittedAt: '2026-01-01T09:20:00.000Z',
                events: undefined,
            }),
        ];
        renderPage();
        expect(screen.getByText(/tests.results.time_on_task:/)).toBeInTheDocument();
        expect(screen.getByText('tests.results.time_on_task_outlier')).toBeInTheDocument();
        expect(screen.getByText('tests.results.integrity_no_events')).toBeInTheDocument();
    });

    it('renders formatted responses for every question type', () => {
        mockUseApp.studentTests = [makeStudentTest({ events: undefined })];
        const { container } = renderPage();
        expect(screen.getByText('Right')).toBeInTheDocument();
        expect(screen.getByText('Alpha, Beta')).toBeInTheDocument();
        // cloze gap fills, matching pairs, ordering, categorize, hot-text, audio
        expect(screen.getAllByText(/quick/).length).toBeGreaterThan(0);
        expect(screen.getByText('one')).toBeInTheDocument();
        // matching right-side labels (grade 'A' also exists on the page, so use the sides). Scoped to
        // the page body: the submitted attempt also puts a "1" badge on the topbar notification bell.
        const body = within(container.querySelector('.page-content') as HTMLElement);
        expect(body.getByText('1')).toBeInTheDocument();
        expect(body.getByText('2')).toBeInTheDocument();
        expect(screen.getByText('1. First')).toBeInTheDocument();
        expect(screen.getByText('Dog')).toBeInTheDocument();
        expect(screen.getByText('Animals')).toBeInTheDocument();
        expect(screen.getByText('Car')).toBeInTheDocument();
        expect(screen.getByText('Vehicles')).toBeInTheDocument();
        expect(screen.getByText('fox')).toBeInTheDocument();
        expect(container.querySelector('audio')).not.toBeNull();
    });

    it('shows the no-response message for unanswered questions', () => {
        mockUseApp.studentTests = [makeStudentTest({ answers: [{ questionId: 'q-mc', response: 'b' }] })];
        renderPage();
        expect(screen.getAllByText('tests.results.no_response').length).toBeGreaterThan(0);
    });

    it('shows raw vs adjusted points when an adjustment is applied', () => {
        mockUseApp.studentTests = [makeStudentTest({ adjustmentPoints: 2, events: undefined })];
        renderPage();
        expect(screen.getByText(/tests.results.raw_points/)).toBeInTheDocument();
        expect(screen.getByText(/\+2\.00/)).toBeInTheDocument();
    });

    it('saves feedback alongside the manual score', () => {
        renderPage();
        fireEvent.change(screen.getAllByLabelText('tests.results.feedback_label')[0], {
            target: { value: 'Nice work' },
        });
        fireEvent.click(screen.getAllByText('tests.results.save_score')[0]);

        expect(mockSaveStudentTest).toHaveBeenCalledTimes(1);
        const saved = mockSaveStudentTest.mock.calls[0][0] as StudentTest;
        const mcAnswer = saved.answers.find((a) => a.questionId === 'q-mc');
        expect(mcAnswer?.feedback).toBe('Nice work');
        expect(saved.status).toBe('graded');
    });

    it('renders the staged placement path and scores only presented sections', () => {
        const stagedTest: RmTest = {
            ...mockTest,
            mode: 'placement',
            placementEngine: 'mst',
            sections: [
                {
                    id: 'sec1',
                    title: 'Reading',
                    cefrLevel: 'A2',
                    routing: { thresholdPct: 70, passSectionId: 'sec2', failSectionId: 'sec2' },
                },
                {
                    id: 'sec2',
                    title: 'Writing',
                    cefrLevel: 'B1',
                    routing: { thresholdPct: 70, passSectionId: 'sec1', failSectionId: 'sec1' },
                },
            ],
            questions: mockTest.questions.map((q) => ({ ...q, sectionId: 'sec1' })),
        };
        mockUseApp.tests = [stagedTest];
        mockUseApp.studentTests = [makeStudentTest({ sectionPath: ['sec1'], events: undefined })];
        renderPage();

        expect(screen.getByText('tests.results.placement_path_title')).toBeInTheDocument();
        expect(screen.getAllByText(/placement_path_step/)).toHaveLength(1);
        expect(screen.getByText(/Reading \(A2\)/)).toBeInTheDocument();
    });

    it('renders the staircase path with overridden levels', () => {
        const staircaseTest: RmTest = {
            ...mockTest,
            mode: 'placement',
            placementEngine: 'staircase',
        };
        mockUseApp.tests = [staircaseTest];
        mockUseApp.studentTests = [
            makeStudentTest({
                levelPath: [
                    { sectionId: 'sec1', level: 'A2', questionId: 'q-mc', correct: true },
                    { sectionId: 'sec2', level: 'B1', questionId: 'q-mr', correct: false, overridden: 'up' },
                ],
                events: undefined,
            }),
        ];
        renderPage();

        expect(screen.getByText('tests.results.placement_path_title')).toBeInTheDocument();
        expect(screen.getAllByText(/placement_path_step/)).toHaveLength(2);
        expect(screen.getByText(/placement_overridden_label/)).toBeInTheDocument();
        expect(screen.getByText('100%')).toBeInTheDocument();
        expect(screen.getByText('0%')).toBeInTheDocument();
    });

    it('auto-grades short-answer and numeric questions when expectations exist', () => {
        const autoTest: RmTest = {
            ...mockTest,
            questions: [
                { id: 'q-sa', prompt: 'Capital?', type: 'short-answer', points: 2, expectedAnswer: 'Paris' },
                { id: 'q-num', prompt: 'What is 42?', type: 'numeric', points: 3, expectedNumericValue: 42 },
            ],
        };
        mockUseApp.tests = [autoTest];
        mockUseApp.studentTests = [
            makeStudentTest({
                answers: [
                    { questionId: 'q-sa', response: 'Paris' },
                    { questionId: 'q-num', response: '42' },
                ],
                events: undefined,
            }),
        ];
        renderPage();
        expect(screen.getAllByText(/tests.results.auto_scored/).length).toBe(2);
        expect(screen.getAllByLabelText('tests.results.manual_points_label')).toHaveLength(2);
    });
});
