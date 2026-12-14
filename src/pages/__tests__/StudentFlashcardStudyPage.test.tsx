import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, FlashcardCardState, FlashcardDeck, FlashcardReview, Student } from '../../types';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    userRole: 'student',
};

const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const deck: FlashcardDeck = {
    id: 'd1',
    name: 'Week 1 Words',
    cards: [
        { id: 'c1', front: 'apple', back: 'appel' },
        { id: 'c2', front: 'book', back: 'boek' },
    ],
    createdAt: '2024-02-01T00:00:00Z',
};

const mockSaveFlashcardReview = vi.fn();
const mockSaveFlashcardReviewAsStudent = vi.fn();

let mockDecks: FlashcardDeck[] = [];
let mockReviews: FlashcardReview[] = [];
let mockIsConnected = false;
let mockUserRole: string | undefined = 'student';

const makeAppValue = () => ({
    students: [mockStudent],
    settings: { ...mockSettings, userRole: mockUserRole },
    flashcardDecks: mockDecks,
    flashcardReviews: mockReviews,
    saveFlashcardReview: mockSaveFlashcardReview,
    fetchAssignedFlashcardDeck: vi.fn().mockResolvedValue(null),
    fetchMyFlashcardReview: vi.fn().mockResolvedValue(null),
    saveFlashcardReviewAsStudent: mockSaveFlashcardReviewAsStudent,
});

// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide.extra` names.
const mockSide = vi.hoisted(() => {
    const side = {
        extra: false,
        async pick(
            importOriginal: <T = unknown>() => Promise<T>,
            base: (importOriginal: <T = unknown>() => Promise<T>) => unknown,
            extra: (importOriginal: <T = unknown>() => Promise<T>) => unknown
        ) {
            const modules = [await base(importOriginal), await extra(importOriginal)] as Record<string, unknown>[];
            const out: Record<string, unknown> = {};
            for (const key of new Set(modules.flatMap((m) => Object.keys(m))))
                Object.defineProperty(out, key, { enumerable: true, get: () => modules[side.extra ? 1 : 0][key] });
            return out;
        },
    };
    return side;
});

const mocks = vi.hoisted(() => ({
    fetchAssignedFlashcardDeck: vi.fn(),
    fetchMyFlashcardReview: vi.fn(),
    saveFlashcardReview: vi.fn(),
    saveFlashcardReviewAsStudent: vi.fn(),
    computeDeckInsights: vi.fn(),
}));

const state = vi.hoisted(() => ({
    isConnected: false,
    userRole: 'student',
    deck: null as FlashcardDeck | null,
    review: null as FlashcardReview | null,
}));

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useApp: () => makeAppValue(),
            useRoster: () => makeAppValue(),
            useStudents: () => makeAppValue(),
            useClasses: () => makeAppValue(),
            useGrading: () => makeAppValue(),
            useAuthoring: () => makeAppValue(),
            useAssessment: () => makeAppValue(),
            useEssays: () => makeAppValue(),
            useFlashcards: () => makeAppValue(),
            useSettings: () => makeAppValue(),
            usePlatform: () => makeAppValue(),
        }),
        () => ({
            useRoster: () => ({}),
            useStudents: () => ({ students: [{ id: 's1', name: 'Alice', classId: 'c1' }] }),
            useClasses: () => ({ classes: [] }),
            useGrading: () => ({}),
            useAuthoring: () => ({}),
            useAssessment: () => ({}),
            useEssays: () => ({}),
            useFlashcards: () => ({
                flashcardDecks: state.deck ? [state.deck] : [],
                flashcardReviews: state.review ? [state.review] : [],
                saveFlashcardReview: mocks.saveFlashcardReview,
                fetchAssignedFlashcardDeck: mocks.fetchAssignedFlashcardDeck,
                fetchMyFlashcardReview: mocks.fetchMyFlashcardReview,
                saveFlashcardReviewAsStudent: mocks.saveFlashcardReviewAsStudent,
            }),
            useSettings: () => ({ settings: { userRole: state.userRole } }),
            usePlatform: () => ({}),
        })
    )
);

vi.mock('../../hooks/useDbStatus', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useDbStatus: () => ({ isConnected: mockIsConnected }),
        }),
        () => ({
            useDbStatus: () => ({ isConnected: state.isConnected }),
        })
    )
);

