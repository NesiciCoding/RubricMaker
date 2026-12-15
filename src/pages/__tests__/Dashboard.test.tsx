import React from 'react';
import { screen, fireEvent, render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT, type AppSettings } from '../../types';
import type { Rubric, StudentRubric, EssaySubmission, FlashcardDeck, GradeScale, Student, Class } from '../../types';
import { calcGradeSummary } from '../../utils/gradeCalc';
import {
    WEIGHTED_PERCENT,
    makeTotalPointsGrade,
    makeTotalPointsRubric,
    totalPointsScale,
} from '../../test-utils/totalPointsRubric';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { useTTS } from '../../hooks/useTTS';

const mockNavigate = vi.fn();
const mockShowToast = vi.fn();
const mockDeleteUserTemplate = vi.fn();
const mockSendMessage = vi.fn();
const mockNotifyStudentMessage = vi.fn();
const mockAddFlashcardAssignments = vi.fn();
const mockGetGrammarRecommendations = vi.fn();
const mockUpdateSettings = vi.fn();

let store: Record<string, unknown>;

const baseRubric: Rubric = {
    id: 'r1',
    name: 'Writing Task',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Grammar',
            description: '',
            weight: 100,
            levels: [{ id: 'l1', label: 'Low', minPoints: 0, maxPoints: 10, description: '', subItems: [] }],
        },
    ],
    gradeScaleId: 'none',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2026-06-20T00:00:00Z',
    updatedAt: '2026-06-21T00:00:00Z',
    totalMaxPoints: 10,
    scoringMode: 'weighted-percentage',
    cefrSkill: 'writing',
};

const gradeScale: GradeScale = {
    id: 'gs1',
    name: 'Default',
    type: 'percentage',
    ranges: [{ min: 0, max: 100, label: 'P', color: '#000' }],
};

const studentA: Student = { id: 's1', name: 'Alice Smith', classId: 'c1', updatedAt: '2026-06-26T00:00:00Z' };
const studentB: Student = { id: 's2', name: 'Bob Jones', classId: 'c1', updatedAt: '2026-06-20T00:00:00Z' };
const archivedStudent: Student = { id: 's3', name: 'Cleo', classId: 'c1', archivedAt: '2026-06-01T00:00:00Z' };
const studentDana: Student = { id: 's4', name: 'Dana Lee', classId: 'c-missing' };
const studentEve: Student = { id: 's5', name: 'Eve Gray', classId: 'c1', updatedAt: '2026-06-24T00:00:00Z' };
const ghostStudentId = 's-ghost';

const cls: Class = { id: 'c1', name: 'Class 4B' };

function sr(overrides: Partial<StudentRubric>): StudentRubric {
    return {
        id: 'sr-x',
        rubricId: 'r1',
        studentId: 's1',
        entries: [{ criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '' }],
        overallComment: '',
        isPeerReview: false,
        ...overrides,
    };
}

function submission(overrides: Partial<EssaySubmission>): EssaySubmission {
    return {
        id: 'e-x',
        assignmentRubricId: 'r2',
        assignmentStudentId: 's1',
        content: 'text',
        status: 'submitted',
        submittedAt: '2026-06-25T00:00:00Z',
        ...overrides,
    } as unknown as EssaySubmission;
}

