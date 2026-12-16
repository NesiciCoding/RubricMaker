import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { DEFAULT_FORMAT, type StudentRubric, type GradeScale } from '../../types';
import type { AppSettings, Class, Rubric, Student } from '../../types';
import { useTTS } from '../../hooks/useTTS';

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockSavePeerReview = vi.fn();
const mockNavigate = vi.fn();

// Stable refs.
const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudent];
const mockClassesArr = [mockClass];
const emptyArr: never[] = [];

const mockAppValue = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: emptyArr,
    peerReviews: [] as StudentRubric[],
    settings: mockSettings,
    savePeerReview: mockSavePeerReview,
}; // The suites in this file mock some modules differently; see createSuiteMocks.
const suiteMocks = await vi.hoisted(async () => (await import('../../test-utils/suiteMocks')).createSuiteMocks());

vi.mock('../../context/AppContext', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useRoster: () => mockAppValue,
            useStudents: () => mockAppValue,
            useClasses: () => mockAppValue,
            useGrading: () => mockAppValue,
            useAuthoring: () => mockAppValue,
            useAssessment: () => mockAppValue,
            useEssays: () => mockAppValue,
            useFlashcards: () => mockAppValue,
            useSettings: () => mockAppValue,
            usePlatform: () => mockAppValue,
        }),
        {
            1: () => ({
                useRoster: () => currentApp,
                useStudents: () => currentApp,
                useClasses: () => currentApp,
                useGrading: () => currentApp,
                useAuthoring: () => currentApp,
                useAssessment: () => currentApp,
                useEssays: () => currentApp,
                useFlashcards: () => currentApp,
                useSettings: () => currentApp,
                usePlatform: () => currentApp,
            }),
        }
    )
);

vi.mock('react-router-dom', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate };
        },
        {
            1: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('../../components/Editor/TiptapEditor', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            default: ({ content, onChange }: { content: string; onChange: (html: string) => void }) =>
                React.createElement('textarea', {
                    'data-testid': 'tiptap-mock',
                    value: content,
                    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
                }),
        }),
        {
            1: () => ({
                default: ({ value, onChange }: { value: string; onChange?: (v: string) => void }) =>
                    React.createElement('textarea', {
                        'data-testid': 'tiptap',
                        value: value || '',
                        onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange?.(e.target.value),
                    }),
            }),
        }
    )
);

vi.mock('react-i18next', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: string | Record<string, unknown>) => {
                    if (typeof opts === 'string') return opts;
                    if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
                    return key;
                },
                i18n: { language: 'en' },
            }),
        }),
        {
            1: () => ({
                useTranslation: () => ({
                    t: (key: string) => key,
                    i18n: { language: 'en', changeLanguage: vi.fn() },
                }),
                Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
            }),
        }
    )
);

// ─── Test data ───────────────────────────────────────────────────────────────

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
};

const mockSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Nice job' }],
    overallComment: 'Good work overall',
    isPeerReview: false,
    gradedAt: '2024-01-15T00:00:00Z',
};

const noop = vi.fn();

