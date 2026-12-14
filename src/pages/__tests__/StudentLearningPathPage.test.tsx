import { screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, Class, Student } from '../../types';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockClasses: Class[] = [{ id: 'c1', name: 'Class A' }];
const mockStudents: Student[] = [{ id: 's1', name: 'Alice', classId: 'c1' }];

const mockNavigate = vi.fn();
let routeParams: Record<string, string | undefined> = { id: 's1' };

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

const {
    aggr,
    mockNavigate: mockNavigate2,
    routeParams: routeParams2,
    langState,
} = vi.hoisted(() => ({
    aggr: {
        overview: null as unknown,
        recommendations: [] as unknown[],
        criterionFlags: [] as unknown[],
        cefrSkillFlags: [] as unknown[],
        grammarRecommendations: [] as unknown[],
    },
    mockNavigate: vi.fn(),
    routeParams: { id: 's1' },
    langState: { value: 'en' },
}));

const mockState = vi.hoisted(() => ({
    students: [{ id: 's1', name: 'Alice', classId: 'c1' }],
    classes: [{ id: 'c1', name: 'Class A' }],
    rubrics: [] as unknown[],
    studentRubrics: [] as unknown[],
    selfAssessments: [],
    analysisResults: [],
    tests: [] as unknown[],
    studentTests: [],
    flashcardDecks: [] as unknown[],
}));

vi.mock('react-router-dom', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate, useParams: () => routeParams };
        },
        async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate2, useParams: () => routeParams2 };
        }
    )
);

const makeAppContextMock = () => ({
    students: mockStudents,
    classes: mockClasses,
    rubrics: [],
    studentRubrics: [],
    selfAssessments: [],
    analysisResults: [],
    settings: mockSettings,
    tests: [],
    studentTests: [],
    flashcardDecks: [],
});
vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useRoster: () => makeAppContextMock(),
            useStudents: () => makeAppContextMock(),
            useClasses: () => makeAppContextMock(),
            useGrading: () => makeAppContextMock(),
            useAuthoring: () => makeAppContextMock(),
            useAssessment: () => makeAppContextMock(),
            useEssays: () => makeAppContextMock(),
            useFlashcards: () => makeAppContextMock(),
            useSettings: () => makeAppContextMock(),
            usePlatform: () => makeAppContextMock(),
        }),
        () => ({
            useRoster: () => ({}),
            useStudents: () => ({ students: mockState.students }),
            useClasses: () => ({ classes: mockState.classes }),
            useGrading: () => ({ studentRubrics: mockState.studentRubrics }),
            useAuthoring: () => ({ rubrics: mockState.rubrics }),
            useAssessment: () => ({
                selfAssessments: mockState.selfAssessments,
                analysisResults: mockState.analysisResults,
                tests: mockState.tests,
                studentTests: mockState.studentTests,
                peerReviews: [],
            }),
            useEssays: () => ({ messages: [], notificationDismissals: [] }),
            useFlashcards: () => ({ flashcardDecks: mockState.flashcardDecks }),
            useSettings: () => ({ settings: mockSettings2 }),
            usePlatform: () => ({}),
        })
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) => selector(makeAppContextMock() as never),
            useStoreActions: () => makeAppContextMock(),
        }),
        () => ({
            useStoreSelector: (selector: (state: Record<string, unknown>) => unknown) =>
                selector({
                    students: mockState.students,
                    classes: mockState.classes,
                    rubrics: mockState.rubrics,
                    studentRubrics: mockState.studentRubrics,
                    selfAssessments: mockState.selfAssessments,
                    analysisResults: mockState.analysisResults,
                    tests: mockState.tests,
                    studentTests: mockState.studentTests,
                    flashcardDecks: mockState.flashcardDecks,
                    settings: mockSettings2,
                }),
        })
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
                i18n: { language: langState.value },
            }),
        })
    )
);

vi.mock('../../utils/cefrStudentAggregator', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            getCefrStudentOverview: () => aggr.overview,
        })
    )
);

vi.mock('../../utils/learningPathAggregator', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            getLearningPathRecommendations: () => aggr.recommendations,
            buildCohortAverages: () => new Map(),
            getCriterionInterventionFlags: () => aggr.criterionFlags,
            getCefrSkillInterventionFlags: () => aggr.cefrSkillFlags,
            getGrammarRecommendations: () => aggr.grammarRecommendations,
        })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

describe('StudentLearningPathPage', () => {
    beforeEach(() => {
        routeParams = { id: 's1' };
        mockNavigate.mockClear();
    });

    it('shows the not-found state for an unknown student id', async () => {
        routeParams = { id: 'missing' };
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('learningPath.student_not_found')).toBeInTheDocument();
    });

    it('renders the path view for a known student with no data, showing empty states', async () => {
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getAllByText('Class A').length).toBeGreaterThan(0);
        // No graded work at all: the copy must not claim the student is merely not trailing.
        expect(screen.getByText('learningPath.recommendations_no_graded_work')).toBeInTheDocument();
        expect(screen.getByText('learningPath.interventions_empty')).toBeInTheDocument();
    });
});