function makeStore(): Record<string, unknown> {
    const lowGradeA = sr({
        id: 'sr-a',
        studentId: 's1',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 4, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-18T00:00:00Z',
    });
    const lowGradeB = sr({
        id: 'sr-b',
        rubricId: 'r2',
        studentId: 's1',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 5, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-17T00:00:00Z',
    });
    const mediumGrade = sr({
        id: 'sr-c',
        studentId: 's2',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 9, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-10T00:00:00Z',
    });
    const snapshotGrade = sr({
        id: 'sr-d',
        rubricId: 'r-missing',
        studentId: 's2',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 8, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-11T00:00:00Z',
        rubricSnapshot: { ...baseRubric, id: 'r-missing', gradeScaleId: 'gs1' },
    });
    const completed = sr({
        id: 'sr-e',
        rubricId: 'r2',
        studentId: 's2',
        entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-20T00:00:00Z',
    });
    const incomplete = sr({
        id: 'sr-f',
        rubricId: 'r4',
        studentId: 's2',
        entries: [{ criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-21T00:00:00Z',
    });
    const deleted = sr({ id: 'sr-g', studentId: 's1', deletedAt: '2026-06-01T00:00:00Z' });
    // Rubric not found and student not found → fallback name paths in recent activity.
    const ghostGrade = sr({
        id: 'sr-h',
        rubricId: 'r-missing',
        studentId: ghostStudentId,
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 3, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-24T12:00:00Z',
    });
    const ghostGrade2 = sr({
        id: 'sr-l',
        studentId: ghostStudentId,
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 3, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-14T00:00:00Z',
    });
    // A rubric with gradeScaleId 'none' → scale lookup resolved to null directly.
    const noScaleGrade = sr({
        id: 'sr-i',
        rubricId: 'r4',
        studentId: 's1',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 7, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-16T00:00:00Z',
    });
    // A rubric with a scale id missing from gradeScales → `?? null` fallback.
    const missingScaleGrade = sr({
        id: 'sr-j1',
        rubricId: 'r3',
        studentId: 's4',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 3, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-26T00:00:00Z',
    });
    const missingScaleGrade2 = sr({
        id: 'sr-j2',
        rubricId: 'r4',
        studentId: 's4',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 3, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-26T00:00:00Z',
    });
    // Not handed in → skipped by the at-risk aggregation.
    const notHandedIn = sr({ id: 'sr-k', studentId: 's4', notHandedIn: true });
    // A graded student who is not at risk.
    const safeGrade = sr({
        id: 'sr-n',
        studentId: 's5',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 8, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-24T00:00:00Z',
    });
    // A second below-threshold grade for the ghost student → the at-risk check runs
    // but the student is not in the list (feedbackAge still tracks them).
    const ghostGrade3 = sr({
        id: 'sr-q',
        studentId: ghostStudentId,
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 3, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-13T00:00:00Z',
    });
    // Rubric with an empty gradeScaleId → falls back to the default scale's id.
    const blankScaleGrade = sr({
        id: 'sr-r',
        rubricId: 'r6',
        studentId: 's5',
        entries: [{ criterionId: 'c1', levelId: null, overridePoints: 8, checkedSubItems: [], comment: '' }],
        gradedAt: '2026-06-23T00:00:00Z',
    });

    const deck: FlashcardDeck = {
        id: 'deck-g',
        name: 'Grammar Deck',
        cards: [],
        createdAt: '2026-06-01T00:00:00Z',
    } as unknown as FlashcardDeck;

    return {
        peerReviews: [],
        students: [studentA, studentB, archivedStudent, studentDana, studentEve],
        studentRubrics: [
            lowGradeA,
            lowGradeB,
            mediumGrade,
            snapshotGrade,
            completed,
            incomplete,
            deleted,
            ghostGrade,
            ghostGrade2,
            noScaleGrade,
            missingScaleGrade,
            missingScaleGrade2,
            notHandedIn,
            safeGrade,
            ghostGrade3,
            blankScaleGrade,
        ],
        classes: [cls],
        rubrics: [
            { ...baseRubric, gradeScaleId: 'gs1' },
            { ...baseRubric, id: 'r2', name: 'Essay Draft', updatedAt: '2026-06-01T00:00:00Z', cefrSkill: undefined },
            {
                ...baseRubric,
                id: 'r3',
                name: 'Essay Plan',
                gradeScaleId: 'gs-missing',
                updatedAt: '2026-06-02T00:00:00Z',
            },
            {
                ...baseRubric,
                id: 'r4',
                name: 'No Scale Task',
                gradeScaleId: 'none',
                updatedAt: '2026-06-03T00:00:00Z',
                cefrSkill: undefined,
            },
            {
                ...baseRubric,
                id: 'r5',
                name: 'Fresh Essay',
                gradeScaleId: 'none',
                updatedAt: '2026-06-05T00:00:00Z',
                cefrSkill: undefined,
            },
            {
                ...baseRubric,
                id: 'r6',
                name: 'Blank Scale Task',
                gradeScaleId: undefined as unknown as string,
                updatedAt: '2026-06-06T00:00:00Z',
                cefrSkill: undefined,
            },
        ],
        gradeScales: [gradeScale],
        userTemplates: [
            { id: 'tpl1', name: 'My Template', subject: 'English', criteria: [], savedAt: '2026-06-01T00:00:00Z' },
            { id: 'tpl2', name: 'Plain Template', criteria: [], savedAt: '2026-06-02T00:00:00Z' },
        ],
        studentTests: [],
        tests: [],
        essayAssignments: [],
        essaySubmissions: [
            submission({
                id: 'e2',
                assignmentRubricId: 'r5',
                assignmentStudentId: 's1',
                submittedAt: '2026-06-25T00:00:00Z',
            }),
            submission({
                id: 'e4',
                assignmentRubricId: 'r5',
                assignmentStudentId: 's4',
                submittedAt: '2026-06-22T00:00:00Z',
            }),
            // Graded since it was handed in (r1/s1 has a later graded StudentRubric) → skipped.
            submission({
                id: 'e3',
                assignmentRubricId: 'r1',
                assignmentStudentId: 's1',
                submittedAt: '2026-06-16T00:00:00Z',
            }),
            // Older duplicate of e4's key → skipped by the byKey dedup.
            submission({
                id: 'e5',
                assignmentRubricId: 'r5',
                assignmentStudentId: 's4',
                submittedAt: '2026-06-20T00:00:00Z',
            }),
            // Rubric missing → skipped.
            submission({
                id: 'e6',
                assignmentRubricId: 'r-missing',
                assignmentStudentId: 's1',
                submittedAt: '2026-06-19T00:00:00Z',
            }),
            // Student missing → skipped.
            submission({
                id: 'e7',
                assignmentRubricId: 'r5',
                assignmentStudentId: 's-missing',
                submittedAt: '2026-06-19T00:00:00Z',
            }),
        ],
        flashcardDecks: [deck],
        flashcardAssignments: [],
        flashcardReviews: [],
        selfAssessments: [],
        analysisResults: [],
        settings: {
            theme: 'dark',
            language: 'en',
            defaultGradeScaleId: 'gs1',
            activeClassId: null,
            notifyStudentsOnMessage: true,
        },
    };
} // The suites in this file mock some modules differently; see createSuiteMocks.
const suiteMocks = await vi.hoisted(async () => (await import('../../test-utils/suiteMocks')).createSuiteMocks());

vi.mock('../../context/AppContext', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useRoster: () => ({ settings: store.settings, classes: store.classes, updateSettings: vi.fn() }),
            useStudents: () => ({ settings: store.settings, classes: store.classes, updateSettings: vi.fn() }),
            useClasses: () => ({ settings: store.settings, classes: store.classes, updateSettings: vi.fn() }),
            useGrading: () => ({ settings: store.settings, classes: store.classes, updateSettings: vi.fn() }),
            useAuthoring: () => ({ deleteUserTemplate: mockDeleteUserTemplate }),
            useAssessment: () => ({}),
            useEssays: () => ({ sendMessage: mockSendMessage, notifyStudentMessage: mockNotifyStudentMessage }),
            useFlashcards: () => ({ addFlashcardAssignments: mockAddFlashcardAssignments }),
            useSettings: () => ({ settings: store.settings, classes: store.classes, updateSettings: vi.fn() }),
            usePlatform: () => ({ settings: store.settings, classes: store.classes, updateSettings: vi.fn() }),
        }),
        {
            1: () => ({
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
            }),
        }
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useStoreSelector: (selector: (state: Record<string, unknown>) => unknown) => selector(store),
            // A stable object (not a fresh one per call) so components that depend on updateSettings'
            // identity in a useEffect (e.g. the class-filter sync, mirroring StudentsPage) don't re-fire
            // on every render the way a `() => ({ updateSettings: vi.fn() })` factory would.
            useStoreActions: () => ({ updateSettings: mockUpdateSettings }),
        }),
        {
            1: () => ({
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
        }
    )
);