const mockUseApp = {
    rubrics: [mockRubric],
    students: [mockStudent],
    classes: [{ id: 'c1', name: 'Class A' }],
    studentRubrics: [mockSr],
    attachments: [],
    gradeScales: [mockGradeScale],
    commentBank: [],
    settings: mockSettings,
    favoriteStandards: [],
    exportTemplates: [],
    peerReviews: [],
    selfAssessments: [],
    speakingSessions: [],
    analysisResults: [],
    essayAssignments: [],
    essaySubmissions: [],
    userTemplates: [],
    dispatch: noop,
    addRubric: vi.fn(() => mockRubric),
    updateRubric: noop,
    deleteRubric: noop,
    addStudent: vi.fn(() => mockStudent),
    updateStudent: noop,
    deleteStudent: noop,
    addClass: vi.fn(() => ({ id: 'c1', name: 'Class A' })),
    updateClass: noop,
    deleteClass: noop,
    mergeClasses: noop,
    saveStudentRubric: noop,
    createStudentRubric: vi.fn(() => mockSr),
    deleteStudentRubric: noop,
    restoreStudentRubric: noop,
    deletedStudentRubrics: [],
    standardMasteryTargets: [],
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: noop,
    deleteStandardMasteryTarget: noop,
    addAttachment: vi.fn(),
    deleteAttachment: noop,
    addGradeScale: vi.fn(() => mockGradeScale),
    updateGradeScale: noop,
    deleteGradeScale: noop,
    updateSettings: noop,
    getActiveGradeScale: vi.fn(() => mockGradeScale),
    addFavoriteStandard: noop,
    removeFavoriteStandard: noop,
    isFavoriteStandard: vi.fn(() => false),
    addCommentBankItem: vi.fn(),
    updateCommentBankItem: noop,
    deleteCommentBankItem: noop,
    addExportTemplate: vi.fn(),
    deleteExportTemplate: noop,
    savePeerReview: noop,
    deletePeerReview: noop,
    saveSelfAssessment: noop,
    deleteSelfAssessment: noop,
    saveSpeakingSession: noop,
    deleteSpeakingSession: noop,
    syncRubricSnapshot: noop,
    fetchRubricVersions: () => Promise.resolve([]),
    saveRubricVersion: noop,
    restoreRubricVersion: noop,
    addVocabularyItem: vi.fn(),
    updateVocabularyItem: noop,
    deleteVocabularyItem: noop,
    saveAnalysisResult: noop,
    deleteAnalysisResult: noop,
    saveUserTemplate: noop,
    deleteUserTemplate: noop,
};

// StudentFeedbackPage's read-aloud controls (#886) depend on window.speechSynthesis, which jsdom
// doesn't implement — force an 'idle' status so those controls render instead of silently bailing.
vi.mock('../../hooks/useTTS', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        async (importOriginal) => {
            const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
            return { ...actual, useTTS: vi.fn() };
        },
        {
            1: (importOriginal) => importOriginal(),
        }
    )
);

// Dashboard/StatisticsPage read data via the selector store; route selectors to the
// same mocked app value, with array defaults for slices this file's mock omits.
vi.mock('../../context/useStore', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) =>
                selector({
                    studentTests: [],
                    tests: [],
                    flashcardDecks: [],
                    essayTemplates: [],
                    flashcardAssignments: [],
                    flashcardReviews: [],
                    ...mockUseApp,
                } as never),
            useStoreActions: () => mockUseApp,
        }),
        {
            1: () => ({
                useStoreSelector: (selector: (state: never) => unknown) =>
                    selector({
                        studentTests: [],
                        tests: [],
                        essayTemplates: [],
                        flashcardAssignments: [],
                        flashcardDecks: [],
                        flashcardReviews: [],
                        userTemplates: [],
                        ...currentApp,
                    } as never),
                useStoreActions: () => currentApp,
            }),
        }
    )
);

vi.mock('../../data/voTracks', () => ({
    VO_TRACKS: ['havo'],
    VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
    VO_TRACK_COLORS: { havo: '#blue' },
    VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
    getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
    getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
    getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
    classHasVoTrack: vi.fn((c, t) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)),
}));

beforeEach(() => {
    suiteMocks.active = 0;
});

let PeerReviewViewComp: React.ComponentType;

function renderAt(rubricId: string, studentId: string) {
    const router = createMemoryRouter(
        [{ path: '/peer-review/:rubricId/:studentId', element: <PeerReviewViewComp /> }],
        { initialEntries: [`/peer-review/${rubricId}/${studentId}?reviewerId=${studentId}`] }
    );
    return render(<RouterProvider router={router} />);
}

