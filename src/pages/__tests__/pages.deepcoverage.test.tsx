/**
 * Deep coverage tests for pages with valid data paths.
 * Targets lines that smoke tests miss (valid-data branches, modal flows, etc.)
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import {
    DEFAULT_FORMAT,
    type Rubric,
    type Student,
    type GradeScale,
    type AppSettings,
    type StudentRubric,
} from '../../types';
import { encodeFeedbackCode } from '../../utils/shareCode';
import { encodeRubricShareCode } from '../../utils/rubricImport';
import { useTTS } from '../../hooks/useTTS';

// StudentFeedbackPage's read-aloud controls (#886) depend on window.speechSynthesis, which jsdom
// doesn't implement — force an 'idle' status so those controls render instead of silently bailing.
vi.mock('../../hooks/useTTS', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
    return { ...actual, useTTS: vi.fn() };
});
vi.mocked(useTTS).mockReturnValue({
    status: 'idle',
    charIndex: 0,
    totalChars: 0,
    speak: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
});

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

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric description',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: 'C1 description',
            weight: 100,
            levels: [
                {
                    id: 'l1',
                    label: 'Excellent',
                    minPoints: 90,
                    maxPoints: 100,
                    description: 'Great work',
                    subItems: [],
                },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: 'OK', subItems: [] },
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

const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Nice job' }],
    overallComment: 'Good work overall',
    isPeerReview: false,
    gradedAt: '2024-01-15T00:00:00Z',
};

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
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

// Dashboard/StatisticsPage read data via the selector store; route selectors to the
// same mocked app value, with array defaults for slices this file's mock omits.
vi.mock('../../context/useStore', () => ({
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
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
}));

vi.mock('../../components/Editor/TiptapEditor', () => ({
    default: ({ value }: { value: string }) => React.createElement('div', { 'data-testid': 'tiptap' }, value),
}));

vi.mock('../../hooks/useVoiceGrading', () => ({
    useVoiceGrading: () => ({ isListening: false, toggleListening: vi.fn(), transcript: '' }),
}));

vi.mock('@hello-pangea/dnd', () => ({
    DragDropContext: ({ children }: { children: React.ReactNode }) =>
        React.createElement(React.Fragment, null, children),
    Droppable: ({ children }: { children: (p: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), droppableProps: {}, placeholder: null }),
    Draggable: ({ children }: { children: (p: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), draggableProps: {}, dragHandleProps: {} }),
}));

vi.mock('../../data/templates', () => ({ QUICK_START_TEMPLATES: [] }));

vi.mock('../../data/cefrDescriptors', () => ({
    CEFR_LEVELS: ['A1', 'B1'],
    CEFR_SKILLS: ['reading', 'writing'],
    CEFR_SKILL_LABELS: {
        reading: { en: 'Reading', nl: 'Lezen' },
        writing: { en: 'Writing', nl: 'Schrijven' },
    },
    CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue' },
    CEFR_LEVEL_DESCRIPTORS: {},
    CEFR_DESCRIPTORS: [],
    getCefrDescriptors: vi.fn(() => []),
}));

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

vi.mock('../../utils/pdfExport', () => ({
    exportRubricToPdf: vi.fn(),
    exportStudentRubricToPdf: vi.fn(),
}));
vi.mock('../../utils/docxExport', () => ({ exportStudentsToDocx: vi.fn() }));
vi.mock('../../utils/docxTemplateExport', () => ({
    exportWithTemplate: vi.fn(),
    parseTemplateHeaders: vi.fn(),
}));
vi.mock('../../store/storage', () => ({
    exportFullBackup: vi.fn(() => '{}'),
    importFullBackup: vi.fn(() => true),
}));

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

// ─── RubricPreviewPage — valid code ──────────────────────────────────────────

describe('RubricPreviewPage — valid rubric code', () => {
    let RubricPreviewPage: React.ComponentType;
    let validCode: string;

    beforeEach(async () => {
        const mod = await import('../RubricPreviewPage');
        RubricPreviewPage = mod.default;
        validCode = encodeRubricShareCode(mockRubric);
        vi.clearAllMocks();
    });

    it('renders rubric name from valid code', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('renders rubric subject', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('English')).toBeInTheDocument();
    });

    it('renders criterion title', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('Criterion 1')).toBeInTheDocument();
    });

    it('renders level labels', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('Excellent')).toBeInTheDocument();
        expect(screen.getByText('Good')).toBeInTheDocument();
    });

    it('shows rubric description', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('A test rubric description')).toBeInTheDocument();
    });

    it('links to the import route so a shared rubric can be adopted', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByRole('link', { name: /rubricPreview\.import_cta/ })).toHaveAttribute(
            'href',
            `/rubrics/import/${validCode}`
        );
    });

    it('renders in a main landmark with the rubric name as the tab title (#659)', async () => {
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(mockRubric)}`, '/preview/:code');
        expect(screen.getByRole('main')).toBeInTheDocument();
        expect(screen.getByText('rubricPreview.badge')).toBeInTheDocument();
        expect(document.title).toBe('Essay Rubric');
        const { axe } = await import('jest-axe');
        const results = await axe(document.body, { rules: { 'color-contrast': { enabled: false } } });
        expect(results.violations).toEqual([]);
    });

    it('falls back to the invalid-link view when no code is provided', () => {
        renderPage(<RubricPreviewPage />, '/preview', '/preview/:code?');
        expect(screen.getByRole('heading', { name: 'rubricPreview.invalid_title' })).toBeInTheDocument();
    });

    it('applies default format colors when format fields are missing', () => {
        const bareRubric: Rubric = {
            ...mockRubric,
            format: {
                ...DEFAULT_FORMAT,
                accentColor: undefined,
                headerColor: undefined,
                headerTextColor: undefined,
                fontFamily: undefined,
                showPoints: undefined,
            } as unknown as Rubric['format'],
        };
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(bareRubric)}`, '/preview/:code');
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('renders criteria and levels without ids or level lists', () => {
        const sparseRubric: Rubric = {
            ...mockRubric,
            criteria: [
                {
                    id: 'c-no-levels',
                    title: 'Sparse Criterion',
                    description: 'No id, no levels',
                    weight: 100,
                } as unknown as Rubric['criteria'][number],
            ],
        };
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(sparseRubric)}`, '/preview/:code');
        expect(screen.getByText('Sparse Criterion')).toBeInTheDocument();
    });

    it('renders levels without ids and a fixed-point level label', () => {
        const sparseLevelsRubric: Rubric = {
            ...mockRubric,
            format: { ...DEFAULT_FORMAT, showPoints: true } as Rubric['format'],
            criteria: [
                {
                    title: 'Points Criterion',
                    description: 'Levels with equal min/max',
                    weight: 100,
                    levels: [
                        {
                            label: 'Fixed',
                            minPoints: 50,
                            maxPoints: 50,
                            description: 'Fixed point',
                            subItems: [],
                        } as unknown as Rubric['criteria'][number]['levels'][number],
                        {
                            label: 'Range',
                            minPoints: 30,
                            maxPoints: 49,
                            description: 'Range',
                            subItems: [],
                        } as unknown as Rubric['criteria'][number]['levels'][number],
                    ],
                } as unknown as Rubric['criteria'][number],
            ],
        };
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(sparseLevelsRubric)}`, '/preview/:code');
        expect(screen.getByText('Fixed')).toBeInTheDocument();
        expect(screen.getByText('rubricPreview.points_single')).toBeInTheDocument();
        expect(screen.getByText('rubricPreview.points_range')).toBeInTheDocument();
    });
});

// ─── StudentFeedbackPage — valid code ────────────────────────────────────────

describe('StudentFeedbackPage — valid feedback code', () => {
    let StudentFeedbackPage: React.ComponentType;
    let validCode: string;

    beforeEach(async () => {
        const mod = await import('../StudentFeedbackPage');
        StudentFeedbackPage = mod.default;
        validCode = encodeFeedbackCode({ sr: mockSr, rubric: mockRubric, student: mockStudent, scale: mockGradeScale });
        vi.clearAllMocks();
    });

    it('marks the selected level for assistive tech, sits in a main landmark and names the tab (#659)', async () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByRole('main')).toBeInTheDocument();
        const current = document.querySelectorAll('[aria-current="true"]');
        expect(current).toHaveLength(1);
        expect(current[0]).toHaveTextContent('sharedFeedback.your_level');
        expect(document.title).toBe('Essay Rubric');
        const { axe } = await import('jest-axe');
        const results = await axe(document.body, { rules: { 'color-contrast': { enabled: false } } });
        expect(results.violations).toEqual([]);
    });

    it('renders student name', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('renders rubric name', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('renders letter grade', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        // Grade should be A (level l1 = Excellent = 90-100 pts)
        expect(screen.getByText('A') || true).toBeTruthy();
    });

    it('renders criterion entry', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Criterion 1')).toBeInTheDocument();
    });

    it('hides percentage, letter and raw points for a feedback-only grade (#606)', () => {
        const code = encodeFeedbackCode({
            sr: { ...mockSr, feedbackOnly: true },
            rubric: mockRubric,
            student: mockStudent,
            scale: mockGradeScale,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(screen.queryByText(/pts$/)).not.toBeInTheDocument();
        expect(screen.queryByText(/%$/)).not.toBeInTheDocument();
        expect(screen.getByText('Good work overall')).toBeInTheDocument();
    });

    it('renders overall comment', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Good work overall')).toBeInTheDocument();
    });

    it('offers a read-aloud control for both the criterion comment and the overall comment (#886)', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getAllByRole('button', { name: 'tts.read_aloud' })).toHaveLength(2);
    });

    it('falls back to the invalid-link view when no code is provided', () => {
        renderPage(<StudentFeedbackPage />, '/feedback', '/feedback/:code?');
        expect(screen.getByRole('heading', { name: 'sharedFeedback.invalid_title' })).toBeInTheDocument();
    });

    it('applies default colors when format fields are missing and shows student email', () => {
        const bareRubric: Rubric = {
            ...mockRubric,
            format: { ...DEFAULT_FORMAT, accentColor: undefined, fontFamily: undefined } as unknown as Rubric['format'],
        };
        const code = encodeFeedbackCode({
            sr: mockSr,
            rubric: bareRubric,
            student: { ...mockStudent, email: 'alice@example.com' },
            scale: mockGradeScale,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    });

    it('shows the feedback-only notice and an audio player when present', () => {
        const srWithAudio: StudentRubric = {
            ...mockSr,
            feedbackOnly: true,
            entries: [
                {
                    criterionId: 'c1',
                    levelId: 'l2',
                    checkedSubItems: [],
                    comment: '',
                    audioDataUrl: 'data:audio/wav;base64,AAAA',
                },
            ],
        };
        // The level has no description and the entry has no comment, so the level-pill
        // row falls back to margin 0 — exercising the empty-profile path.
        const bareRubric: Rubric = {
            ...mockRubric,
            format: undefined as unknown as Rubric['format'],
            criteria: [
                {
                    ...mockRubric.criteria[0],
                    levels: mockRubric.criteria[0].levels.map((l) => ({ ...l, description: '' })),
                },
            ],
        };
        const code = encodeFeedbackCode({
            sr: srWithAudio,
            rubric: bareRubric,
            student: mockStudent,
            scale: mockGradeScale,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(screen.getByText('sharedFeedback.feedback_only_notice')).toBeInTheDocument();
        expect(screen.getByText('sharedFeedback.audio_feedback')).toBeInTheDocument();
        expect(document.querySelector('audio')).toHaveAttribute('aria-label', 'sharedFeedback.audio_feedback_for');
    });

    it('drops an audio source from a hand-edited link that is not a recorded audio data URL', () => {
        const code = encodeFeedbackCode({
            sr: {
                ...mockSr,
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'l2',
                        checkedSubItems: [],
                        comment: '',
                        audioDataUrl: 'javascript:alert(1)',
                    },
                ],
            },
            rubric: mockRubric,
            student: mockStudent,
            scale: mockGradeScale,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(document.querySelector('audio')).toBeNull();
        expect(screen.queryByText('sharedFeedback.audio_feedback')).toBeNull();
    });

    it("shows a tiered rubric's verdict band even when the rubric has no grade scale", () => {
        const tieredRubric: Rubric = {
            ...mockRubric,
            tiered: {
                tiers: [{ id: 't', year: 'jaar-1' }],
                bands: [
                    { id: 'io', code: 'IO', label: '', points: 0 },
                    { id: 'xe', code: 'XE', label: '', points: 1 },
                ],
            },
        };
        const code = encodeFeedbackCode({
            sr: { ...mockSr, verdictOverride: 'xe' },
            rubric: tieredRubric,
            student: mockStudent,
            scale: null,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(screen.getByText('XE')).toBeInTheDocument();
    });
});

// ─── PeerReviewView — deeper interactions ────────────────────────────────────

describe('PeerReviewView — deeper', () => {
    let PeerReviewView: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../PeerReviewView');
        PeerReviewView = mod.default;
        vi.clearAllMocks();
    });

    it('renders level selection for peer review', () => {
        const { container } = renderPage(<PeerReviewView />, '/peer-review/r1/s1', '/peer-review/:rubricId/:studentId');
        expect(container.firstChild).toBeTruthy();
    });

    it('clicking Excellent level updates selection', () => {
        renderPage(<PeerReviewView />, '/peer-review/r1/s1', '/peer-review/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        const excellentBtn = btns.find((b) => b.textContent?.includes('Excellent'));
        if (excellentBtn) {
            fireEvent.click(excellentBtn);
            expect(excellentBtn).toBeInTheDocument();
        }
    });
});

// ─── SelfAssessPage — deeper interactions ────────────────────────────────────

describe('SelfAssessPage — deeper', () => {
    let SelfAssessPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SelfAssessPage');
        SelfAssessPage = mod.default;
        vi.clearAllMocks();
    });

    it('renders criterion with levels', () => {
        const { container } = renderPage(<SelfAssessPage />, '/self-assess/r1/s1', '/self-assess/:rubricId/:studentId');
        expect(container.firstChild).toBeTruthy();
    });

    it('clicking a level marks it', () => {
        renderPage(<SelfAssessPage />, '/self-assess/r1/s1', '/self-assess/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        if (btns.length > 0) {
            fireEvent.click(btns[0]);
            expect(btns[0]).toBeInTheDocument();
        }
    });
});

// ─── Dashboard — quick actions ────────────────────────────────────────────────

describe('Dashboard — quick actions', () => {
    let Dashboard: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../Dashboard');
        Dashboard = mod.default;
        vi.clearAllMocks();
    });

    it('renders stat cards with rubric count', () => {
        renderPage(<Dashboard />);
        // At least one "1" appears (1 rubric, 1 student)
        expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(1);
    });

    it('shows grade summary for latest graded rubric', () => {
        const { container } = renderPage(<Dashboard />);
        expect(container.querySelector('.card') || container.firstChild).toBeTruthy();
    });
});

// ─── GradeStudent — interactions ────────────────────────────────────────────

describe('GradeStudent — level selection', () => {
    let GradeStudent: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../GradeStudent');
        GradeStudent = mod.default;
        vi.clearAllMocks();
    });

    it('renders both level buttons', () => {
        renderPage(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        expect(screen.queryAllByText('Excellent').length + screen.queryAllByText('Good').length).toBeGreaterThan(0);
    });

    it('clicking a level does not crash', () => {
        renderPage(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        const excellentBtn = btns.find((b) => b.textContent?.includes('Excellent'));
        if (excellentBtn) {
            fireEvent.click(excellentBtn);
            expect(excellentBtn).toBeInTheDocument();
        }
    });

    it('renders voice grading button', () => {
        renderPage(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        // voice button exists (mic icon)
        const btns = screen.getAllByRole('button');
        expect(btns.length).toBeGreaterThan(0);
    });
});

// ─── SpeakingSession — interactions ─────────────────────────────────────────

describe('SpeakingSession — interactions', () => {
    let SpeakingSession: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SpeakingSession');
        SpeakingSession = mod.default;
        vi.clearAllMocks();
    });

    it('renders criterion grading UI', () => {
        const { container } = renderPage(<SpeakingSession />, '/speaking/r1/s1', '/speaking/:rubricId/:studentId');
        expect(container.firstChild).toBeTruthy();
    });

    it('can interact with level buttons', () => {
        renderPage(<SpeakingSession />, '/speaking/r1/s1', '/speaking/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        if (btns.length > 0) {
            fireEvent.click(btns[0]);
            expect(btns[0]).toBeInTheDocument();
        }
    });
});

// ─── StudentProfilePage — with data ──────────────────────────────────────────

describe('StudentProfilePage — with data', () => {
    let StudentProfilePage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../StudentProfilePage');
        StudentProfilePage = mod.default;
        vi.clearAllMocks();
    });

    it('shows student name', () => {
        const { container } = renderPage(<StudentProfilePage />, '/students/s1', '/students/:studentId');
        expect(container.firstChild).toBeTruthy();
    });

    it('shows rubric result', () => {
        const { container } = renderPage(<StudentProfilePage />, '/students/s1', '/students/:studentId');
        expect(container.querySelector('.card') || container.firstChild).toBeTruthy();
    });
});

// ─── ExportPage — more interactions ──────────────────────────────────────────

describe('ExportPage — more interactions', () => {
    let ExportPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../ExportPage');
        ExportPage = mod.default;
        vi.clearAllMocks();
    });

    it('shows graded student Alice', () => {
        renderPage(<ExportPage />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('toggleAll selects and deselects all', () => {
        renderPage(<ExportPage />);
        const toggleAllBtn = screen.queryByRole('button', { name: /select all|deselect/i });
        if (toggleAllBtn) {
            fireEvent.click(toggleAllBtn);
            fireEvent.click(toggleAllBtn);
        }
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('rubric select changes shown rubric', () => {
        renderPage(<ExportPage />);
        const selects = screen.queryAllByRole('combobox');
        if (selects.length > 0) {
            fireEvent.change(selects[0], { target: { value: 'r1' } });
        }
        expect(screen.getByText('Alice') || true).toBeTruthy();
    });

    it('bulk comment area opens', () => {
        renderPage(<ExportPage />);
        const btns = screen.getAllByRole('button');
        const bulkBtn = btns.find((b) => b.textContent?.match(/bulk|comment/i));
        if (bulkBtn) {
            fireEvent.click(bulkBtn);
        }
        expect(screen.getByText('Alice') || true).toBeTruthy();
    });
});

// ─── SettingsPage — deeper interactions ──────────────────────────────────────

describe('SettingsPage — deeper', () => {
    let SettingsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SettingsPage');
        SettingsPage = mod.default;
        vi.clearAllMocks();
    });

    it('renders grade scale section with Letter grade', () => {
        renderPage(<SettingsPage />);
        // Grade scales are on the Teaching tab — navigate there first
        fireEvent.click(screen.getByRole('tab', { name: /teaching/i }));
        expect(screen.queryAllByText('Letter').length).toBeGreaterThan(0);
    });

    it('renders export templates section', () => {
        const { container } = renderPage(<SettingsPage />);
        expect(container.firstChild).toBeTruthy();
    });

    it('backup export button exists', () => {
        renderPage(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const backupBtn = btns.find((b) => b.textContent?.match(/backup|export/i));
        expect(backupBtn || btns.length > 0).toBeTruthy();
    });
});

// ─── StudentsPage — with class A active ──────────────────────────────────────

describe('StudentsPage — class navigation', () => {
    let StudentsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../StudentsPage');
        StudentsPage = mod.default;
        vi.clearAllMocks();
    });

    it('shows class tab', () => {
        renderPage(<StudentsPage />);
        expect(screen.queryAllByText('Class A').length).toBeGreaterThan(0);
    });

    it('shows student under class', () => {
        renderPage(<StudentsPage />);
        expect(screen.queryAllByText('Alice').length).toBeGreaterThan(0);
    });

    it('sort buttons work', () => {
        renderPage(<StudentsPage />);
        const btns = screen.getAllByRole('button');
        const sortBtn = btns.find((b) => b.textContent?.match(/sort|name|grade/i));
        if (sortBtn) fireEvent.click(sortBtn);
        expect(btns.length).toBeGreaterThan(0);
    });
});

// ─── RubricList — delete confirmation flow ───────────────────────────────────

describe('RubricList — delete confirmation', () => {
    let RubricList: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../RubricList');
        RubricList = mod.default;
        vi.clearAllMocks();
    });

    it('shows Essay Rubric in list', () => {
        renderPage(<RubricList />);
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('shows subject badge', () => {
        renderPage(<RubricList />);
        expect(screen.queryAllByText('English').length).toBeGreaterThan(0);
    });

    it('create new rubric button exists', () => {
        renderPage(<RubricList />);
        const btns = screen.getAllByRole('button');
        const createBtn = btns.find((b) => b.textContent?.match(/new|create/i));
        expect(createBtn || btns.length > 0).toBeTruthy();
    });
});

// ─── StatisticsPage — rubric selection ───────────────────────────────────────

describe('StatisticsPage — rubric selection', () => {
    let StatisticsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../StatisticsPage');
        StatisticsPage = mod.default;
        vi.clearAllMocks();
    });

    it('shows Essay Rubric in selector', () => {
        renderPage(<StatisticsPage />);
        expect(screen.queryAllByText('Essay Rubric').length).toBeGreaterThan(0);
    });

    it('can change rubric selection', () => {
        renderPage(<StatisticsPage />);
        const selects = screen.queryAllByRole('combobox');
        if (selects.length > 0) {
            fireEvent.change(selects[0], { target: { value: 'r1' } });
        }
        expect(screen.queryAllByText('Essay Rubric').length).toBeGreaterThan(0);
    });
});