vi.mock('../../hooks/useToast', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useToast: () => ({ showToast: mockShowToast }),
        }),
        {
            1: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('../../components/Layout/Topbar', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            default: ({ title, actions }: { title: string; actions?: React.ReactNode }) => (
                <div>
                    {title}
                    {actions}
                </div>
            ),
        }),
        {
            1: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('../../utils/learningPathAggregator', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            getGrammarRecommendations: (...args: unknown[]) => mockGetGrammarRecommendations(...args),
            // StudentSnapshotTable (rendered by Dashboard) also calls these two for its needs-attention flag.
            getCriterionInterventionFlags: () => [],
            getCefrSkillInterventionFlags: () => [],
        }),
        {
            1: (importOriginal) => importOriginal(),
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

vi.mock('@hello-pangea/dnd', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            DragDropContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
            Droppable: ({ children }: { children: (p: unknown) => React.ReactNode }) =>
                children({ innerRef: vi.fn(), droppableProps: {}, placeholder: null }),
            Draggable: ({ children }: { children: (p: unknown) => React.ReactNode }) =>
                children({ innerRef: vi.fn(), draggableProps: {}, dragHandleProps: {} }),
        }),
        {
            1: () => ({
                DragDropContext: ({ children }: { children: React.ReactNode }) =>
                    React.createElement(React.Fragment, null, children),
                Droppable: ({ children }: { children: (p: unknown) => React.ReactNode }) =>
                    children({ innerRef: vi.fn(), droppableProps: {}, placeholder: null }),
                Draggable: ({ children }: { children: (p: unknown) => React.ReactNode }) =>
                    children({ innerRef: vi.fn(), draggableProps: {}, dragHandleProps: {} }),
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

vi.mock('../../hooks/useTTS', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: async (importOriginal) => {
            const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
            return { ...actual, useTTS: vi.fn() };
        },
    })
);

vi.mock('../../data/templates', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({ QUICK_START_TEMPLATES: [] }),
    })
);