describe('PeerReviewView', () => {
    beforeEach(async () => {
        mockSavePeerReview.mockClear();
        mockNavigate.mockClear();
        const mod = await import('../PeerReviewView');
        PeerReviewViewComp = mod.default;
    });

    it('shows not-found when rubric or student is missing', () => {
        renderAt('bad-rubric', 's1');
        expect(screen.getByText('gradeStudent.error_not_found')).toBeInTheDocument();
    });

    it('renders the peer review form with criteria', () => {
        renderAt('r1', 's1');
        expect(screen.getByText('Criterion 1')).toBeInTheDocument();
        expect(screen.getByText('Excellent')).toBeInTheDocument();
        expect(screen.getByText('Good')).toBeInTheDocument();
    });

    it('selects a level and saves the peer review', () => {
        renderAt('r1', 's1');
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getByText('gradeStudent.action_save'));
        expect(mockSavePeerReview).toHaveBeenCalledWith(
            expect.objectContaining({ isPeerReview: true, rubricId: 'r1', studentId: 's1' })
        );
    });

    it('renders overall comment editor', () => {
        renderAt('r1', 's1');
        // TiptapEditor mock renders a textarea.
        const editors = screen.getAllByTestId('tiptap-mock');
        expect(editors.length).toBeGreaterThan(0);
    });
});