vi.mock('../../components/Flashcards/FlashcardStudySession', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            default: ({ onStatesChange }: { onStatesChange: (states: Record<string, FlashcardCardState>) => void }) =>
                React.createElement(
                    'button',
                    {
                        'data-testid': 'session-save',
                        onClick: () =>
                            onStatesChange({
                                c1: {
                                    due: '',
                                    stability: 0,
                                    difficulty: 0,
                                    elapsed_days: 0,
                                    scheduled_days: 0,
                                    learning_steps: 0,
                                    reps: 1,
                                    lapses: 0,
                                    state: 1,
                                },
                            }),
                    },
                    'session'
                ),
        }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../components/Flashcards/FlashcardInsightsPanel', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            default: () => null,
        }),
        () => ({
            default: () => <div data-testid="insights-panel" />,
        })
    )
);

const tourState: { run: boolean; onFinish: () => void } = { run: false, onFinish: () => {} };

vi.mock('../../components/Tour/PageTour', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            default: (props: { run: boolean; onFinish: () => void }) => {
                tourState.run = props.run;
                tourState.onFinish = props.onFinish;
                return null;
            },
        }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
                i18n: { language: 'en' },
            }),
        }),
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
            }),
        })
    )
);

vi.mock('../../utils/flashcardInsights', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            computeDeckInsights: mocks.computeDeckInsights,
        })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/portal/s1/flashcards/d1']}>
            <Routes>
                <Route path="/portal/:studentId/flashcards/:deckId" element={<StudentStudyPage />} />
            </Routes>
        </MemoryRouter>
    );
}

let StudentStudyPage: React.ComponentType;

describe('StudentFlashcardStudyPage', () => {
    beforeEach(async () => {
        mockSaveFlashcardReview.mockClear();
        mockSaveFlashcardReviewAsStudent.mockClear();
        mockDecks = [deck];
        mockReviews = [];
        mockIsConnected = false;
        mockUserRole = 'student';
        tourState.run = false;
        localStorage.clear();
        const mod = await import('../StudentFlashcardStudyPage');
        StudentStudyPage = mod.default;
    });

    it('renders the deck, student name, and back link', () => {
        renderPage();
        expect(screen.getByText('Week 1 Words')).toBeInTheDocument();
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('flashcards.back_to_portal')).toBeInTheDocument();
    });

    it('shows the not-found state when the deck is missing', () => {
        mockDecks = [];
        renderPage();
        expect(screen.getByText('flashcards.deck_not_found')).toBeInTheDocument();
    });

    it('saves review progress offline to local state', () => {
        renderPage();
        fireEvent.click(screen.getByTestId('session-save'));
        expect(mockSaveFlashcardReview).toHaveBeenCalledTimes(1);
        const [review] = mockSaveFlashcardReview.mock.calls[0] as [FlashcardReview];
        expect(review.id).toBe('d1:s1');
        expect(review.deckId).toBe('d1');
        expect(review.studentId).toBe('s1');
        expect(review.cardStates.c1.state).toBe(1);
    });

    it('shows the teacher-preview banner and skips saving when a teacher previews', async () => {
        mockIsConnected = true;
        mockUserRole = 'teacher';
        renderPage();
        expect(screen.getByText('flashcards.teacher_preview_no_save')).toBeInTheDocument();
        // Loading until the remote fetch settles; the session then appears.
        const sessionBtn = await waitFor(() => screen.getByTestId('session-save'));
        fireEvent.click(sessionBtn);
        await act(async () => {});
        expect(mockSaveFlashcardReview).not.toHaveBeenCalled();
        expect(mockSaveFlashcardReviewAsStudent).not.toHaveBeenCalled();
    });

    it('auto-runs the tour once for a student, then remembers it was seen', async () => {
        renderPage();
        await waitFor(() => expect(tourState.run).toBe(true));
        act(() => tourState.onFinish());
        expect(tourState.run).toBe(false);
        expect(localStorage.getItem('rm_flashcard_tour_seen_s1')).toBe('true');
    });

    it('does not auto-run the tour when it was already seen', async () => {
        localStorage.setItem('rm_flashcard_tour_seen_s1', 'true');
        renderPage();
        await act(async () => {
            await new Promise((r) => setTimeout(r, 600));
        });
        expect(tourState.run).toBe(false);
    });

    it('never auto-runs the student tour for a non-student role, even offline', async () => {
        mockUserRole = 'admin';
        renderPage();
        await act(async () => {
            await new Promise((r) => setTimeout(r, 600));
        });
        expect(tourState.run).toBe(false);
        expect(localStorage.getItem('rm_flashcard_tour_seen_s1')).toBeNull();
    });
});