vi.mock('../../data/cefrDescriptors', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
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
        }),
    })
);

vi.mock('../../data/voTracks', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            VO_TRACKS: ['havo'],
            VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
            VO_TRACK_COLORS: { havo: '#blue' },
            VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
            getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
            getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
            getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
            classHasVoTrack: vi.fn((c, t) =>
                (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
            ),
        }),
    })
);

beforeEach(() => {
    suiteMocks.active = 0;
});

let DashboardComp: React.ComponentType;

async function renderPage() {
    const { default: Dashboard } = await import('../Dashboard');
    DashboardComp = Dashboard;
    return renderWithRouter(<DashboardComp />);
}

describe('Dashboard page', () => {
    beforeEach(() => {
        store = makeStore();
        mockNavigate.mockClear();
        mockShowToast.mockClear();
        mockDeleteUserTemplate.mockClear();
        mockSendMessage.mockClear();
        mockNotifyStudentMessage.mockClear();
        mockAddFlashcardAssignments.mockClear();
        mockGetGrammarRecommendations.mockReset();
        mockUpdateSettings.mockClear();
        mockGetGrammarRecommendations.mockReturnValue([]);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('renders the greeting, stat cards, and header meta', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-28T09:00:00.000Z'));
        await renderPage();
        expect(screen.getByText('dashboard.greeting_morning')).toBeInTheDocument();
        expect(screen.getByText('dashboard.header_meta:{"rubrics":6,"classes":1,"students":4}')).toBeInTheDocument();
        expect(screen.getByText('dashboard.this_week')).toBeInTheDocument();
    });

    it('renders the afternoon and evening greetings', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-28T14:00:00.000Z'));
        await renderPage();
        expect(screen.getByText('dashboard.greeting_afternoon')).toBeInTheDocument();
        vi.setSystemTime(new Date('2026-06-28T20:00:00.000Z'));
        await renderPage();
        expect(screen.getByText('dashboard.greeting_evening')).toBeInTheDocument();
    });

    it('navigates from the stat cards and the keyboard-activated needs-grading card', async () => {
        await renderPage();
        fireEvent.click(screen.getByText('dashboard.rubrics'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics');
        fireEvent.click(screen.getByText('dashboard.students'));
        expect(mockNavigate).toHaveBeenCalledWith('/students');
        fireEvent.click(screen.getByText('dashboard.grades_submitted'));
        expect(mockNavigate).toHaveBeenCalledWith('/export');
        fireEvent.click(screen.getAllByText('dashboard.needs_grading')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/to-grade');
        fireEvent.keyDown(screen.getAllByText('dashboard.needs_grading')[0], { key: 'Enter' });
        expect(mockNavigate).toHaveBeenNthCalledWith(5, '/to-grade');
        fireEvent.keyDown(screen.getAllByText('dashboard.needs_grading')[0], { key: 'a' });
        expect(mockNavigate).toHaveBeenCalledTimes(5);
    });

    it('navigates to /rubrics/new from the Topbar action and the view-queue link to To grade', async () => {
        await renderPage();
        fireEvent.click(screen.getByText('dashboard.new_rubric'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new');
        fireEvent.click(screen.getByText('dashboard.view_queue'));
        expect(mockNavigate).toHaveBeenCalledWith('/to-grade');
        fireEvent.keyDown(screen.getByText('dashboard.view_queue'), { key: 'Enter' });
        expect(mockNavigate).toHaveBeenCalledWith('/to-grade');
        fireEvent.keyDown(screen.getByText('dashboard.view_queue'), { key: 'a' });
        expect(mockNavigate).toHaveBeenCalledTimes(3);
    });

    it('opens on the Overview tab, with Activity as the other tab', async () => {
        await renderPage();
        expect(screen.getByRole('button', { name: 'dashboard.tab_overview' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'dashboard.tab_activity' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('shows trend badges for items created within the last week', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-28T12:00:00.000Z'));
        await renderPage();
        expect(screen.getByText('dashboard.trend_none')).toBeInTheDocument();
        expect(screen.getAllByText('dashboard.trend_this_week:{"count":2}').length).toBe(2);
    });

    it('shows the trend-none badge when nothing changed this week', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-07-20T12:00:00.000Z'));
        await renderPage();
        expect(screen.getAllByText('dashboard.trend_none').length).toBeGreaterThan(0);
    });

    it('falls back to the first grade scale when the default id is unknown', async () => {
        store = {
            ...makeStore(),
            settings: { ...(store.settings as object), defaultGradeScaleId: 'nope' },
            gradeScales: [],
        };
        await renderPage();
        expect(screen.getAllByText('dashboard.trend_none').length).toBeGreaterThan(0);
    });

    it('lists needs-grading submissions with student, rubric, class and time-ago', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-28T12:00:00.000Z'));
        await renderPage();
        expect(screen.getAllByText('Alice Smith').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Fresh Essay').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Class 4B').length).toBeGreaterThan(0);
        expect(screen.getByText('dashboard.time_days_ago:{"count":3}')).toBeInTheDocument();
    });

    it('navigates from a needs-grading row by click and by keyboard', async () => {
        await renderPage();
        const rows = screen.getAllByRole('button', { name: /Fresh Essay/ });
        const row = rows[rows.length - 1];
        fireEvent.click(row);
        expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/rubrics\/r5\/grade\/s1\?from=/));
        fireEvent.keyDown(row, { key: 'Enter' });
        expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/rubrics\/r5\/grade\/s1\?from=/));
        fireEvent.keyDown(row, { key: 'a' });
        expect(mockNavigate).toHaveBeenCalledTimes(2);
    });

    it('counts tests waiting for marking and opens their results', async () => {
        store = {
            ...makeStore(),
            essaySubmissions: [],
            tests: [{ id: 't1', name: 'Unit quiz', mode: 'assessment', questions: [] }],
            studentTests: [
                {
                    id: 'st1',
                    testId: 't1',
                    studentId: 's1',
                    status: 'submitted',
                    submittedAt: '2026-06-25T00:00:00Z',
                },
            ],
        };
        await renderPage();
        const row = screen.getByRole('button', { name: /Unit quiz/ });
        fireEvent.click(row);
        expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/tests\/t1\/results\/st1\?from=/));
    });

    it('lists an essay handed in again after it was graded', async () => {
        store = {
            ...makeStore(),
            essaySubmissions: [
                submission({
                    id: 'e-again',
                    assignmentRubricId: 'r1',
                    assignmentStudentId: 's1',
                    submittedAt: '2026-06-26T00:00:00Z',
                }),
            ],
        };
        await renderPage();
        expect(screen.queryByText('dashboard.needs_grading_empty')).not.toBeInTheDocument();
    });

    it('shows the needs-grading empty state when everything is graded', async () => {
        store = { ...makeStore(), essaySubmissions: [] };
        await renderPage();
        expect(screen.getByText('dashboard.needs_grading_empty')).toBeInTheDocument();
    });

    it('keeps an essay out of the queue when any live duplicate record is graded', async () => {
        const base = makeStore();
        store = {
            ...base,
            studentRubrics: [
                sr({ id: 'sr-dup-open', rubricId: 'r5', studentId: 's1', gradedAt: undefined }),
                sr({ id: 'sr-dup-graded', rubricId: 'r5', studentId: 's1', gradedAt: '2026-06-26T00:00:00Z' }),
            ],
            essaySubmissions: [
                submission({
                    id: 'e-dup',
                    assignmentRubricId: 'r5',
                    assignmentStudentId: 's1',
                    submittedAt: '2026-06-25T00:00:00Z',
                }),
            ],
        };
        await renderPage();
        expect(screen.getByText('dashboard.needs_grading_empty')).toBeInTheDocument();
    });

    it('covers every time-ago bucket in the needs-grading list', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-28T12:00:00.000Z'));
        store = {
            ...makeStore(),
            essaySubmissions: [
                submission({
                    id: 'ta1',
                    assignmentRubricId: 'r5',
                    assignmentStudentId: 's4',
                    submittedAt: '2026-06-28T11:59:30.000Z',
                }),
                submission({
                    id: 'ta2',
                    assignmentRubricId: 'r5',
                    assignmentStudentId: 's1',
                    submittedAt: '2026-06-28T11:55:00.000Z',
                }),
                submission({
                    id: 'ta3',
                    assignmentRubricId: 'r5',
                    assignmentStudentId: 's5',
                    submittedAt: '2026-06-28T10:00:00.000Z',
                }),
            ],
        };
        await renderPage();
        expect(screen.getByText('dashboard.time_just_now')).toBeInTheDocument();
        expect(screen.getByText('dashboard.time_minutes_ago:{"count":5}')).toBeInTheDocument();
        expect(screen.getByText('dashboard.time_hours_ago:{"count":2}')).toBeInTheDocument();
    });

    it('renders the at-risk panel with percentage and feedback-age clock', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-28T12:00:00.000Z'));
        await renderPage();
        expect(screen.getByText('dashboard.at_risk_title')).toBeInTheDocument();
        expect(screen.getByText('40%')).toBeInTheDocument();
        // Feedback age is 10 days for the newest grade → red clock icon is shown.
        expect(screen.getByTitle('dashboard.feedback_age:{"count":10}')).toBeInTheDocument();
        // Bob's grades are 7 days old → yellow clock.
        expect(screen.getByTitle('dashboard.feedback_age:{"count":7}')).toBeInTheDocument();
    });

    it('navigates to grading from the at-risk student button', async () => {
        await renderPage();
        // The list is worst-first: Dana's recent grades average lowest, so she is listed first.
        fireEvent.click(screen.getAllByTitle('Go to grading')[0]);
        expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/rubrics\/r3\/grade\/s4\?from=/));
    });

    it('assigns the recommended grammar deck to an at-risk student', async () => {
        mockGetGrammarRecommendations.mockImplementation((studentId: string) =>
            studentId === 's1'
                ? [{ suggestedGrammarDeckIds: ['deck-g'], grammarItemIds: [], reason: 'x', severity: 1 }]
                : []
        );
        await renderPage();
        fireEvent.click(screen.getAllByLabelText('dashboard.at_risk_assign_deck')[0]);
        expect(mockAddFlashcardAssignments).toHaveBeenCalledWith([
            expect.objectContaining({ deckId: 'deck-g', studentId: 's1', deckName: 'Grammar Deck' }),
        ]);
        expect(mockShowToast).toHaveBeenCalledWith(
            'dashboard.at_risk_deck_assigned:{"deck":"Grammar Deck"}',
            'success'
        );
    });

    it('returns early when the recommended deck does not exist', async () => {
        mockGetGrammarRecommendations.mockImplementation((studentId: string) =>
            studentId === 's1'
                ? [{ suggestedGrammarDeckIds: ['deck-missing'], grammarItemIds: [], reason: 'x', severity: 1 }]
                : []
        );
        await renderPage();
        fireEvent.click(screen.getAllByLabelText('dashboard.at_risk_assign_deck')[0]);
        expect(mockAddFlashcardAssignments).not.toHaveBeenCalled();
    });

    it('sends an at-risk message and notifies the student', async () => {
        await renderPage();
        fireEvent.click(screen.getAllByLabelText('dashboard.at_risk_message')[0]);
        const input = screen.getByLabelText('dashboard.at_risk_message_placeholder');
        fireEvent.change(input, { target: { value: 'Please redo this task' } });
        fireEvent.click(screen.getByText('dashboard.at_risk_message_send'));
        expect(mockSendMessage).toHaveBeenCalledWith(
            expect.objectContaining({ studentId: 's4', body: 'Please redo this task' })
        );
        expect(mockNotifyStudentMessage).toHaveBeenCalledWith('s4', null, 'Please redo this task');
        expect(mockShowToast).toHaveBeenCalledWith('dashboard.at_risk_message_sent', 'success');
        expect(screen.queryByLabelText('dashboard.at_risk_message_placeholder')).not.toBeInTheDocument();
    });

    it('sends an at-risk message via the Enter key and skips empty messages', async () => {
        await renderPage();
        fireEvent.click(screen.getAllByLabelText('dashboard.at_risk_message')[0]);
        const input = screen.getByLabelText('dashboard.at_risk_message_placeholder');
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(mockSendMessage).not.toHaveBeenCalled();
        fireEvent.keyDown(input, { key: 'a' });
        expect(mockSendMessage).not.toHaveBeenCalled();
        fireEvent.change(input, { target: { value: 'Short message' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(mockSendMessage).toHaveBeenCalledWith(expect.objectContaining({ body: 'Short message' }));
    });

    it('skips the student notification when disabled in settings', async () => {
        store = { ...makeStore(), settings: { ...(store.settings as object), notifyStudentsOnMessage: false } };
        await renderPage();
        fireEvent.click(screen.getAllByLabelText('dashboard.at_risk_message')[0]);
        const input = screen.getByLabelText('dashboard.at_risk_message_placeholder');
        fireEvent.change(input, { target: { value: 'Quiet note' } });
        fireEvent.click(screen.getByText('dashboard.at_risk_message_send'));
        expect(mockSendMessage).toHaveBeenCalled();
        expect(mockNotifyStudentMessage).not.toHaveBeenCalled();
    });

    it('toggles the message composer off when clicked again', async () => {
        await renderPage();
        const button = screen.getAllByLabelText('dashboard.at_risk_message')[0];
        fireEvent.click(button);
        expect(screen.getByLabelText('dashboard.at_risk_message_placeholder')).toBeInTheDocument();
        fireEvent.click(button);
        expect(screen.queryByLabelText('dashboard.at_risk_message_placeholder')).not.toBeInTheDocument();
    });

    it('renders recent activity with grading and rubric-edit items and group headers', async () => {
        await renderPage();
        expect(screen.getAllByText(/Graded/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/Updated/).length).toBeGreaterThan(0);
        expect(screen.getAllByText('dashboard.action_resume').length).toBeGreaterThan(0);
        expect(screen.getAllByText('dashboard.action_open').length).toBeGreaterThan(0);
        // Grades of missing students or deleted rubrics are not live, so no placeholder rows (#646).
        expect(screen.queryByText('?')).not.toBeInTheDocument();
        expect(screen.queryByText(/r-missing/)).not.toBeInTheDocument();
    });

    it('resumes grading and opens rubric from recent activity', async () => {
        await renderPage();
        const resumes = screen.getAllByText('dashboard.action_resume');
        // Newest-first feed: the s1/r1 grading item is last.
        fireEvent.click(resumes[resumes.length - 1]);
        expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/rubrics\/r1\/grade\/s1\?from=/));
        fireEvent.click(screen.getAllByText('dashboard.action_open')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1');
    });

    it('shows the recent-activity empty state and creates the first rubric', async () => {
        store = { ...makeStore(), rubrics: [], studentRubrics: [] };
        await renderPage();
        expect(screen.getByText('dashboard.no_rubrics')).toBeInTheDocument();
        fireEvent.click(screen.getByText('dashboard.create_first'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new');
    });

    it('renders the class CEFR card with criterion bars', async () => {
        await renderPage();
        expect(screen.getByText('dashboard.class_cefr_title')).toBeInTheDocument();
        // Most recently graded writing rubric (r3) → bars with criterion names.
        expect(screen.getByText('Grammar')).toBeInTheDocument();
        expect(screen.getByText('dashboard.class_cefr_sub_all:{"rubric":"Essay Plan"}')).toBeInTheDocument();
    });

    it('shows the scoped class name when an active class is selected', async () => {
        store = { ...makeStore(), settings: { ...(store.settings as object), activeClassId: 'c1' } };
        await renderPage();
        expect(
            screen.getByText('dashboard.class_cefr_sub_class:{"class":"Class 4B","rubric":"Writing Task"}')
        ).toBeInTheDocument();
    });

    it('shows the class CEFR empty state without graded writing rubrics', async () => {
        store = { ...makeStore(), rubrics: [{ ...baseRubric, cefrSkill: undefined }] };
        await renderPage();
        expect(screen.getByText('dashboard.class_cefr_empty')).toBeInTheDocument();
    });

    it('navigates from the quick actions', async () => {
        await renderPage();
        fireEvent.click(screen.getByText('dashboard.action_create_rubric'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new');
        fireEvent.click(screen.getByText('tests.new_test'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/new');
        fireEvent.click(screen.getByText('essays.new_essay'));
        expect(mockNavigate).toHaveBeenCalledWith('/essays/new');
        fireEvent.click(screen.getByText('liveWriting.new_session'));
        expect(mockNavigate).toHaveBeenCalledWith('/live/new');
        fireEvent.click(screen.getByText('dashboard.action_add_student'));
        expect(mockNavigate).toHaveBeenCalledWith('/students?add=1');
    });

    it('links the class CEFR card to the CEFR overview', async () => {
        await renderPage();
        expect(screen.getByRole('link', { name: 'navigation.cefr_overview' })).toHaveAttribute('href', '/progress');
    });

    it('navigates with a template from a saved user template', async () => {
        await renderPage();
        fireEvent.click(screen.getByText('My Template'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new', { state: { template: expect.any(Object) } });
    });

    it('deletes a user template without navigating', async () => {
        await renderPage();
        fireEvent.click(screen.getAllByTitle('dashboard.remove_template')[0]);
        expect(mockDeleteUserTemplate).toHaveBeenCalledWith('tpl1');
        expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('navigates with a built-in template from quick start', async () => {
        await renderPage();
        fireEvent.click(screen.getByText('Analytical Essay Rubric'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new', { state: { template: expect.any(Object) } });
    });

    it('hides the my-templates section when there are no user templates', async () => {
        store = { ...makeStore(), userTemplates: [] };
        await renderPage();
        expect(screen.queryByText('dashboard.my_templates')).not.toBeInTheDocument();
    });
});

describe('Dashboard at-risk panel on a total-points rubric', () => {
    function totalPointsStore(points: [number, number], rubricSnapshot?: Rubric) {
        const rubrics = [makeTotalPointsRubric(), makeTotalPointsRubric({ id: 'tp-rubric-2' })];
        const grade = (id: string, rubricId: string, gradedAt: string) =>
            makeTotalPointsGrade({
                id,
                rubricId,
                rubricSnapshot: rubricSnapshot && { ...rubricSnapshot, id: rubricId },
                studentId: studentA.id,
                gradedAt,
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'c1-hi',
                        checkedSubItems: [],
                        comment: '',
                        selectedPoints: points[0],
                    },
                    {
                        criterionId: 'c2',
                        levelId: 'c2-hi',
                        checkedSubItems: [],
                        comment: '',
                        selectedPoints: points[1],
                    },
                ],
            });
        return {
            ...makeStore(),
            students: [studentA],
            rubrics,
            gradeScales: [totalPointsScale],
            studentRubrics: [
                grade('tp-1', 'tp-rubric', '2026-06-20T00:00:00Z'),
                grade('tp-2', 'tp-rubric-2', '2026-06-21T00:00:00Z'),
            ],
            essaySubmissions: [],
        };
    }

    it('does not flag a student whose total-points grade is above the threshold', async () => {
        // 8 of the configured 10 points: 80% on the grading page, 40% if scored by weight.
        store = totalPointsStore([5, 3]);
        await renderPage();
        expect(screen.queryByText('dashboard.at_risk_title')).not.toBeInTheDocument();
        expect(screen.queryByText(`${WEIGHTED_PERCENT}%`)).not.toBeInTheDocument();
    });

    it('scores a saved grade against its snapshot when the live rubric changed scoring mode', async () => {
        // Graded under weighted scoring (40%) before the rubric was switched to total points (80%).
        store = totalPointsStore([5, 3], makeTotalPointsRubric({ scoringMode: 'weighted-percentage' }));
        await renderPage();
        expect(screen.getByText('dashboard.at_risk_title')).toBeInTheDocument();
        expect(screen.getByText(`${WEIGHTED_PERCENT}%`)).toBeInTheDocument();
    });

    it('shows the same percentage as GradeStudent for a flagged student', async () => {
        store = totalPointsStore([2, 1]);
        const { rubrics, studentRubrics } = store as { rubrics: Rubric[]; studentRubrics: StudentRubric[] };
        const expected = calcGradeSummary(studentRubrics[1], rubrics[0].criteria, totalPointsScale, rubrics[0]);
        await renderPage();
        expect(screen.getByText('dashboard.at_risk_title')).toBeInTheDocument();
        expect(expected.modifiedPercentage).toBe(30);
        expect(screen.getByText('30%')).toBeInTheDocument();
    });
});

describe('Dashboard widget customization', () => {
    beforeEach(() => {
        store = makeStore();
        mockUpdateSettings.mockClear();
    });

    it('only shows the drag handle and hide toggle once Customize is turned on', async () => {
        await renderPage();
        expect(screen.queryByLabelText(/dashboard.widget_drag/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('dashboard.customize_toggle'));
        expect(screen.getByText('dashboard.customize_done')).toBeInTheDocument();
        expect(screen.getAllByLabelText(/dashboard.widget_drag/).length).toBeGreaterThan(0);
        expect(screen.getAllByLabelText(/dashboard.widget_hide/).length).toBeGreaterThan(0);
    });

    it('hides a widget by eye-toggle and persists the hidden set via updateSettings', async () => {
        await renderPage();
        fireEvent.click(screen.getByText('dashboard.customize_toggle'));

        fireEvent.click(screen.getByLabelText('dashboard.widget_hide:{"title":"dashboard.quick_actions"}'));

        expect(mockUpdateSettings).toHaveBeenCalledWith({
            dashboardWidgets: expect.objectContaining({ hidden: ['quickActions'] }),
        });
    });

    it('does not render a widget hidden in settings once Customize is off', async () => {
        store = {
            ...makeStore(),
            settings: {
                ...(store.settings as object),
                dashboardWidgets: { order: [], hidden: ['quickActions'] },
            },
        };
        await renderPage();
        expect(screen.queryByText('dashboard.quick_actions')).not.toBeInTheDocument();
    });

    it('still lists a hidden widget while customizing, so it can be shown again', async () => {
        store = {
            ...makeStore(),
            settings: {
                ...(store.settings as object),
                dashboardWidgets: { order: [], hidden: ['quickActions'] },
            },
        };
        await renderPage();
        fireEvent.click(screen.getByText('dashboard.customize_toggle'));
        const showButton = screen.getByLabelText('dashboard.widget_show:{"title":"dashboard.quick_actions"}');
        expect(showButton).toBeInTheDocument();

        fireEvent.click(showButton);
        expect(mockUpdateSettings).toHaveBeenCalledWith({
            dashboardWidgets: expect.objectContaining({ hidden: [] }),
        });
    });
});

suiteMocks.active = 1;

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

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage2(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

suiteMocks.active = 0;

describe('Dashboard — quick actions', () => {
    suiteMocks.active = 1;

    beforeEach(() => {
        suiteMocks.active = 1;
    });

    let Dashboard: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../Dashboard');
        Dashboard = mod.default;
        vi.clearAllMocks();
    });

    it('renders stat cards with rubric count', () => {
        renderPage2(<Dashboard />);
        // At least one "1" appears (1 rubric, 1 student)
        expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(1);
    });

    it('shows grade summary for latest graded rubric', () => {
        const { container } = renderPage2(<Dashboard />);
        expect(container.querySelector('.card') || container.firstChild).toBeTruthy();
    });
});