const mockSettings2: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'light',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    showCambridgeLabels: true,
};

const overviewWithPlacement = {
    cells: [],
    cellMap: new Map(),
    standardSets: [],
    skillsWithRubricData: 0,
    overallConfidenceRate: 0,
    standardsCovered: 0,
    practiceCefrProgress: [],
    placement: { level: 'B1', testId: 'pt1', testName: 'Placement Test', assessedAt: '2026-01-05T10:00:00Z', path: [] },
};

describe('StudentLearningPathPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(() => {
        routeParams2.id = 's1';
        langState.value = 'en';
        mockNavigate2.mockClear();
        aggr.overview = null;
        aggr.recommendations = [];
        aggr.criterionFlags = [];
        aggr.cefrSkillFlags = [];
        aggr.grammarRecommendations = [];
        mockState.rubrics = [
            {
                id: 'r1',
                name: 'Essay Rubric',
                subject: 'Writing',
                description: '',
                criteria: [{ id: 'crit1', title: 'Grammar & Accuracy' }],
                gradeScaleId: 'gs1',
                format: 'analytic',
                attachmentIds: [],
                createdAt: '2026-01-01',
                updatedAt: '2026-01-01',
                totalMaxPoints: 100,
                scoringMode: 'weighted-percentage',
            },
            {
                id: 'r2',
                name: 'Reading Task',
                subject: 'Reading',
                description: '',
                criteria: [],
                gradeScaleId: 'gs1',
                format: 'analytic',
                attachmentIds: [],
                createdAt: '2026-01-01',
                updatedAt: '2026-01-01',
                totalMaxPoints: 100,
                scoringMode: 'weighted-percentage',
            },
        ];
        mockState.studentRubrics = [];
        mockState.tests = [{ id: 't1', name: 'Grammar Test' }];
        mockState.flashcardDecks = [{ id: 'd1', name: 'Grammar Deck' }];
    });

    it('navigates back from the not-found state', async () => {
        routeParams2.id = 'missing';
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        fireEvent.click(screen.getByText('learningPath.back_to_profile'));
        expect(mockNavigate2).toHaveBeenCalledWith('/students');
    });

    it('renders the placement card when the overview has a placement', async () => {
        aggr.overview = overviewWithPlacement;
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('cefrOverview.placement_badge')).toBeInTheDocument();
        expect(
            screen.getByText(
                (content) => content.startsWith('cefrOverview.placement_from:') && content.includes('Placement Test')
            )
        ).toBeInTheDocument();
    });

    it('renders a recommendation row with the English skill label and no suggested rubrics', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        aggr.recommendations = [
            {
                studentId: 's1',
                skill: 'reading',
                level: 'A2',
                studentScore: 40,
                cohortAverage: 70,
                gap: -30,
                suggestedRubricIds: [],
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('Reading')).toBeInTheDocument();
        expect(
            screen.getByText('learningPath.gap_summary:{"studentScore":"40","cohortAverage":"70"}')
        ).toBeInTheDocument();
        expect(screen.getByText('learningPath.no_suggested_rubrics')).toBeInTheDocument();
    });

    it('renders suggested rubric buttons and falls back for unknown skills/rubrics', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        aggr.recommendations = [
            {
                studentId: 's1',
                skill: 'bogus',
                level: 'A1',
                studentScore: 50,
                cohortAverage: 80,
                gap: -30,
                suggestedRubricIds: ['r2', 'rMissing'],
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('bogus')).toBeInTheDocument();
        const rubricBtn = screen.getByText('Reading Task');
        expect(rubricBtn).toBeInTheDocument();
        fireEvent.click(rubricBtn);
        expect(mockNavigate2).toHaveBeenCalledWith('/rubrics/r2');
    });

    it('renders grammar recommendations with deck/test links and navigates', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        aggr.grammarRecommendations = [
            {
                studentId: 's1',
                grammarItemId: 'gr-present-simple-affirmative',
                streakLength: 3,
                scores: [40, 50, 45],
                triggeredAt: '2026-02-01T10:00:00Z',
                suggestedGrammarDeckIds: ['d1', 'dMissing'],
                suggestedGrammarTestIds: ['t1', 'tMissing'],
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('grammar.suggested_decks:')).toBeInTheDocument();
        const deckBtn = screen.getByText('Grammar Deck');
        fireEvent.click(deckBtn);
        expect(mockNavigate2).toHaveBeenCalledWith('/flashcards/d1');
        const testBtn = screen.getByText('Grammar Test');
        fireEvent.click(testBtn);
        expect(mockNavigate2).toHaveBeenCalledWith('/tests/t1');
    });

    it('falls back to the raw id when the grammar item is unknown', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        aggr.grammarRecommendations = [
            {
                studentId: 's1',
                grammarItemId: 'bogus-item',
                streakLength: 2,
                scores: [30],
                triggeredAt: '2026-02-01T10:00:00Z',
                suggestedGrammarDeckIds: [],
                suggestedGrammarTestIds: [],
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('grammar.recommend_streak:{"count":2,"label":"bogus-item"}')).toBeInTheDocument();
    });

    it('uses Dutch labels for skills and grammar items when the language is Dutch', async () => {
        langState.value = 'nl-NL';
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        aggr.recommendations = [
            {
                studentId: 's1',
                skill: 'reading',
                level: 'A2',
                studentScore: 40,
                cohortAverage: 70,
                gap: -30,
                suggestedRubricIds: [],
            },
        ];
        aggr.grammarRecommendations = [
            {
                studentId: 's1',
                grammarItemId: 'gr-present-simple-affirmative',
                streakLength: 2,
                scores: [50],
                triggeredAt: '2026-02-01T10:00:00Z',
                suggestedGrammarDeckIds: [],
                suggestedGrammarTestIds: [],
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('Lezen')).toBeInTheDocument();
        expect(
            screen.getByText('grammar.recommend_streak:{"count":2,"label":"Bevestigend (I work, she works)"}')
        ).toBeInTheDocument();
    });

    it('renders criterion and cefrSkill intervention flags with labels and sorted scores', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        aggr.criterionFlags = [
            {
                kind: 'criterion',
                targetId: 'crit1',
                streakLength: 3,
                scores: [50, 55, 40],
                triggeredAt: '2026-03-01T10:00:00Z',
            },
        ];
        aggr.cefrSkillFlags = [
            {
                kind: 'cefrSkill',
                targetId: 'reading',
                streakLength: 2,
                scores: [45, 30],
                triggeredAt: '2026-03-05T10:00:00Z',
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('learningPath.flag_kind_criterion')).toBeInTheDocument();
        expect(screen.getByText('learningPath.flag_kind_cefr_skill')).toBeInTheDocument();
        expect(screen.getByText('Grammar & Accuracy')).toBeInTheDocument();
        expect(screen.getByText('Reading')).toBeInTheDocument();
        expect(screen.getByText('learningPath.flag_scores:{"scores":"50, 55, 40"}')).toBeInTheDocument();
        expect(screen.getByText('learningPath.flag_scores:{"scores":"45, 30"}')).toBeInTheDocument();
    });

    it('falls back to the raw target id for unknown flag targets', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        aggr.cefrSkillFlags = [
            {
                kind: 'cefrSkill',
                targetId: 'bogus-skill',
                streakLength: 2,
                scores: [40],
                triggeredAt: '2026-03-05T10:00:00Z',
            },
        ];
        aggr.criterionFlags = [
            {
                kind: 'criterion',
                targetId: 'no-such-criterion',
                streakLength: 2,
                scores: [40],
                triggeredAt: '2026-03-01T10:00:00Z',
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('bogus-skill')).toBeInTheDocument();
        expect(screen.getByText('no-such-criterion')).toBeInTheDocument();
    });

    it('computes achieved rubric ids from graded student rubrics', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        mockState.studentRubrics = [
            {
                id: 'sr1',
                studentId: 's1',
                rubricId: 'r1',
                entries: [],
                overallComment: '',
                isPeerReview: false,
                gradedAt: '2026-01-01T10:00:00Z',
            },
            {
                id: 'sr2',
                studentId: 'other',
                rubricId: 'r1',
                entries: [],
                overallComment: '',
                isPeerReview: false,
                gradedAt: '2026-01-02T10:00:00Z',
            },
        ];
        aggr.recommendations = [
            {
                studentId: 's1',
                skill: 'writing',
                level: 'A1',
                studentScore: 55,
                cohortAverage: 75,
                gap: -20,
                suggestedRubricIds: [],
            },
        ];
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        expect(screen.getByText('Writing')).toBeInTheDocument();
    });

    it('navigates to the vocabulary page and, from the tab bar, to the profile and CEFR tabs', async () => {
        aggr.overview = { ...overviewWithPlacement, placement: undefined };
        const { default: StudentLearningPathPage } = await import('../StudentLearningPathPage');
        renderWithRouter(<StudentLearningPathPage />);
        fireEvent.click(screen.getByText('tooltips.student_profile'));
        expect(mockNavigate2).toHaveBeenCalledWith('/students/s1');
        fireEvent.click(screen.getByText('cefrOverview.page_title'));
        expect(mockNavigate2).toHaveBeenCalledWith('/students/s1?tab=cefr');
        fireEvent.click(screen.getByText('navigation.vocabulary'));
        expect(mockNavigate2).toHaveBeenCalledWith('/vocabulary');
        expect(screen.getAllByText('Class A').length).toBeGreaterThan(0);
    });
});