const deck2: FlashcardDeck = {
    id: 'd1',
    name: 'Animals',
    createdAt: '2024-01-01T00:00:00Z',
    deckKind: 'vocabulary',
    cards: [
        { id: 'c1', front: 'meadow', back: 'weide' },
        { id: 'c2', front: 'swift', back: 'snel' },
    ],
};

const review: FlashcardReview = {
    id: 'd1:s1',
    deckId: 'd1',
    studentId: 's1',
    cardStates: {},
    updatedAt: '2024-01-02T00:00:00Z',
};

function renderPage2() {
    return render(
        <MemoryRouter initialEntries={['/portal/s1/flashcards/d1']}>
            <Routes>
                <Route path="/portal/:studentId/flashcards/:deckId" element={<StudentFlashcardStudyPage />} />
            </Routes>
        </MemoryRouter>
    );
}

let StudentFlashcardStudyPage: React.ComponentType;

describe('StudentFlashcardStudyPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(async () => {
        state.isConnected = false;
        state.userRole = 'student';
        state.deck = deck2;
        state.review = null;
        mocks.fetchAssignedFlashcardDeck.mockResolvedValue(null);
        mocks.fetchMyFlashcardReview.mockResolvedValue(null);
        mocks.saveFlashcardReview.mockResolvedValue(undefined);
        mocks.saveFlashcardReviewAsStudent.mockResolvedValue({ success: true });
        mocks.computeDeckInsights.mockReturnValue({ totalCards: 1, newCount: 1, dueCount: 0 });
        StudentFlashcardStudyPage = (await import('../StudentFlashcardStudyPage')).default;
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('shows the loading state while the remote deck and review are fetched', async () => {
        state.isConnected = true;
        let resolveDeck: (d: FlashcardDeck | null) => void = () => undefined;
        mocks.fetchAssignedFlashcardDeck.mockReturnValueOnce(
            new Promise<FlashcardDeck | null>((res) => {
                resolveDeck = res;
            })
        );
        mocks.fetchMyFlashcardReview.mockResolvedValueOnce(null);
        renderPage2();
        // card-shaped skeleton while the remote fetch is pending (no lone spinner)
        expect(screen.getByRole('status')).toBeInTheDocument();
        expect(document.querySelector('.spin')).toBeNull();
        expect(mocks.fetchAssignedFlashcardDeck).toHaveBeenCalledWith('d1');
        expect(mocks.fetchMyFlashcardReview).toHaveBeenCalledWith('d1', 's1');
        await act(async () => resolveDeck(deck2));
        expect(await screen.findByText('Animals')).toBeInTheDocument();
        expect(document.querySelector('.skeleton')).toBeNull();
    });

    it('shows the not-found state without a local deck', async () => {
        state.deck = null;
        renderPage2();
        expect(await screen.findByText('flashcards.deck_not_found')).toBeInTheDocument();
    });

    it('renders the session with insights and a teacher preview note without saving', async () => {
        state.isConnected = true;
        state.userRole = 'teacher';
        mocks.fetchAssignedFlashcardDeck.mockResolvedValueOnce(deck2);
        renderPage2();

        expect(await screen.findByText('flashcards.teacher_preview_no_save')).toBeInTheDocument();
        expect(screen.getByTestId('insights-panel')).toBeInTheDocument();
        expect(screen.getByText('Alice')).toBeInTheDocument();

        // rate a card — teacher preview must not persist
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        expect(mocks.saveFlashcardReview).not.toHaveBeenCalled();
        expect(mocks.saveFlashcardReviewAsStudent).not.toHaveBeenCalled();
    });

    it('persists a student review via the remote path and reports failures', async () => {
        state.isConnected = true;
        state.userRole = 'student';
        mocks.fetchAssignedFlashcardDeck.mockResolvedValueOnce(deck2);
        mocks.fetchMyFlashcardReview.mockResolvedValueOnce(review);
        renderPage2();
        await screen.findByText('Animals');

        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        expect(mocks.saveFlashcardReviewAsStudent).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'd1:s1', deckId: 'd1', studentId: 's1' })
        );
        expect(screen.queryByText('flashcards.save_failed')).not.toBeInTheDocument();

        // failure path
        mocks.saveFlashcardReviewAsStudent.mockResolvedValueOnce({ success: false });
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        expect(await screen.findByText('flashcards.save_failed')).toBeInTheDocument();
    });

    it('uses the local review and falls back to the local deck when the remote fetch returns nothing', async () => {
        state.isConnected = true;
        state.review = review;
        mocks.fetchAssignedFlashcardDeck.mockResolvedValueOnce(null);
        mocks.fetchMyFlashcardReview.mockResolvedValueOnce(null);
        renderPage2();
        // local deck + local review render without a remote response
        expect(await screen.findByText('Animals')).toBeInTheDocument();
        expect(screen.getByTestId('insights-panel')).toBeInTheDocument();
    });

    it('ignores the remote fetch result after unmount', async () => {
        state.isConnected = true;
        let resolveDeck: (d: FlashcardDeck | null) => void = () => undefined;
        mocks.fetchAssignedFlashcardDeck.mockReturnValueOnce(
            new Promise<FlashcardDeck | null>((res) => {
                resolveDeck = res;
            })
        );
        const { unmount } = renderPage2();
        unmount();
        await act(async () => resolveDeck(deck2));
        // no crash — the cancelled guard returned early
        expect(mocks.fetchMyFlashcardReview).toHaveBeenCalled();
    });

    it('reports remote save failures via the catch path', async () => {
        state.isConnected = true;
        mocks.fetchAssignedFlashcardDeck.mockResolvedValueOnce(deck2);
        mocks.saveFlashcardReviewAsStudent.mockRejectedValueOnce(new Error('offline'));
        renderPage2();
        await screen.findByText('Animals');

        const showAnswer = await screen.findByText('flashcards.show_answer');
        fireEvent.click(showAnswer);
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        expect(await screen.findByText('flashcards.save_failed')).toBeInTheDocument();
    });

    it('falls back to the local deck when the remote fetch rejects', async () => {
        state.isConnected = true;
        mocks.fetchAssignedFlashcardDeck.mockRejectedValueOnce(new Error('offline'));
        renderPage2();
        expect(await screen.findByText('Animals')).toBeInTheDocument();
        expect(screen.getByTestId('insights-panel')).toBeInTheDocument();
    });

    it('shows a distinct load-error (not deck-not-found) when the fetch rejects with no local deck, and Retry re-fetches', async () => {
        state.isConnected = true;
        state.deck = null;
        mocks.fetchAssignedFlashcardDeck.mockRejectedValueOnce(new Error('offline'));
        renderPage2();

        expect(await screen.findByText('flashcards.deck_load_error')).toBeInTheDocument();
        expect(screen.queryByText('flashcards.deck_not_found')).not.toBeInTheDocument();

        mocks.fetchAssignedFlashcardDeck.mockResolvedValueOnce(deck2);
        fireEvent.click(screen.getByText('flashcards.retry_button'));

        expect(await screen.findByText('Animals')).toBeInTheDocument();
        expect(mocks.fetchAssignedFlashcardDeck).toHaveBeenCalledTimes(2);
    });

    it('shows the genuine not-found state (not a load error) when the fetch succeeds but returns no deck at all', async () => {
        state.isConnected = true;
        state.deck = null;
        mocks.fetchAssignedFlashcardDeck.mockResolvedValueOnce(null);
        renderPage2();

        expect(await screen.findByText('flashcards.deck_not_found')).toBeInTheDocument();
        expect(screen.queryByText('flashcards.deck_load_error')).not.toBeInTheDocument();
    });

    it('persists a student review locally when not connected', async () => {
        state.isConnected = false;
        state.userRole = 'student';
        renderPage2();
        await screen.findByText('Animals');

        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        expect(mocks.saveFlashcardReview).toHaveBeenCalledWith(
            expect.objectContaining({ deckId: 'd1', studentId: 's1' })
        );
        expect(mocks.saveFlashcardReviewAsStudent).not.toHaveBeenCalled();
    });
});