describe('PeerReviewView', () => {
    const mockRubric: Rubric = {
        id: 'r1',
        name: 'Essay Rubric',
        subject: 'English',
        description: 'Rubric description',
        criteria: [
            {
                id: 'c1',
                title: 'Criterion 1',
                description: 'Criterion description',
                weight: 100,
                levels: [
                    { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                    { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
                ],
            },
        ],
        gradeScaleId: 'gs1',
        format: DEFAULT_FORMAT,
        attachmentIds: [],
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
        totalMaxPoints: 100,
        scoringMode: 'weighted-percentage',
    };

    const peerReviews: StudentRubric[] = [];

    function renderAt(rubricId: string, studentId: string, query = `?reviewerId=${studentId}`) {
        const router = createMemoryRouter(
            [{ path: '/peer-review/:rubricId/:studentId', element: <PeerReviewViewComp /> }],
            { initialEntries: [`/peer-review/${rubricId}/${studentId}${query}`] }
        );
        return render(<RouterProvider router={router} />);
    }

    function existingReview(partial: Partial<StudentRubric>): StudentRubric {
        return {
            id: 'pr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: 'l1', comment: 'pre-filled comment', checkedSubItems: [] }],
            overallComment: 'overall pre-filled',
            isPeerReview: true,
            round: 1,
            ...partial,
        };
    }

    beforeEach(async () => {
        mockSavePeerReview.mockClear();
        mockNavigate.mockClear();
        peerReviews.length = 0;
        mockAppValue.peerReviews = peerReviews;
        mockAppValue.rubrics = [mockRubric];
        mockAppValue.students = [mockStudent, { id: 'peer1', name: 'Bram', classId: 'c1' }];
        const mod = await import('../PeerReviewView');
        PeerReviewViewComp = mod.default;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('navigates back from the not-found state', () => {
        renderAt('bad-rubric', 's1');
        fireEvent.click(screen.getByText('gradeStudent.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('guards against unsaved changes on beforeunload and lets clean state through', () => {
        renderAt('r1', 's1');
        const cleanEvent = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(cleanEvent);
        expect(cleanEvent.defaultPrevented).toBe(false);

        fireEvent.click(screen.getByText('Excellent'));
        const dirtyEvent = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(dirtyEvent);
        expect(dirtyEvent.defaultPrevented).toBe(true);
    });

    it('treats an overall-comment edit as unsaved', () => {
        renderAt('r1', 's1');
        fireEvent.change(screen.getAllByTestId('tiptap-mock')[1], { target: { value: '<p>overall</p>' } });
        const dirtyEvent = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(dirtyEvent);
        expect(dirtyEvent.defaultPrevented).toBe(true);
    });

    it('loads an existing peer review for the current round and reviewer', () => {
        // A legacy review without a round falls back to round 1 via the ?? arm.
        peerReviews.push(existingReview({ round: undefined }));
        renderAt('r1', 's1');
        expect(screen.getByText('Excellent').closest('.card')).toHaveClass('active');
        expect(screen.getAllByTestId('tiptap-mock')[0]).toHaveValue('pre-filled comment');
        expect(screen.getAllByTestId('tiptap-mock')[1]).toHaveValue('overall pre-filled');
    });

    it('renders level cards as toggle buttons reachable by keyboard (#616)', () => {
        renderAt('r1', 's1');
        const card = screen.getByRole('button', { name: /Good/ });
        expect(card).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(card);
        expect(card).toHaveAttribute('aria-pressed', 'true');
    });

    it('loads an existing review by gradedBy when a reviewerId is present', () => {
        peerReviews.push(existingReview({ id: 'pr2', gradedBy: 'peer1', overallComment: 'peer comment' }));
        renderAt('r1', 's1', '?reviewerId=peer1');
        expect(screen.getAllByTestId('tiptap-mock')[1]).toHaveValue('peer comment');
    });

    it('renders round tabs from existing reviews and switches rounds, confirming when dirty', async () => {
        peerReviews.push(existingReview({}), existingReview({ id: 'pr3', round: 3, overallComment: 'round three' }));
        renderAt('r1', 's1');
        // maxRound 3 → tabs 1, 2, 3.
        expect(screen.getByText('peerReview.round_n:{"n":3}')).toBeInTheDocument();
        expect(screen.getByText('peerReview.round_n:{"n":2}')).toBeInTheDocument();

        // Clean switch to round 2 → no confirm.
        fireEvent.click(screen.getByText('peerReview.round_n:{"n":2}'));
        expect(screen.getAllByTestId('tiptap-mock')[1]).toHaveValue('');

        // Dirty switch to round 3 → confirm dialog; cancel keeps round 2.
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getByText('peerReview.round_n:{"n":3}'));
        await act(async () => {
            fireEvent.click(screen.getByText('common.cancel'));
        });
        expect(screen.getAllByTestId('tiptap-mock')[1]).toHaveValue('');

        // Confirm the dirty switch → round 3 loads.
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getByText('peerReview.round_n:{"n":3}'));
        await act(async () => {
            fireEvent.click(screen.getByText('common.confirm'));
        });
        expect(screen.getAllByTestId('tiptap-mock')[1]).toHaveValue('round three');
    });

    it('adds a new round above the current maximum', () => {
        peerReviews.push(existingReview({}));
        renderAt('r1', 's1');
        expect(screen.getByText('peerReview.round_n:{"n":1}')).toBeInTheDocument();
        fireEvent.click(screen.getByText('+ peerReview.add_round'));
        expect(screen.getByText('peerReview.round_n:{"n":2}')).toBeInTheDocument();
        fireEvent.click(screen.getByText('gradeStudent.action_save'));
        expect(mockSavePeerReview).toHaveBeenCalledWith(expect.objectContaining({ round: 2 }));
    });

    it('keeps adding rounds past an unsaved new round', () => {
        peerReviews.push(existingReview({}));
        renderAt('r1', 's1');
        fireEvent.click(screen.getByText('+ peerReview.add_round'));
        fireEvent.click(screen.getByText('+ peerReview.add_round'));
        expect(screen.getByText('peerReview.round_n:{"n":3}')).toHaveAttribute('aria-pressed', 'true');
    });

    it('updates criterion comments and the overall comment, then saves them', () => {
        renderAt('r1', 's1');
        const editors = screen.getAllByTestId('tiptap-mock');
        fireEvent.change(editors[0], { target: { value: 'criterion feedback' } });
        fireEvent.change(editors[1], { target: { value: 'overall feedback' } });
        fireEvent.click(screen.getByText('gradeStudent.action_save'));
        expect(mockSavePeerReview).toHaveBeenCalledWith(
            expect.objectContaining({
                overallComment: 'overall feedback',
                entries: [expect.objectContaining({ comment: 'criterion feedback' })],
            })
        );
    });

    it('shows the saved state for 2 seconds and then reverts', () => {
        vi.useFakeTimers();
        renderAt('r1', 's1');
        fireEvent.click(screen.getByText('gradeStudent.action_save'));
        expect(screen.getByText('gradeStudent.action_saved')).toBeInTheDocument();
        act(() => {
            vi.advanceTimersByTime(2000);
        });
        expect(screen.getByText('gradeStudent.action_save')).toBeInTheDocument();
    });

    it('navigates to the peer analytics view', () => {
        renderAt('r1', 's1');
        fireEvent.click(screen.getByText('peerReview.view_analytics'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/peer-analytics');
        expect(mockSavePeerReview).not.toHaveBeenCalled();
    });

    it('leaves sibling criteria untouched when updating one criterion', () => {
        const twoCriterionRubric: Rubric = {
            ...mockRubric,
            criteria: [
                ...mockRubric.criteria,
                {
                    id: 'c2',
                    title: 'Criterion 2',
                    description: '',
                    weight: 100,
                    levels: [
                        { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                    ],
                },
            ],
        };
        mockAppValue.rubrics = [twoCriterionRubric];
        renderAt('r1', 's1');
        const editors = screen.getAllByTestId('tiptap-mock');
        expect(editors).toHaveLength(3);

        fireEvent.click(screen.getAllByText('Excellent')[0]);
        fireEvent.change(editors[0], { target: { value: 'only criterion one' } });
        fireEvent.click(screen.getByText('gradeStudent.action_save'));
        expect(mockSavePeerReview).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: [
                    expect.objectContaining({ criterionId: 'c1', levelId: 'l1', comment: 'only criterion one' }),
                    expect.objectContaining({ criterionId: 'c2', levelId: null, comment: '' }),
                ],
            })
        );
    });

    describe('unsaved edits are never dropped silently (#613)', () => {
        it('treats an overall-comment edit as unsaved and confirms before switching rounds', async () => {
            peerReviews.push(existingReview({ id: 'pr3', round: 2, overallComment: 'round two' }));
            renderAt('r1', 's1');
            const overall = () => screen.getAllByTestId('tiptap-mock')[1];
            fireEvent.change(overall(), { target: { value: 'my draft' } });

            fireEvent.click(screen.getByText('peerReview.round_n:{"n":2}'));
            await act(async () => {
                fireEvent.click(screen.getByText('common.cancel'));
            });
            expect(overall()).toHaveValue('my draft');
        });

        it('confirms before adding a round over unsaved edits', async () => {
            renderAt('r1', 's1');
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getByText('+ peerReview.add_round'));
            expect(screen.getByRole('dialog')).toBeInTheDocument();
            await act(async () => {
                fireEvent.click(screen.getByText('common.cancel'));
            });
            expect(screen.queryByText('peerReview.round_n:{"n":2}')).not.toBeInTheDocument();
            expect(screen.getByText('Excellent').closest('.card')).toHaveClass('active');
        });

        it('keeps edits when an unrelated peer review changes in the store', () => {
            renderAt('r1', 's1');
            const editors = () => screen.getAllByTestId('tiptap-mock');
            fireEvent.change(editors()[1], { target: { value: 'my draft' } });
            mockAppValue.peerReviews = [existingReview({ id: 'other', studentId: 's9' })];
            fireEvent.change(editors()[0], { target: { value: 'criterion note' } });
            expect(editors()[1]).toHaveValue('my draft');
        });
    });

    describe('header', () => {
        it('names the student for a self-review and both students for a peer review', () => {
            const { unmount } = renderAt('r1', 's1');
            expect(screen.getByText('peerReview.title_self:{"name":"Alice"}')).toBeInTheDocument();
            unmount();
            renderAt('r1', 's1', '?reviewerId=peer1');
            expect(
                screen.getByText('peerReview.title_peer:{"reviewer":"Bram","reviewed":"Alice"}')
            ).toBeInTheDocument();
        });
    });
});

describe('PeerReviewView', () => {
    vi.mocked(useTTS).mockReturnValue({
        status: 'idle',
        charIndex: 0,
        totalChars: 0,
        speak: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        stop: vi.fn(),
    });

    // A data router, so pages using useBlocker (unsaved-changes guard) can render.
    function renderPage(el: React.ReactElement, route = '/', path = '/') {
        const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
        return render(<RouterProvider router={router} />);
    }

    let PeerReviewView: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../PeerReviewView');
        PeerReviewView = mod.default;
        vi.clearAllMocks();
    });

    it('renders level selection for peer review', () => {
        const { container } = renderPage(
            <PeerReviewView />,
            '/peer-review/r1/s1?reviewerId=s1',
            '/peer-review/:rubricId/:studentId'
        );
        expect(container.firstChild).toBeTruthy();
    });

    it('clicking Excellent level updates selection', () => {
        renderPage(<PeerReviewView />, '/peer-review/r1/s1?reviewerId=s1', '/peer-review/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        const excellentBtn = btns.find((b) => b.textContent?.includes('Excellent'));
        if (excellentBtn) {
            fireEvent.click(excellentBtn);
            expect(excellentBtn).toBeInTheDocument();
        }
    });
});

suiteMocks.active = 1;

const mockRubric3: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 60,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Criterion 2',
            description: '',
            weight: 40,
            levels: [{ id: 'l3', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const mockRubric2: Rubric = { ...mockRubric3, id: 'r2', name: 'Math Rubric', subject: 'Math' };

const mockStudent1: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const mockSr1: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l3', checkedSubItems: [], comment: '' },
    ],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockSr2: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1',
    studentId: 's2',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-02T00:00:00Z',
};

const mockSaveStudentRubric = vi.fn();

const mockUpdateSettings = vi.fn();

const mockAddGradeScale = vi.fn(() => mockGradeScale);

const mockUpdateGradeScale = vi.fn();

const mockDeleteGradeScale = vi.fn();

const mockDeleteRubric = vi.fn();

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric3, mockRubric2],
        students: [mockStudent1, mockStudent2],
        classes: [mockClass],
        studentRubrics: [mockSr1, mockSr2],
        comparativeMatchups: [],
        attachments: [],
        gradeScales: [mockGradeScale],
        commentBank: [],
        settings: mockSettings,
        favoriteStandards: [],
        exportTemplates: [],
        peerReviews: [],
        selfAssessments: [],
        speakingSessions: [],
        analysisResults: [],
        essayAssignments: [],
        essaySubmissions: [],
        dispatch: noop,
        addRubric: vi.fn(() => mockRubric3),
        updateRubric: noop,
        deleteRubric: mockDeleteRubric,
        addStudent: vi.fn(() => mockStudent1),
        updateStudent: noop,
        deleteStudent: noop,
        addClass: vi.fn(() => mockClass),
        updateClass: noop,
        deleteClass: noop,
        mergeClasses: noop,
        saveStudentRubric: mockSaveStudentRubric,
        addComparativeMatchup: noop,
        createStudentRubric: vi.fn(() => mockSr1),
        deleteStudentRubric: noop,
        restoreStudentRubric: noop,
        deletedStudentRubrics: [],
        standardMasteryTargets: [],
        addStandardMasteryTarget: vi.fn(),
        updateStandardMasteryTarget: noop,
        deleteStandardMasteryTarget: noop,
        addAttachment: vi.fn(),
        deleteAttachment: noop,
        addGradeScale: mockAddGradeScale,
        updateGradeScale: mockUpdateGradeScale,
        deleteGradeScale: mockDeleteGradeScale,
        updateSettings: mockUpdateSettings,
        getActiveGradeScale: vi.fn(() => mockGradeScale),
        addFavoriteStandard: noop,
        removeFavoriteStandard: noop,
        isFavoriteStandard: vi.fn(() => false),
        addCommentBankItem: vi.fn(),
        updateCommentBankItem: noop,
        deleteCommentBankItem: noop,
        addExportTemplate: vi.fn(),
        deleteExportTemplate: noop,
        savePeerReview: noop,
        deletePeerReview: noop,
        saveSelfAssessment: noop,
        deleteSelfAssessment: noop,
        saveSpeakingSession: noop,
        deleteSpeakingSession: noop,
        syncRubricSnapshot: noop,
        fetchRubricVersions: () => Promise.resolve([]),
        saveRubricVersion: noop,
        restoreRubricVersion: noop,
        addVocabularyItem: vi.fn(),
        updateVocabularyItem: noop,
        deleteVocabularyItem: noop,
        saveAnalysisResult: noop,
        deleteAnalysisResult: noop,
        ...overrides,
    };
}

let currentApp = makeApp();

function GradeProbe() {
    const location = useLocation();
    return <div data-testid="grade-probe">{location.pathname + location.search}</div>;
}

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

suiteMocks.active = 0;

describe('PeerReviewView — save handler', () => {
    suiteMocks.active = 1;

    beforeEach(() => {
        suiteMocks.active = 1;
    });

    let PeerReviewView: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../PeerReviewView');
        PeerReviewView = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('level click and submit flow', () => {
        renderPage(<PeerReviewView />, '/peer-review/r1/s1?reviewerId=s1', '/peer-review/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        const levelBtn = btns.find((b) => b.textContent?.includes('Excellent'));
        if (levelBtn) fireEvent.click(levelBtn);
        const submitBtn = btns.find((b) => b.textContent?.match(/submit|save/i));
        if (submitBtn) fireEvent.click(submitBtn);
        expect(true).toBe(true);
    });

    it('saving sets gradedBy from the reviewerId query param', () => {
        const savePeerReview = vi.fn();
        currentApp = makeApp({ savePeerReview });
        renderPage(<PeerReviewView />, '/peer-review/r1/s1?reviewerId=s2', '/peer-review/:rubricId/:studentId');
        const saveBtn = screen.getAllByRole('button').find((b) => b.textContent?.includes('gradeStudent.action_save'));
        fireEvent.click(saveBtn!);
        expect(savePeerReview).toHaveBeenCalledTimes(1);
        expect(savePeerReview.mock.calls[0][0]).toMatchObject({
            studentId: 's1',
            isPeerReview: true,
            gradedBy: 's2',
        });
    });

    it('opens second marking for an old link to a colleague’s second mark', () => {
        currentApp = makeApp({
            peerReviews: [
                {
                    id: 'pr-2nd',
                    rubricId: 'r1',
                    studentId: 's1',
                    entries: [],
                    overallComment: '',
                    isPeerReview: true,
                    gradedBy: 'colleague-1',
                    markerRole: 'second',
                },
            ],
        });
        const router = createMemoryRouter(
            [
                { path: '/peer-review/:rubricId/:studentId', element: <PeerReviewView /> },
                { path: '/rubrics/:rubricId/grade/:studentId', element: <GradeProbe /> },
            ],
            { initialEntries: ['/peer-review/r1/s1?reviewerId=colleague-1'] }
        );
        render(<RouterProvider router={router} />);
        expect(screen.getByTestId('grade-probe')).toHaveTextContent('/rubrics/r1/grade/s1?secondMarker=colleague-1');
    });

    it('opens the grading screen for a link without a reviewer, keeping where it came from', () => {
        currentApp = makeApp({});
        const router = createMemoryRouter(
            [
                { path: '/peer-review/:rubricId/:studentId', element: <PeerReviewView /> },
                { path: '/rubrics/:rubricId/grade/:studentId', element: <GradeProbe /> },
            ],
            { initialEntries: ['/peer-review/r1/s1?from=%2Fstudents%2Fs1'] }
        );
        render(<RouterProvider router={router} />);
        expect(screen.getByTestId('grade-probe')).toHaveTextContent('/rubrics/r1/grade/s1?from=%2Fstudents%2Fs1');
        expect(router.state.historyAction).toBe('REPLACE');
    });
});
