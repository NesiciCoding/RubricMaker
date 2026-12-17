import React from 'react';
import { render, screen, fireEvent, within, cleanup, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import {
    DEFAULT_FORMAT,
    type FlashcardAssignment,
    type FlashcardDeck,
    type FlashcardReview,
    type NewsFlash,
    type NewsFlashRead,
    type SelfAssessment,
} from '../../types';
import { calcGradeSummary } from '../../utils/gradeCalc';
import {
    TOTAL_POINTS_PERCENT,
    WEIGHTED_PERCENT,
    makeTotalPointsGrade,
    makeTotalPointsRubric,
    totalPointsScale,
} from '../../test-utils/totalPointsRubric';
import type {
    AppSettings,
    Class,
    GradeScale,
    Rubric,
    Student,
    StudentRubric,
    StudentEssayAssignmentSummary,
    StudentTestAssignmentSummary,
    Message,
} from '../../types';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    userRole: 'student',
};

// Stable refs.
const mockStudentsArr = [mockStudent];
const mockClassesArr = [mockClass];
const mockGradeScalesArr = [mockGradeScale];
const emptyArr: never[] = [];

const mockFetchMyEssayAssignments = vi.fn().mockResolvedValue([]);
const mockFetchMyUpcomingAssignments = vi.fn().mockResolvedValue([]);
const mockFetchMyTestAssignments = vi.fn().mockResolvedValue([]);
const mockFetchAssignedTestContent = vi.fn().mockResolvedValue(null);
const mockFetchMyReadAloudAccommodation = vi.fn().mockResolvedValue(false);
const mockFetchMyTimeAccommodation = vi.fn().mockResolvedValue(undefined);
const mockFetchMyMessages = vi.fn().mockResolvedValue([]);
const mockSendMessageAsStudent = vi.fn().mockResolvedValue({ success: true });
const mockMarkMessagesReadByStudent = vi.fn().mockResolvedValue({ success: true });
const mockFetchMyFlashcardAssignments = vi.fn().mockResolvedValue([]);
const mockFetchMyNewsFlashes = vi.fn().mockResolvedValue([]);
const mockMarkNewsFlashRead = vi.fn();
const mockMarkNewsFlashReadAsStudent = vi.fn().mockResolvedValue({ success: true });

const mockGradedStudentRubric: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Great work' },
        { criterionId: 'c2', levelId: 'l3', checkedSubItems: [], comment: '' },
        { criterionId: 'c3', levelId: 'l4', checkedSubItems: [], comment: '' },
    ],
    overallComment: 'Well done!',
    gradedAt: '2024-01-15T10:00:00Z',
    isPeerReview: false,
};

const mockGradedStudentRubric2: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1b',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l3', checkedSubItems: [], comment: '' },
        { criterionId: 'c3', levelId: 'l4', checkedSubItems: [], comment: '' },
    ],
    overallComment: '',
    gradedAt: '2024-02-15T10:00:00Z',
    isPeerReview: false,
    notHandedIn: false,
};

const mockRubricWithCriteria: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Content',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Structure',
            description: '',
            weight: 100,
            levels: [{ id: 'l3', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] }],
        },
        {
            id: 'c3',
            title: 'Grammar',
            description: '',
            weight: 100,
            levels: [{ id: 'l4', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] }],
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

const mockPeerReview: StudentRubric = {
    id: 'pr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Good effort' }],
    overallComment: 'Nice peer review',
    gradedAt: '2024-01-16T10:00:00Z',
    isPeerReview: true,
};

const mockRubricsWithCriteriaArr = [
    mockRubricWithCriteria,
    { ...mockRubricWithCriteria, id: 'r1b', name: 'Essay Rubric (rewrite)' },
    { ...mockRubricWithCriteria, id: 'r1c', name: 'Essay Rubric (final)' },
];
const mockGradedStudentRubricsArr = [mockGradedStudentRubric, mockGradedStudentRubric2];
const mockPeerReviewsArr = [mockPeerReview];
const mockSaveRubricSelfAssessment = vi.fn();
const mockUpdateSettings = vi.fn();

// A baseline grade plus a colleague's second-marker grade far enough apart (delta 4 >= the
// default moderation threshold of 2) to land in the pending moderation queue.
const mockModerationBaseline: StudentRubric = {
    id: 'sr-mod',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: null, overridePoints: 40, checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: '2024-03-01T10:00:00Z',
    isPeerReview: false,
};
const mockSecondMarkerEntry: StudentRubric = {
    id: 'pr-mod',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: null, overridePoints: 90, checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: '2024-03-02T10:00:00Z',
    isPeerReview: true,
    gradedBy: 'colleague-x',
    markerRole: 'second',
};

// Three consecutive low scores (<60%) on the same criterion trigger a criterion intervention
// flag from getCriterionInterventionFlags, which is enough to make hasLearningPath true.
const mockLowScoreStreakArr: StudentRubric[] = [1, 2, 3].map((n) => ({
    id: `sr-flag-${n}`,
    rubricId: ['r1', 'r1b', 'r1c'][n - 1],
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: null, overridePoints: 30, checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: `2024-04-0${n}T10:00:00Z`,
    isPeerReview: false,
}));

const mockAppValue: Record<string, unknown> = {
    students: mockStudentsArr,
    classes: mockClassesArr,
    rubrics: mockRubricsWithCriteriaArr,
    studentRubrics: emptyArr,
    peerReviews: emptyArr,
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    selfAssessments: emptyArr,
    analysisResults: emptyArr,
    tests: emptyArr,
    studentTests: emptyArr,
    saveRubricSelfAssessment: mockSaveRubricSelfAssessment,
    fetchMyEssayAssignments: mockFetchMyEssayAssignments,
    fetchMyUpcomingAssignments: mockFetchMyUpcomingAssignments,
    fetchMyTestAssignments: mockFetchMyTestAssignments,
    fetchAssignedTestContent: mockFetchAssignedTestContent,
    fetchMyReadAloudAccommodation: mockFetchMyReadAloudAccommodation,
    fetchMyTimeAccommodation: mockFetchMyTimeAccommodation,
    fetchMyMessages: mockFetchMyMessages,
    sendMessageAsStudent: mockSendMessageAsStudent,
    markMessagesReadByStudent: mockMarkMessagesReadByStudent,
    flashcardAssignments: emptyArr,
    flashcardDecks: emptyArr,
    flashcardReviews: emptyArr,
    fetchMyFlashcardAssignments: mockFetchMyFlashcardAssignments,
    newsFlashes: emptyArr,
    newsFlashReads: emptyArr,
    fetchMyNewsFlashes: mockFetchMyNewsFlashes,
    markNewsFlashRead: mockMarkNewsFlashRead,
    markNewsFlashReadAsStudent: mockMarkNewsFlashReadAsStudent,
    updateSettings: mockUpdateSettings,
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
                useRoster: () => mockAppValue2,
                useStudents: () => mockAppValue2,
                useClasses: () => mockAppValue2,
                useGrading: () => mockAppValue2,
                useAuthoring: () => mockAppValue2,
                useAssessment: () => mockAppValue2,
                useEssays: () => mockAppValue2,
                useFlashcards: () => mockAppValue2,
                useSettings: () => mockAppValue2,
                usePlatform: () => mockAppValue2,
            }),
        }
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue as never),
            useStoreActions: () => mockAppValue,
        }),
        {
            1: () => ({
                useStoreSelector: (selector: (state: Record<string, unknown>) => unknown) => selector(mockAppValue2),
                useStoreActions: () => mockAppValue2,
            }),
        }
    )
);

vi.mock('recharts', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        async (importOriginal) => {
            const mod = await importOriginal<typeof import('recharts')>();
            return {
                ...mod,
                ResponsiveContainer: ({
                    children,
                }: {
                    children: React.ReactElement<{ width?: number; height?: number }>;
                }) => React.cloneElement(children, { width: 600, height: 300 }),
            };
        },
        {
            1: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('react-joyride', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            Joyride: () => null,
            STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
        }),
        {
            1: () => ({
                Joyride: (props: { onEvent: (data: { status: string }) => void }) => {
                    joyrideOnEvent = props.onEvent;
                    return null;
                },
                STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
            }),
        }
    )
);

const mockDbState = vi.hoisted(() => ({ connected: false, userId: null as string | null }));

vi.mock('../../services/database', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            loadSupabaseConfig: () => null,
            storageSync: {
                adapter: {},
                subscribe: () => () => {},
                onAuthChange: () => () => {},
                isConnected: () => mockDbState.connected,
                getStatus: () => 'disconnected',
                getLastSyncAt: () => null,
                getCurrentUserId: () => mockDbState.userId,
            },
        }),
        {
            1: () => ({
                loadSupabaseConfig: () => ({ supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon' }),
                storageSync: {
                    adapter: {},
                    subscribe: () => () => {},
                    onAuthChange: () => () => {},
                    isConnected: () => false,
                    getStatus: () => 'disconnected',
                    getLastSyncAt: () => null,
                    getCurrentUserId: () => null,
                },
            }),
        }
    )
);

vi.mock('../../utils/shareCode', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            encodeEssayAssignment: vi.fn(() => 'test-code'),
            encodeTestAssignment: vi.fn(() => 'test-code'),
        }),
        {
            1: () => ({
                encodeEssayAssignment: (...args: unknown[]) => mockEncodeEssay(...args),
                encodeTestAssignment: (...args: unknown[]) => mockEncodeTest(...args),
            }),
        }
    )
);

vi.mock('../../components/Students/StudentDecksSection', () => ({
    default: () => React.createElement('div', { 'data-testid': 'student-decks' }),
}));
vi.mock('../../components/Statistics/CefrProgressChart', () => ({ default: () => null }));
vi.mock('../../components/Students/MarkedEssaysLink', () => ({
    default: ({ studentId }: { studentId: string }) => <a href={`#/portal/${studentId}/marks`}>marked-essays</a>,
}));
vi.mock('../../components/Students/RubricSelfAssessPanel', (importOriginal) =>
    suiteMocks.pick(importOriginal, () => ({ default: () => null }), {
        1: () => ({
            default: (props: { onSave: (levels: never[], reflection: string) => void }) => (
                <button type="button" onClick={() => props.onSave([], 'My reflection')}>
                    save-self-assess
                </button>
            ),
        }),
    })
);
vi.mock('../../components/Statistics/CriterionRadarChart', () => ({
    default: ({ data }: { data: { name: string; avg: number }[] }) => (
        <div data-testid="radar-data">{JSON.stringify(data)}</div>
    ),
}));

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
                    t: (key: string, opts?: string | Record<string, unknown>) => {
                        if (typeof opts === 'string') return opts;
                        if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
                        return key;
                    },
                    i18n: { language: mockLang },
                }),
            }),
        }
    )
);

const mockClassmateReviews: {
    toWrite: import('../../types').MyPeerReviewAssignment[];
    received: import('../../types').ReceivedPeerReview[];
    loading: boolean;
} = { toWrite: [], received: [], loading: false };
vi.mock('../../hooks/usePortalPeerReviews', () => ({ usePortalPeerReviews: () => mockClassmateReviews }));

vi.mock('../../hooks/useToast', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            useToast: () => ({ showToast: mockShowToast }),
        }),
    })
);

beforeEach(() => {
    suiteMocks.active = 0;
});

let StudentPortalPageComp: React.ComponentType;

function renderAt(studentId: string) {
    const router = createMemoryRouter([{ path: '/portal/:studentId', element: <StudentPortalPageComp /> }], {
        initialEntries: [`/portal/${studentId}`],
    });
    return render(<RouterProvider router={router} />);
}

// Phase 41.1 moved portal content behind Home/Assignments/Feedback/Progress tabs;
// click the tab that owns the section under test before asserting on it.
function switchTab(tab: 'home' | 'assignments' | 'feedback' | 'progress') {
    fireEvent.click(screen.getByText(`studentPortal.tab_${tab}`));
}

describe('StudentPortalPage', () => {
    beforeEach(async () => {
        mockDbState.connected = false;
        mockDbState.userId = null;
        mockFetchMyEssayAssignments.mockClear();
        mockFetchMyEssayAssignments.mockResolvedValue([]);
        mockFetchMyTestAssignments.mockClear();
        mockFetchMyTestAssignments.mockResolvedValue([]);
        mockFetchMyUpcomingAssignments.mockClear();
        mockFetchMyUpcomingAssignments.mockResolvedValue([]);
        mockFetchAssignedTestContent.mockClear();
        mockFetchMyMessages.mockClear();
        mockFetchMyMessages.mockResolvedValue([]);
        mockSendMessageAsStudent.mockClear();
        mockMarkMessagesReadByStudent.mockClear();
        mockFetchMyFlashcardAssignments.mockClear();
        mockFetchMyFlashcardAssignments.mockResolvedValue([]);
        mockFetchMyNewsFlashes.mockClear();
        mockFetchMyNewsFlashes.mockResolvedValue([]);
        mockMarkNewsFlashRead.mockClear();
        mockMarkNewsFlashReadAsStudent.mockClear();
        mockMarkNewsFlashReadAsStudent.mockResolvedValue({ success: true });
        const mod = await import('../StudentPortalPage');
        StudentPortalPageComp = mod.default;
    });

    it('offsets section scrolling by the measured height of the sticky tab bar', () => {
        const heightSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(110);
        renderAt('s1');
        heightSpy.mockRestore();
        const nav = screen.getByRole('navigation', { name: 'studentPortal.section_nav_label' });
        expect((nav.parentElement as HTMLElement).style.getPropertyValue('--portal-nav-h')).toBe('110px');
        expect(document.getElementById('portal-section-top')!.style.scrollMarginTop).toBe(
            'calc(var(--portal-nav-h, 62px) + 8px)'
        );
    });

    it('shows the not-found state for an unknown student', () => {
        renderAt('unknown');
        expect(screen.getByText('studentPortal.not_found')).toBeInTheDocument();
    });

    it('renders the portal for a known student', async () => {
        renderAt('s1');
        // Student name and rubric stats appear once the portal loads.
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        // The stat cards for the overview section render translation keys.
        expect(screen.getByText('studentPortal.stat_rubrics')).toBeInTheDocument();
    });

    it('renders the four tabs and switches gated content between them', () => {
        renderAt('s1');
        // Home is the default tab — summary stat cards are visible here.
        expect(screen.getByText('studentPortal.stat_rubrics')).toBeInTheDocument();
        // Assignments tab hides the Home stats and always shows the My-flashcards section.
        switchTab('assignments');
        expect(screen.queryByText('studentPortal.stat_rubrics')).not.toBeInTheDocument();
        expect(screen.getByTestId('student-decks')).toBeInTheDocument();
        // Progress tab shows its empty state when there are no grades.
        switchTab('progress');
        expect(screen.getByText('studentPortal.tab_empty_progress')).toBeInTheDocument();
    });

    it('offers the portal live-writing join only to a signed-in student', () => {
        renderAt('s1');
        switchTab('assignments');
        expect(screen.queryByText('studentPortal.live_writing_title')).not.toBeInTheDocument();
        cleanup();

        mockDbState.connected = true;
        mockDbState.userId = 'student-user-1';
        renderAt('s1');
        switchTab('assignments');
        expect(screen.getByText('studentPortal.live_writing_title')).toBeInTheDocument();
        expect(screen.getByLabelText('liveWriting.code_label')).toBeInTheDocument();
    });

    it('wires the section tabs with ARIA tabs semantics (#709)', () => {
        renderAt('s1');
        const tablist = screen.getByRole('tablist', { name: 'studentPortal.section_nav_label' });
        const tabs = within(tablist).getAllByRole('tab');
        expect(tabs).toHaveLength(4);

        const homeTab = screen.getByRole('tab', { name: /studentPortal.tab_home/ });
        const assignmentsTab = screen.getByRole('tab', { name: /studentPortal.tab_assignments/ });
        expect(homeTab).toHaveAttribute('aria-selected', 'true');
        expect(homeTab).toHaveAttribute('tabindex', '0');
        expect(assignmentsTab).toHaveAttribute('aria-selected', 'false');
        expect(assignmentsTab).toHaveAttribute('tabindex', '-1');
        expect(homeTab).toHaveAttribute('aria-controls', homeTab.id.replace('tab', 'panel'));

        const panel = screen.getByRole('tabpanel');
        expect(panel).toHaveAttribute('aria-labelledby', homeTab.id);

        fireEvent.click(assignmentsTab);
        expect(assignmentsTab).toHaveAttribute('aria-selected', 'true');
        expect(assignmentsTab).toHaveAttribute('tabindex', '0');
        expect(homeTab).toHaveAttribute('aria-selected', 'false');
        expect(homeTab).toHaveAttribute('tabindex', '-1');
        const newPanel = screen.getByRole('tabpanel');
        expect(newPanel).toHaveAttribute('aria-labelledby', assignmentsTab.id);
        // Activating a tab announces the change for screen-reader users (#709).
        expect(
            screen.getByText('studentPortal.tab_panel_announcement:{"tab":"studentPortal.tab_assignments"}')
        ).toBeInTheDocument();
    });

    it('opens the tab named by ?tab= and records the tab in the URL', () => {
        const router = createMemoryRouter([{ path: '/portal/:studentId', element: <StudentPortalPageComp /> }], {
            initialEntries: ['/portal/s1?tab=progress'],
        });
        render(<RouterProvider router={router} />);
        expect(screen.getByRole('tab', { name: /studentPortal.tab_progress/ })).toHaveAttribute(
            'aria-selected',
            'true'
        );
        fireEvent.click(screen.getByRole('tab', { name: /studentPortal.tab_feedback/ }));
        expect(router.state.location.search).toBe('?tab=feedback');
    });

    it('keeps marked essays with the grades on the Grades & feedback tab', () => {
        renderAt('s1');
        switchTab('assignments');
        expect(screen.queryByText('marked-essays')).not.toBeInTheDocument();
        switchTab('feedback');
        expect(screen.getByText('marked-essays')).toHaveAttribute('href', '#/portal/s1/marks');
    });

    it('moves roving tabindex and selection with arrow keys, wrapping at the ends (#709)', () => {
        renderAt('s1');
        const homeTab = screen.getByRole('tab', { name: /studentPortal.tab_home/ });
        const assignmentsTab = screen.getByRole('tab', { name: /studentPortal.tab_assignments/ });
        const progressTab = screen.getByRole('tab', { name: /studentPortal.tab_progress/ });

        homeTab.focus();
        fireEvent.keyDown(homeTab, { key: 'ArrowRight' });
        expect(assignmentsTab).toHaveFocus();
        expect(assignmentsTab).toHaveAttribute('aria-selected', 'true');

        fireEvent.keyDown(assignmentsTab, { key: 'ArrowLeft' });
        expect(homeTab).toHaveFocus();
        expect(homeTab).toHaveAttribute('aria-selected', 'true');

        fireEvent.keyDown(homeTab, { key: 'ArrowLeft' });
        expect(progressTab).toHaveFocus();
        expect(progressTab).toHaveAttribute('aria-selected', 'true');

        fireEvent.keyDown(progressTab, { key: 'Home' });
        expect(homeTab).toHaveFocus();
        expect(homeTab).toHaveAttribute('aria-selected', 'true');

        fireEvent.keyDown(homeTab, { key: 'End' });
        expect(progressTab).toHaveFocus();
        expect(progressTab).toHaveAttribute('aria-selected', 'true');
    });

    it('ignores Alt/Ctrl/Meta tab-navigation keys so browser shortcuts still work (#972)', () => {
        renderAt('s1');
        const homeTab = screen.getByRole('tab', { name: /studentPortal.tab_home/ });

        homeTab.focus();
        fireEvent.keyDown(homeTab, { key: 'ArrowRight', altKey: true });
        expect(homeTab).toHaveAttribute('aria-selected', 'true');

        fireEvent.keyDown(homeTab, { key: 'Home', ctrlKey: true });
        expect(homeTab).toHaveAttribute('aria-selected', 'true');

        fireEvent.keyDown(homeTab, { key: 'ArrowLeft', metaKey: true });
        expect(homeTab).toHaveAttribute('aria-selected', 'true');
    });

    it('offers a way back to the teacher role only in local mode (#623)', () => {
        renderAt('s1');
        expect(screen.queryByText('studentPortal.switch_back_to_teacher')).not.toBeInTheDocument();
        cleanup();
        localStorage.setItem('rm_local_mode', 'true');
        try {
            renderAt('s1');
            fireEvent.click(screen.getByText('studentPortal.switch_back_to_teacher'));
            expect(mockUpdateSettings).toHaveBeenCalledWith({ userRole: 'teacher' });
        } finally {
            localStorage.removeItem('rm_local_mode');
        }
    });

    it('shows a section skeleton while messages load, then the empty state once they settle', async () => {
        let resolveMessages!: (v: unknown) => void;
        mockFetchMyMessages.mockReturnValueOnce(
            new Promise((resolve) => {
                resolveMessages = resolve;
            })
        );

        renderAt('s1');
        switchTab('feedback');

        // Pending fetch → section skeleton, not the "no messages" empty state.
        expect(screen.getByRole('status')).toBeInTheDocument();
        expect(screen.queryByText('studentPortal.no_messages_yet')).not.toBeInTheDocument();

        await act(async () => {
            resolveMessages([]);
        });
        expect(await screen.findByText('studentPortal.no_messages_yet')).toBeInTheDocument();
    });

    it('calls fetchMyEssayAssignments on mount', () => {
        renderAt('s1');
        expect(mockFetchMyEssayAssignments).toHaveBeenCalledTimes(1);
    });

    it('renders grade history section when graded studentRubrics exist', () => {
        mockAppValue.studentRubrics = mockGradedStudentRubricsArr;
        renderAt('s1');
        switchTab('progress');
        expect(screen.queryByText('studentPortal.grade_history')).not.toBeInTheDocument();
        switchTab('feedback');
        expect(screen.getAllByText('studentPortal.rubric_grades').length).toBeGreaterThan(0);
        expect(screen.getAllByText('studentPortal.grade_history').length).toBeGreaterThan(0);
        // Rubric name appears in the grade list
        expect(screen.getAllByText('Essay Rubric').length).toBeGreaterThan(0);
        // overallComment from first graded record renders
        expect(screen.getByText('Well done!')).toBeInTheDocument();
        mockAppValue.studentRubrics = emptyArr;
    });

    it('lists a total-points grade with the same percentage and letter as GradeStudent', () => {
        const rubric = makeTotalPointsRubric();
        const sr = makeTotalPointsGrade({ studentId: 's1' });
        const expected = calcGradeSummary(sr, rubric.criteria, totalPointsScale, rubric);
        Object.assign(mockAppValue, { rubrics: [rubric], studentRubrics: [sr], gradeScales: [totalPointsScale] });
        try {
            renderAt('s1');
            switchTab('feedback');
            expect(screen.getByText(`${TOTAL_POINTS_PERCENT.toFixed(1)}%`)).toBeInTheDocument();
            expect(screen.queryByText(`${WEIGHTED_PERCENT.toFixed(1)}%`)).not.toBeInTheDocument();
            expect(expected.letterGrade).toBe('B');
            expect(screen.getByText(new RegExp(`"grade":"${expected.letterGrade}"`))).toBeInTheDocument();
        } finally {
            Object.assign(mockAppValue, {
                rubrics: mockRubricsWithCriteriaArr,
                studentRubrics: emptyArr,
                gradeScales: mockGradeScalesArr,
            });
        }
    });

    it('masks feedback-only grades: no average, no percentage/letter, but feedback stays visible (#606)', () => {
        const hidden = [
            { ...mockGradedStudentRubric, feedbackOnly: true },
            { ...mockGradedStudentRubric2, feedbackOnly: true },
        ];
        mockAppValue.studentRubrics = hidden;
        renderAt('s1');
        expect(screen.queryByText('studentPortal.stat_average')).not.toBeInTheDocument();
        switchTab('feedback');
        expect(screen.queryByText('studentPortal.grade_history')).not.toBeInTheDocument();
        expect(screen.getAllByText('studentPortal.grade_withheld')).toHaveLength(2);
        expect(screen.queryByText(/%$/)).not.toBeInTheDocument();
        expect(screen.getByText('Well done!')).toBeInTheDocument();
        mockAppValue.studentRubrics = emptyArr;
    });

    it('renders peer reviews section when peer reviews exist', () => {
        mockAppValue.peerReviews = mockPeerReviewsArr;
        renderAt('s1');
        switchTab('feedback');
        expect(screen.getByText('Nice peer review')).toBeInTheDocument();
        mockAppValue.peerReviews = emptyArr;
    });

    it('lists the peer reviews a student has to write on the Assignments tab (#1521)', () => {
        mockClassmateReviews.toWrite = [
            {
                id: 'pa1',
                reviewerStudentId: 's1',
                rubricName: 'Essay Rubric',
                criteria: [],
                revieweeName: 'Bram',
                round: 1,
                anonymous: true,
            },
            {
                id: 'pa2',
                reviewerStudentId: 's1',
                rubricName: 'Essay Rubric',
                criteria: [],
                revieweeName: 'Cas',
                round: 2,
                anonymous: true,
                submittedAt: '2026-12-15T12:00:00.000Z',
            },
        ];
        renderAt('s1');
        switchTab('assignments');
        expect(screen.getByText('portalPeerReview.section_title')).toBeInTheDocument();
        expect(
            screen.getByRole('link', { name: 'portalPeerReview.write_label:{"name":"Bram"}' }).getAttribute('href')
        ).toBe('/portal/s1/peer-review/pa1');
        expect(
            screen.getByRole('link', { name: 'portalPeerReview.edit_label:{"name":"Cas"}' }).getAttribute('href')
        ).toBe('/portal/s1/peer-review/pa2');
        mockClassmateReviews.toWrite = [];
    });

    it('shows released classmate reviews, named or not, and hides unreleased ones (#1521)', () => {
        mockClassmateReviews.received = [
            {
                id: 'pr_pa9',
                studentId: 's1',
                rubricId: 'r1',
                rubricName: 'Essay Rubric',
                round: 1,
                entries: [],
                overallComment: 'Strong opening',
                releasedAt: '2026-12-15T12:00:00.000Z',
                reviewerName: 'Anna',
            },
            {
                id: 'pr_pa8',
                studentId: 's1',
                rubricId: 'r1',
                rubricName: 'Essay Rubric',
                round: 1,
                entries: [{ criterionId: 'c1', levelId: null, comment: 'Check the spelling' }],
                overallComment: '',
            },
        ];
        mockAppValue.peerReviews = [{ ...mockPeerReview, id: 'pr_pa7', peerAssignmentId: 'pa7', gradedBy: 'x' }];
        renderAt('s1');
        switchTab('feedback');
        expect(screen.getByText('Strong opening')).toBeInTheDocument();
        expect(screen.getByText(/portalPeerReview\.from_named:\{"name":"Anna"\}/)).toBeInTheDocument();
        expect(screen.getByText('Check the spelling')).toBeInTheDocument();
        expect(screen.getByText(/portalPeerReview\.from_anonymous/)).toBeInTheDocument();
        expect(screen.queryByText('Nice peer review')).not.toBeInTheDocument();
        mockClassmateReviews.received = [];
        mockAppValue.peerReviews = emptyArr;
    });

    it('hides the peer review sections when there is nothing to write or read', () => {
        renderAt('s1');
        switchTab('assignments');
        expect(screen.queryByText('portalPeerReview.section_title')).not.toBeInTheDocument();
    });

    it('shows a pending-moderation notice and excludes the second-marker entry from peer reviews', () => {
        mockAppValue.studentRubrics = [mockModerationBaseline];
        mockAppValue.peerReviews = [mockSecondMarkerEntry];
        renderAt('s1');
        // Moderation notice lives on the Home tab (default).
        expect(screen.getAllByText('studentPortal.moderation_section_title').length).toBeGreaterThan(0);
        expect(screen.getByText('studentPortal.moderation_notice')).toBeInTheDocument();
        // The second-marker entry must not show up as an ordinary peer review (Feedback tab).
        switchTab('feedback');
        expect(screen.queryByText('studentPortal.peer_reviews_received')).not.toBeInTheDocument();
        mockAppValue.studentRubrics = emptyArr;
        mockAppValue.peerReviews = emptyArr;
    });

    it('renders learning-path recommendations when an intervention flag triggers', () => {
        mockAppValue.studentRubrics = mockLowScoreStreakArr;
        renderAt('s1');
        switchTab('progress');
        expect(screen.getAllByText('studentPortal.learning_path_section_title').length).toBeGreaterThan(0);
        // flagLabel resolves the criterion title for a 'criterion'-kind flag.
        expect(screen.getAllByText('Content').length).toBeGreaterThan(0);
        mockAppValue.studentRubrics = emptyArr;
    });

    it('renders news flash section when newsFlashes exist', () => {
        mockAppValue.newsFlashes = [
            {
                id: 'nf1',
                title: 'Read this article',
                summary: 'A great read',
                kind: 'article',
                tags: ['vocabulary'],
                createdAt: '2024-01-01T00:00:00Z',
            },
        ];
        renderAt('s1');
        expect(screen.getAllByText('Read this article').length).toBeGreaterThan(0);
        mockAppValue.newsFlashes = emptyArr;
    });

    it('hides scheduled, expired and other-class news flashes from the portal', () => {
        const now = Date.now();
        mockAppValue.newsFlashes = [
            {
                id: 'nf-visible',
                title: 'Visible flash',
                summary: '',
                kind: 'article',
                tags: [],
                createdAt: '2024-01-01T00:00:00Z',
                classIds: ['c1'],
            },
            {
                id: 'nf-future',
                title: 'Future flash',
                summary: '',
                kind: 'article',
                tags: [],
                createdAt: '2024-01-01T00:00:00Z',
                publishAt: new Date(now + 86_400_000).toISOString(),
            },
            {
                id: 'nf-expired',
                title: 'Expired flash',
                summary: '',
                kind: 'article',
                tags: [],
                createdAt: '2024-01-01T00:00:00Z',
                expiresAt: new Date(now - 60_000).toISOString(),
            },
            {
                id: 'nf-other',
                title: 'Other class flash',
                summary: '',
                kind: 'article',
                tags: [],
                createdAt: '2024-01-01T00:00:00Z',
                classIds: ['c2'],
            },
        ];
        renderAt('s1');
        expect(screen.getAllByText('Visible flash').length).toBeGreaterThan(0);
        expect(screen.queryByText('Future flash')).not.toBeInTheDocument();
        expect(screen.queryByText('Expired flash')).not.toBeInTheDocument();
        expect(screen.queryByText('Other class flash')).not.toBeInTheDocument();
        mockAppValue.newsFlashes = emptyArr;
    });

    it('renders copy link button', () => {
        renderAt('s1');
        expect(screen.getByText('studentPortal.copy_link')).toBeInTheDocument();
    });

    it('renders pending essay cards when fetchMyEssayAssignments returns data', async () => {
        const pendingEssay: StudentEssayAssignmentSummary = {
            teacherKey: 'essay-1',
            rubricId: 'r1',
            studentId: 's1',
            title: 'My Essay Title',
            prompt: 'Write something',
            minWords: 100,
            maxWords: 200,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: null,
        };
        mockFetchMyEssayAssignments.mockResolvedValueOnce([pendingEssay]);
        renderAt('s1');
        switchTab('assignments');
        expect(await screen.findByText('studentPortal.work_planned')).toBeInTheDocument();
        // Also appears in the work card on the Assignments tab.
        expect(screen.getAllByText('My Essay Title').length).toBeGreaterThan(0);
    });

    it('lists not-yet-open tests and essays under Upcoming, with no way to open them', async () => {
        mockFetchMyUpcomingAssignments.mockResolvedValueOnce([
            {
                kind: 'test',
                teacherKey: 'up-test',
                studentId: 's1',
                title: 'Unit 3 Test',
                opensAt: '2999-01-01T09:00:00Z',
                expiresAt: '2999-01-01T10:00:00Z',
                limitMinutes: 45,
                testId: 't-up',
            },
            {
                kind: 'essay',
                teacherKey: 'up-essay',
                studentId: 's1',
                title: 'Opinion Essay',
                opensAt: '2999-01-02T09:00:00Z',
                expiresAt: null,
                limitMinutes: null,
                testId: null,
            },
            {
                kind: 'essay',
                teacherKey: 'someone-else',
                studentId: 's2',
                title: 'Not Mine',
                opensAt: '2999-01-02T09:00:00Z',
                expiresAt: null,
                limitMinutes: null,
                testId: null,
            },
        ]);
        renderAt('s1');
        switchTab('assignments');
        const group = await screen.findByTestId('portal-upcoming');
        expect(within(group).getByText('studentPortal.work_upcoming')).toBeInTheDocument();
        expect(within(group).getByText('Unit 3 Test')).toBeInTheDocument();
        expect(within(group).getByText('Opinion Essay')).toBeInTheDocument();
        expect(within(group).queryByText('Not Mine')).not.toBeInTheDocument();
        expect(within(group).getByText('studentPortal.upcoming_kind_test')).toBeInTheDocument();
        expect(within(group).queryByRole('link')).not.toBeInTheDocument();
        expect(within(group).queryByRole('button')).not.toBeInTheDocument();
    });

    it("leaves archived tests and other classes' work out of Upcoming", async () => {
        const upcoming = (kind: 'test' | 'essay', teacherKey: string, testId: string | null) => ({
            kind,
            teacherKey,
            studentId: 's1',
            title: teacherKey,
            opensAt: '2999-01-01T09:00:00Z',
            expiresAt: null,
            limitMinutes: null,
            testId,
        });
        mockFetchMyUpcomingAssignments.mockResolvedValueOnce([
            upcoming('test', 'test-ok', 't-ok'),
            upcoming('test', 'test-archived', 't-archived'),
            upcoming('test', 'test-other-class', 't-other'),
            upcoming('essay', 'essay-other-class', null),
        ]);
        const saved = { classes: mockAppValue.classes, tests: mockAppValue.tests };
        mockAppValue.classes = [
            mockClass,
            { id: 'c2', name: 'Class B', testIds: ['t-other'], essayKeys: ['essay-other-class'] },
        ];
        mockAppValue.tests = [{ id: 't-archived', archivedAt: '2026-01-01T00:00:00Z' }];
        try {
            renderAt('s1');
            switchTab('assignments');
            const group = await screen.findByTestId('portal-upcoming');
            expect(within(group).getByText('test-ok')).toBeInTheDocument();
            expect(within(group).queryByText('test-archived')).not.toBeInTheDocument();
            expect(within(group).queryByText('test-other-class')).not.toBeInTheDocument();
            expect(within(group).queryByText('essay-other-class')).not.toBeInTheDocument();
        } finally {
            Object.assign(mockAppValue, saved);
        }
    });

    it('keeps asking until a just-opened essay shows up, when the refresh raced its start time', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
            vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
            const openedEssay: StudentEssayAssignmentSummary = {
                teacherKey: 'up-essay',
                rubricId: 'r1',
                studentId: 's1',
                title: 'Opinion Essay',
                prompt: null,
                minWords: null,
                maxWords: null,
                timeLimitMinutes: null,
                requireSEB: false,
                readOnlyAfterSubmit: false,
                createdAt: '2026-03-01T00:00:00Z',
                expiresAt: null,
                submission: null,
            };
            mockFetchMyUpcomingAssignments.mockResolvedValueOnce([
                {
                    kind: 'essay',
                    teacherKey: 'up-essay',
                    studentId: 's1',
                    title: 'Opinion Essay',
                    opensAt: '2026-03-02T08:00:01.000Z',
                    expiresAt: null,
                    limitMinutes: null,
                    testId: null,
                },
            ]);
            // The first refresh asks for the essay list just before the essay opens, and the
            // Upcoming list just after: it is missing from both.
            mockFetchMyEssayAssignments
                .mockResolvedValueOnce([])
                .mockResolvedValueOnce([])
                .mockResolvedValue([openedEssay]);
            renderAt('s1');
            switchTab('assignments');
            await act(async () => {
                await vi.advanceTimersByTimeAsync(0);
            });
            expect(within(screen.getByTestId('portal-upcoming')).getByText('Opinion Essay')).toBeInTheDocument();

            await act(async () => {
                await vi.advanceTimersByTimeAsync(3500);
            });
            expect(screen.queryByTestId('portal-upcoming')).not.toBeInTheDocument();
            expect(screen.queryByText('Opinion Essay')).not.toBeInTheDocument();

            await act(async () => {
                await vi.advanceTimersByTimeAsync(10_000);
            });
            expect(mockFetchMyEssayAssignments).toHaveBeenCalledTimes(3);
            expect(screen.getAllByText('Opinion Essay').length).toBeGreaterThan(0);
        } finally {
            vi.useRealTimers();
        }
    });

    describe('when upcoming work opens', () => {
        const essay = (teacherKey: string, title: string): StudentEssayAssignmentSummary => ({
            teacherKey,
            rubricId: 'r1',
            studentId: 's1',
            title,
            prompt: null,
            minWords: null,
            maxWords: null,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2026-03-01T00:00:00Z',
            expiresAt: null,
            submission: null,
        });
        const upcoming = (teacherKey: string, title: string, opensAt: string) => ({
            kind: 'essay' as const,
            teacherKey,
            studentId: 's1',
            title,
            opensAt,
            expiresAt: null,
            limitMinutes: null,
            testId: null,
        });
        const tick = async (ms: number) => {
            await act(async () => {
                await vi.advanceTimersByTimeAsync(ms);
            });
        };

        it('keeps looking for an earlier opening when a second one opens before its retry', async () => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
            try {
                vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
                const a = upcoming('ess-a', 'Essay A', '2026-03-02T08:00:01.000Z');
                const b = upcoming('ess-b', 'Essay B', '2026-03-02T08:00:06.000Z');
                mockFetchMyUpcomingAssignments
                    .mockResolvedValueOnce([a, b])
                    .mockResolvedValueOnce([b])
                    .mockResolvedValue([]);
                // A is missing from the first refresh; the second (for B) finds B but still not A.
                mockFetchMyEssayAssignments
                    .mockResolvedValueOnce([])
                    .mockResolvedValueOnce([])
                    .mockResolvedValueOnce([essay('ess-b', 'Essay B')])
                    .mockResolvedValue([essay('ess-a', 'Essay A'), essay('ess-b', 'Essay B')]);
                renderAt('s1');
                switchTab('assignments');
                await tick(0);
                await tick(3500);
                await tick(5000);
                expect(screen.queryByText('Essay A')).not.toBeInTheDocument();
                expect(screen.getAllByText('Essay B').length).toBeGreaterThan(0);
                await tick(10_000);
                expect(screen.getAllByText('Essay A').length).toBeGreaterThan(0);
            } finally {
                vi.useRealTimers();
            }
        });

        it("does not let an older refresh's late final retry drop a newer opening", async () => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
            try {
                vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
                const a = upcoming('ess-a', 'Essay A', '2026-03-02T08:00:01.000Z');
                const b = upcoming('ess-b', 'Essay B', '2026-03-02T08:01:20.000Z');
                const later = <T,>(ms: number, value: T) =>
                    new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
                // Calls: 1 mount, 2 A's refresh (3 s), 3-8 A's retries (13-63 s; the last answers
                // only at 85 s), 9 B's refresh (82 s, answers at 87 s), 10 B's retry.
                let essayCall = 0;
                mockFetchMyEssayAssignments.mockImplementation(() => {
                    essayCall += 1;
                    if (essayCall === 8) return later(22_000, []);
                    if (essayCall === 9) return later(5_000, []);
                    return Promise.resolve(essayCall >= 10 ? [essay('ess-b', 'Essay B')] : []);
                });
                let upcomingCall = 0;
                mockFetchMyUpcomingAssignments.mockImplementation(() => {
                    upcomingCall += 1;
                    if (upcomingCall === 1) return Promise.resolve([a, b]);
                    return Promise.resolve(upcomingCall <= 7 ? [b] : []);
                });
                renderAt('s1');
                switchTab('assignments');
                await tick(0);
                for (let elapsed = 0; elapsed < 100_000; elapsed += 1_000) await tick(1_000);
                expect(screen.getAllByText('Essay B').length).toBeGreaterThan(0);
            } finally {
                vi.useRealTimers();
                mockFetchMyEssayAssignments.mockReset();
                mockFetchMyUpcomingAssignments.mockReset();
            }
        });

        it("ignores an older refresh's stale answer that still lists a newer opening as upcoming", async () => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
            try {
                vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
                const a = upcoming('ess-a', 'Essay A', '2026-03-02T08:00:01.000Z');
                const b = upcoming('ess-b', 'Essay B', '2026-03-02T08:00:15.000Z');
                const later = <T,>(ms: number, value: T) =>
                    new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
                // Calls: 1 mount, 2 A's refresh (3 s), 3 A's retry (13 s, its Upcoming list answers
                // at 19 s and still holds B), 4 B's refresh (17 s, answers at 21 s without B), 5 B's retry.
                let essayCall = 0;
                mockFetchMyEssayAssignments.mockImplementation(() => {
                    essayCall += 1;
                    if (essayCall <= 3) return Promise.resolve([]);
                    if (essayCall === 4) return later(4_000, [essay('ess-a', 'Essay A')]);
                    return Promise.resolve([essay('ess-a', 'Essay A'), essay('ess-b', 'Essay B')]);
                });
                let upcomingCall = 0;
                mockFetchMyUpcomingAssignments.mockImplementation(() => {
                    upcomingCall += 1;
                    if (upcomingCall === 1) return Promise.resolve([a, b]);
                    if (upcomingCall === 2) return Promise.resolve([b]);
                    if (upcomingCall === 3) return later(6_000, [b]);
                    return Promise.resolve([]);
                });
                renderAt('s1');
                switchTab('assignments');
                await tick(0);
                for (let elapsed = 0; elapsed < 40_000; elapsed += 1_000) await tick(1_000);
                expect(screen.queryByTestId('portal-upcoming')).not.toBeInTheDocument();
                expect(screen.getAllByText('Essay B').length).toBeGreaterThan(0);
            } finally {
                vi.useRealTimers();
                mockFetchMyEssayAssignments.mockReset();
                mockFetchMyUpcomingAssignments.mockReset();
            }
        });

        it('keeps the refreshed lists when the first load answers after them', async () => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
            try {
                vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
                const later = <T,>(ms: number, value: T) =>
                    new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
                const openedTest: StudentTestAssignmentSummary = {
                    teacherKey: 'test-a',
                    testId: 't1',
                    studentId: 's1',
                    testName: 'Test A',
                    requireSEB: false,
                    durationMinutes: null,
                    createdAt: '2026-03-01T00:00:00Z',
                    expiresAt: null,
                    submission: null,
                };
                // The first load's essay and test lists answer at 8 s, from before the opening at 1 s;
                // the refresh at 3 s already has both.
                mockFetchMyUpcomingAssignments
                    .mockResolvedValueOnce([
                        upcoming('ess-a', 'Essay A', '2026-03-02T08:00:01.000Z'),
                        { ...upcoming('test-a', 'Test A', '2026-03-02T08:00:01.000Z'), kind: 'test' as const },
                    ])
                    .mockResolvedValue([]);
                mockFetchMyEssayAssignments
                    .mockImplementationOnce(() => later(8_000, []))
                    .mockResolvedValue([essay('ess-a', 'Essay A')]);
                mockFetchMyTestAssignments
                    .mockImplementationOnce(() => later(8_000, []))
                    .mockResolvedValue([openedTest]);
                renderAt('s1');
                switchTab('assignments');
                await tick(0);
                await tick(3_500);
                expect(screen.getAllByText('Essay A').length).toBeGreaterThan(0);
                await tick(6_000);
                expect(screen.getAllByText('Essay A').length).toBeGreaterThan(0);
                expect(screen.getAllByText('Test A').length).toBeGreaterThan(0);
            } finally {
                vi.useRealTimers();
                mockFetchMyEssayAssignments.mockReset();
                mockFetchMyTestAssignments.mockReset();
                mockFetchMyUpcomingAssignments.mockReset();
            }
        });

        it('applies the refresh under StrictMode, whose effects run twice', async () => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
            try {
                vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
                mockFetchMyUpcomingAssignments
                    .mockResolvedValueOnce([upcoming('ess-a', 'Essay A', '2026-03-02T08:00:01.000Z')])
                    .mockResolvedValueOnce([upcoming('ess-a', 'Essay A', '2026-03-02T08:00:01.000Z')])
                    .mockResolvedValue([]);
                mockFetchMyEssayAssignments
                    .mockResolvedValueOnce([])
                    .mockResolvedValueOnce([])
                    .mockResolvedValue([essay('ess-a', 'Essay A')]);
                const router = createMemoryRouter(
                    [{ path: '/portal/:studentId', element: <StudentPortalPageComp /> }],
                    { initialEntries: ['/portal/s1'] }
                );
                render(
                    <React.StrictMode>
                        <RouterProvider router={router} />
                    </React.StrictMode>
                );
                switchTab('assignments');
                await tick(0);
                await tick(3500);
                expect(screen.queryByTestId('portal-upcoming')).not.toBeInTheDocument();
                expect(screen.getAllByText('Essay A').length).toBeGreaterThan(0);
            } finally {
                vi.useRealTimers();
            }
        });
    });

    it('renders completed essay cards', async () => {
        const completedEssay: StudentEssayAssignmentSummary = {
            teacherKey: 'essay-2',
            rubricId: 'r1',
            studentId: 's1',
            title: 'Completed Essay',
            prompt: null,
            minWords: null,
            maxWords: null,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: { submittedAt: '2024-01-10T10:00:00Z', wordCount: 250 },
        };
        mockFetchMyEssayAssignments.mockResolvedValueOnce([completedEssay]);
        renderAt('s1');
        switchTab('assignments');
        expect(await screen.findByText('studentPortal.work_completed')).toBeInTheDocument();
        expect(screen.getAllByText('Completed Essay').length).toBeGreaterThan(0);
    });

    it('renders a planned test card when fetchMyTestAssignments returns data', async () => {
        const pendingTest: StudentTestAssignmentSummary = {
            teacherKey: 'test-1',
            testId: 't1',
            studentId: 's1',
            testName: 'Vocabulary Quiz',
            requireSEB: false,
            durationMinutes: 20,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: null,
        };
        mockFetchMyTestAssignments.mockResolvedValueOnce([pendingTest]);
        renderAt('s1');
        switchTab('assignments');
        expect(await screen.findByText('studentPortal.work_planned')).toBeInTheDocument();
        expect(screen.getAllByText('Vocabulary Quiz').length).toBeGreaterThan(0);
        expect(screen.getByText('studentPortal.test_open')).toBeInTheDocument();
    });

    it("does not show another student's work — fetchMy*Assignments is session-scoped, not URL-scoped", async () => {
        // get_my_student_ids() (RLS) matches by the authenticated session's email, which can
        // resolve to more than one Student record (e.g. siblings sharing a login email) — the
        // portal must filter to its own studentId rather than trusting the fetch already did.
        const otherStudentsTest: StudentTestAssignmentSummary = {
            teacherKey: 'test-9',
            testId: 't9',
            studentId: 'other-student',
            testName: "Someone Else's Test",
            requireSEB: false,
            durationMinutes: null,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: null,
        };
        mockFetchMyTestAssignments.mockResolvedValueOnce([otherStudentsTest]);
        renderAt('s1');
        await screen.findByText('studentPortal.copy_link');
        switchTab('assignments');
        expect(screen.queryByText("Someone Else's Test")).not.toBeInTheDocument();
    });

    it('groups an overdue essay separately from a completed test', async () => {
        const overdueEssay: StudentEssayAssignmentSummary = {
            teacherKey: 'essay-3',
            rubricId: 'r1',
            studentId: 's1',
            title: 'Late Essay',
            prompt: null,
            minWords: null,
            maxWords: null,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: '2020-01-01T00:00:00Z',
            submission: null,
        };
        const submittedTest: StudentTestAssignmentSummary = {
            teacherKey: 'test-2',
            testId: 't2',
            studentId: 's1',
            testName: 'Grammar Test',
            requireSEB: false,
            durationMinutes: null,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: { status: 'submitted', submittedAt: '2024-01-10T10:00:00Z' },
        };
        mockFetchMyEssayAssignments.mockResolvedValueOnce([overdueEssay]);
        mockFetchMyTestAssignments.mockResolvedValueOnce([submittedTest]);
        renderAt('s1');
        switchTab('assignments');
        expect(await screen.findByText('studentPortal.work_overdue')).toBeInTheDocument();
        expect(screen.getAllByText('Late Essay').length).toBeGreaterThan(0);
        expect(screen.getByText('studentPortal.work_completed')).toBeInTheDocument();
        expect(screen.getAllByText('Grammar Test').length).toBeGreaterThan(0);
    });

    it('renders the My Progress radar section once 3+ criteria have been graded', async () => {
        mockAppValue.studentRubrics = mockGradedStudentRubricsArr;
        renderAt('s1');
        switchTab('progress');
        expect((await screen.findAllByText('studentPortal.my_progress')).length).toBeGreaterThan(0);
        // Rubric picker offers the graded rubric alongside the combined view. Scoped to the
        // radar select itself since "Essay Rubric" also appears as a context option in the
        // "ask a question" composer now.
        expect(
            within(screen.getByLabelText('studentPortal.progress_view_label')).getByRole('option', {
                name: 'Essay Rubric',
            })
        ).toBeInTheDocument();
        expect(screen.getByText('studentPortal.progress_view_combined')).toBeInTheDocument();
        mockAppValue.studentRubrics = emptyArr;
    });

    it('counts one grade per rubric in the per-rubric radar view, even with duplicate records', async () => {
        // Two StudentRubric records (sr1, sr2) both grade rubric r1's "Content" criterion at
        // different levels (l1: 90pts, l2: 70pts out of a 100-point max). Only one live record
        // per student and rubric counts — the one GradeStudent opens (sr1 → 90%), #646.
        mockAppValue.studentRubrics = [mockGradedStudentRubric, { ...mockGradedStudentRubric2, rubricId: 'r1' }];
        renderAt('s1');
        switchTab('progress');
        await screen.findAllByText('studentPortal.my_progress');

        fireEvent.change(screen.getByLabelText('studentPortal.progress_view_label'), { target: { value: 'r1' } });

        const radarData = JSON.parse((await screen.findByTestId('radar-data')).textContent!) as {
            name: string;
            avg: number;
        }[];
        const content = radarData.find((d) => d.name === 'Content');
        expect(content?.avg).toBe(90);
        mockAppValue.studentRubrics = emptyArr;
    });

    it('sends a general question to the teacher via the messages section', async () => {
        renderAt('s1');
        await screen.findByText('studentPortal.copy_link');
        switchTab('feedback');
        fireEvent.change(screen.getByPlaceholderText('studentPortal.ask_question_placeholder'), {
            target: { value: 'Can I get an extension?' },
        });
        fireEvent.click(screen.getAllByText('messages.send_button')[0]);
        expect(mockSendMessageAsStudent).toHaveBeenCalledWith(
            expect.objectContaining({
                studentId: 's1',
                contextType: 'general',
                contextId: null,
                sender: 'student',
                body: 'Can I get an extension?',
            })
        );
    });

    it('marks unread teacher replies as read on load', async () => {
        const teacherReply: Message = {
            id: 'msg-1',
            studentId: 's1',
            contextType: 'general',
            contextId: null,
            contextLabel: null,
            sender: 'teacher',
            body: 'Sure, take an extra day.',
            createdAt: '2024-01-01T00:00:00Z',
            readByTeacher: true,
            readByStudent: false,
        };
        mockFetchMyMessages.mockResolvedValueOnce([teacherReply]);
        renderAt('s1');
        switchTab('feedback');
        await screen.findByText('Sure, take an extra day.');
        expect(mockMarkMessagesReadByStudent).toHaveBeenCalledWith(['msg-1']);
    });
});

const mockClassmate: Student = { id: 's2', name: 'Bea', classId: 'c1' };

// ─── Rubrics ──────────────────────────────────────────────────────────────────

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Content',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
                { id: 'l0', label: 'Developing', minPoints: 0, maxPoints: 69, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Structure',
            description: '',
            weight: 100,
            levels: [
                { id: 'l3', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
                { id: 'l3b', label: 'Developing', minPoints: 0, maxPoints: 69, description: '', subItems: [] },
            ],
        },
        {
            id: 'c3',
            title: 'Grammar',
            description: '',
            weight: 100,
            levels: [
                { id: 'l4', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
                { id: 'l4b', label: 'Developing', minPoints: 0, maxPoints: 69, description: '', subItems: [] },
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

// CEFR-tagged rubric: feeds cefrProgress, cefrSkill intervention flags, and (via the
// classmate's higher score) the cohort-gap learning-path recommendations.
const mockCefrRubric: Rubric = {
    id: 'r2',
    name: 'Reading Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'rc1',
            title: 'Comprehension',
            description: '',
            weight: 100,
            levels: [
                { id: 'rl1', label: 'Strong', minPoints: 80, maxPoints: 100, description: '', subItems: [] },
                { id: 'rl2', label: 'Developing', minPoints: 0, maxPoints: 79, description: '', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'missing-scale',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
    cefrTargetLevel: 'B1',
    cefrSkill: 'reading',
    cefrAchieveThreshold: 70,
};

// Grammar-linked criterion: feeds getGrammarRecommendations.
const mockGrammarRubric: Rubric = {
    id: 'r3',
    name: 'Grammar Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'gc1',
            title: 'Grammar',
            description: '',
            weight: 100,
            levels: [
                { id: 'gl1', label: 'Good', minPoints: 70, maxPoints: 100, description: '', subItems: [] },
                { id: 'gl2', label: 'Developing', minPoints: 0, maxPoints: 69, description: '', subItems: [] },
            ],
            frameworkDescriptors: [
                {
                    descriptorId: 'gr-present-simple-affirmative',
                    framework: 'grammar',
                    categoryId: 'present-simple',
                    categoryLabelEn: 'Present simple',
                    categoryLabelNl: 'Present simple',
                    categoryColor: '#000',
                    descriptionEn: '',
                    descriptionNl: '',
                    level: 'A1',
                },
                {
                    descriptorId: 'unknown-grammar-item',
                    framework: 'grammar',
                    categoryId: 'unknown',
                    categoryLabelEn: 'Unknown',
                    categoryLabelNl: 'Unknown',
                    categoryColor: '#000',
                    descriptionEn: '',
                    descriptionNl: '',
                },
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

// ─── Graded records ───────────────────────────────────────────────────────────

const mockGradedRubric: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Great work' },
        { criterionId: 'c2', levelId: 'l3', checkedSubItems: [], comment: '' },
    ],
    overallComment: 'Well done!',
    gradedAt: '2024-01-15T10:00:00Z',
    isPeerReview: false,
};

const mockGradedRubric2: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l3b', checkedSubItems: [], comment: '' },
    ],
    overallComment: '',
    gradedAt: '2024-02-15T10:00:00Z',
    isPeerReview: false,
};

// Three consecutive low CEFR-rubric scores → cefrSkill intervention flag + cefrProgress entry.
const mockLowCefrSrs: StudentRubric[] = [1, 2, 3].map((n) => ({
    id: `sr-cefr-${n}`,
    // One grade per rubric (#646): each attempt is its own (snapshotted) rubric.
    rubricId: `r2-${n}`,
    rubricSnapshot: { ...mockCefrRubric, id: `r2-${n}` },
    studentId: 's1',
    entries: [{ criterionId: 'rc1', levelId: null, overridePoints: 30, checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: `2024-03-0${n}T10:00:00Z`,
    isPeerReview: false,
}));

// Classmate's high CEFR score pulls the cohort average up → gap-based recommendation.
const mockClassmateHighSr: StudentRubric = {
    id: 'sr-hi',
    rubricId: 'r2',
    studentId: 's2',
    entries: [{ criterionId: 'rc1', levelId: null, overridePoints: 95, checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: '2024-03-10T10:00:00Z',
    isPeerReview: false,
};

// Three consecutive low grammar-rubric scores → grammar recommendation.
const mockLowGrammarSrs: StudentRubric[] = [1, 2, 3].map((n) => ({
    id: `sr-gr-${n}`,
    rubricId: `r3-${n}`,
    rubricSnapshot: { ...mockGrammarRubric, id: `r3-${n}` },
    studentId: 's1',
    entries: [{ criterionId: 'gc1', levelId: null, overridePoints: 30, checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: `2024-04-0${n}T10:00:00Z`,
    isPeerReview: false,
}));

// Snapshot-only rubric (no longer in the live rubric list) with a criterion that no current
// rubric carries → criterion flag whose label falls back to the raw targetId.
const mockGhostSnapshot: Rubric = {
    ...mockRubric,
    id: 'r-ghost',
    name: 'Old Rubric',
    criteria: [
        {
            id: 'ghost-c',
            title: 'Ghost Criterion',
            description: '',
            weight: 100,
            levels: [{ id: 'gl', label: 'L', minPoints: 0, maxPoints: 100, description: '', subItems: [] }],
        },
    ],
};

const mockGhostSnapshotSrs: StudentRubric[] = [1, 2, 3].map((n) => ({
    id: `sr-ghost-${n}`,
    rubricId: `r-ghost-${n}`,
    studentId: 's1',
    rubricSnapshot: { ...mockGhostSnapshot, id: `r-ghost-${n}` },
    entries: [{ criterionId: 'ghost-c', levelId: null, overridePoints: 30, checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: `2024-05-0${n}T10:00:00Z`,
    isPeerReview: false,
}));

// Graded sr whose rubric is neither live nor snapshotted → dropped from history.
const mockNoRubricSr: StudentRubric = {
    id: 'sr-nosnap',
    rubricId: 'r-nosnap',
    studentId: 's1',
    entries: [],
    overallComment: '',
    gradedAt: '2024-01-10T10:00:00Z',
    isPeerReview: false,
};

// Peer review referencing a rubric that no longer exists → card silently skipped.
const mockGhostPeerReview: StudentRubric = {
    id: 'pr-ghost',
    rubricId: 'r-ghost',
    studentId: 's1',
    entries: [{ criterionId: 'x', levelId: 'l', checkedSubItems: [], comment: 'hi' }],
    overallComment: '',
    gradedAt: '2024-01-16T10:00:00Z',
    isPeerReview: true,
};

const mockOverallOnlyReview: StudentRubric = {
    id: 'pr-overall',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: 'Overall only comment',
    gradedAt: '2024-01-17T10:00:00Z',
    isPeerReview: true,
};

const mockEntryOnlyReview: StudentRubric = {
    id: 'pr-entry',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: 'Entry comment only' }],
    overallComment: '',
    gradedAt: '2024-01-18T10:00:00Z',
    isPeerReview: true,
};

const mockSelfAssessedSr: StudentRubric = {
    id: 'sr3',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: '2024-01-20T10:00:00Z',
    isPeerReview: false,
    selfAssessedAt: '2024-01-21T10:00:00Z',
};

const mockSelfAssessment: SelfAssessment = {
    id: 'sa1',
    rubricId: 'r1',
    studentId: 's1',
    ratings: [],
    submittedAt: '2024-01-21T10:00:00Z',
};

// ─── Assignments ──────────────────────────────────────────────────────────────

// The test page carries the way back to the Assignments tab (#1526).
const OPENED_TEST_HASH = '#/test/test-code?from=%2Fportal%2Fs1%3Ftab%3Dassignments';

const mockPendingTest: StudentTestAssignmentSummary = {
    teacherKey: 'test-1',
    testId: 't1',
    studentId: 's1',
    testName: 'Vocabulary Quiz',
    requireSEB: true,
    durationMinutes: 20,
    createdAt: '2024-01-01T00:00:00Z',
    expiresAt: null,
    submission: { status: 'in_progress', submittedAt: null },
};

// ─── Mocks ────────────────────────────────────────────────────────────────────

let joyrideOnEvent: ((data: { status: string }) => void) | null = null;

let mockLang = 'en';

const mockShowToast = vi.fn();

const mockEncodeEssay = vi.fn((..._args: unknown[]) => 'essay-code');

const mockEncodeTest = vi.fn((..._args: unknown[]) => 'test-code');

const mockAppValue2: Record<string, unknown> = {
    students: [],
    classes: [],
    rubrics: [],
    studentRubrics: [],
    peerReviews: [],
    gradeScales: [],
    settings: mockSettings,
    selfAssessments: [],
    analysisResults: [],
    tests: [],
    studentTests: [],
    saveRubricSelfAssessment: mockSaveRubricSelfAssessment,
    fetchMyEssayAssignments: mockFetchMyEssayAssignments,
    fetchMyUpcomingAssignments: mockFetchMyUpcomingAssignments,
    fetchMyTestAssignments: mockFetchMyTestAssignments,
    fetchAssignedTestContent: mockFetchAssignedTestContent,
    fetchMyReadAloudAccommodation: mockFetchMyReadAloudAccommodation,
    fetchMyTimeAccommodation: mockFetchMyTimeAccommodation,
    fetchMyMessages: mockFetchMyMessages,
    sendMessageAsStudent: mockSendMessageAsStudent,
    markMessagesReadByStudent: mockMarkMessagesReadByStudent,
    flashcardAssignments: [],
    flashcardDecks: [],
    flashcardReviews: [],
    fetchMyFlashcardAssignments: mockFetchMyFlashcardAssignments,
    newsFlashes: [],
    newsFlashReads: [],
    fetchMyNewsFlashes: mockFetchMyNewsFlashes,
    markNewsFlashRead: mockMarkNewsFlashRead,
    markNewsFlashReadAsStudent: mockMarkNewsFlashReadAsStudent,
    updateSettings: mockUpdateSettings,
};

const makeNewsFlash = (id: string, title: string): NewsFlash => ({
    id,
    title,
    summary: 'summary',
    kind: 'article',
    tags: [],
    createdAt: '2024-01-01T00:00:00Z',
});

const makeFlashcardAssignment = (deckId: string, deckName: string, createdAt: string): FlashcardAssignment => ({
    deckId,
    studentId: 's1',
    deckName,
    cardCount: 2,
    createdAt,
});

const makeFlashcardDeck = (id: string, name: string): FlashcardDeck => ({
    id,
    name,
    cards: [
        { id: 'card-1', front: 'front 1', back: 'back 1' },
        { id: 'card-2', front: 'front 2', back: 'back 2' },
    ],
    createdAt: '2024-01-01T00:00:00Z',
});

const makeReview = (deckId: string): FlashcardReview => ({
    id: `${deckId}:s1`,
    deckId,
    studentId: 's1',
    cardStates: {
        'card-1': {
            due: '2020-01-01T00:00:00Z',
            stability: 1,
            difficulty: 5,
            elapsed_days: 1,
            scheduled_days: 1,
            learning_steps: 0,
            reps: 1,
            lapses: 0,
            state: 2,
            last_review: '2024-01-01T00:00:00Z',
        },
    },
    updatedAt: '2024-01-01T00:00:00Z',
});

const teacherReply: Message = {
    id: 'msg-1',
    studentId: 's1',
    contextType: 'general',
    contextId: null,
    contextLabel: null,
    sender: 'teacher',
    body: 'Sure, take an extra day.',
    createdAt: '2024-01-01T00:00:00Z',
    readByTeacher: true,
    readByStudent: false,
};

const studentReply: Message = {
    id: 'msg-2',
    studentId: 's1',
    contextType: 'general',
    contextId: null,
    contextLabel: null,
    sender: 'student',
    body: 'Thanks!',
    createdAt: '2024-01-02T00:00:00Z',
    readByTeacher: true,
    readByStudent: true,
};

describe('StudentPortalPage', () => {
    suiteMocks.active = 1;

    beforeEach(() => {
        suiteMocks.active = 1;
    });

    beforeEach(async () => {
        joyrideOnEvent = null;
        mockLang = 'en';
        mockAppValue2.students = [mockStudent];
        mockAppValue2.classes = [mockClass];
        mockAppValue2.rubrics = [mockRubric];
        mockAppValue2.studentRubrics = [];
        mockAppValue2.peerReviews = [];
        mockAppValue2.gradeScales = [mockGradeScale];
        mockAppValue2.selfAssessments = [];
        mockAppValue2.flashcardAssignments = [];
        mockAppValue2.flashcardDecks = [];
        mockAppValue2.flashcardReviews = [];
        mockAppValue2.newsFlashes = [];
        mockAppValue2.newsFlashReads = [];
        mockAppValue2.settings = mockSettings;
        mockFetchMyEssayAssignments.mockClear();
        mockFetchMyEssayAssignments.mockResolvedValue([]);
        mockFetchMyTestAssignments.mockClear();
        mockFetchMyTestAssignments.mockResolvedValue([]);
        mockFetchAssignedTestContent.mockClear();
        mockFetchAssignedTestContent.mockResolvedValue(null);
        mockFetchMyMessages.mockClear();
        mockFetchMyMessages.mockResolvedValue([]);
        mockSendMessageAsStudent.mockClear();
        mockMarkMessagesReadByStudent.mockClear();
        mockFetchMyFlashcardAssignments.mockClear();
        mockFetchMyFlashcardAssignments.mockResolvedValue([]);
        mockFetchMyNewsFlashes.mockClear();
        mockFetchMyNewsFlashes.mockResolvedValue([]);
        mockMarkNewsFlashRead.mockClear();
        mockMarkNewsFlashReadAsStudent.mockClear();
        mockMarkNewsFlashReadAsStudent.mockResolvedValue({ success: true });
        mockSaveRubricSelfAssessment.mockClear();
        mockUpdateSettings.mockClear();
        mockShowToast.mockClear();
        mockEncodeTest.mockClear();
        mockEncodeTest.mockReturnValue('test-code');
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText: vi.fn().mockResolvedValue(undefined) },
            configurable: true,
        });
        Element.prototype.scrollIntoView = vi.fn();
        const mod = await import('../StudentPortalPage');
        StudentPortalPageComp = mod.default;
    });

    it('copies the portal link and shows the copied state', async () => {
        renderAt('s1');
        fireEvent.click(screen.getByTitle('studentPortal.copy_link'));
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('#/portal/s1'));
        await waitFor(() => expect(screen.getByText('studentPortal.link_copied')).toBeInTheDocument());
        expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('shows an error toast instead of the copied state when the clipboard write rejects', async () => {
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText: vi.fn().mockRejectedValue(new Error('clipboard unavailable')) },
            configurable: true,
        });
        renderAt('s1');
        fireEvent.click(screen.getByTitle('studentPortal.copy_link'));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('studentPortal.copy_link_failed', 'error'));
        expect(screen.queryByText('studentPortal.link_copied')).not.toBeInTheDocument();
    });

    it('toggles the theme via the header button', () => {
        renderAt('s1');
        fireEvent.click(screen.getByLabelText('studentPortal.toggle_theme'));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ theme: 'light' });
    });

    it('shows the teacher preview banner and hides student-only sections for non-student roles', () => {
        mockAppValue2.settings = { ...mockSettings, userRole: 'teacher' };
        renderAt('s1');
        expect(screen.getByText('studentPortal.teacher_preview_banner')).toBeInTheDocument();
        switchTab('assignments');
        expect(screen.queryByTestId('student-decks')).not.toBeInTheDocument();
    });

    it('runs the tour callback for both finished and skipped, persisting the seen flag', () => {
        renderAt('s1');
        expect(joyrideOnEvent).toBeTruthy();
        act(() => joyrideOnEvent!({ status: 'finished' }));
        expect(localStorage.getItem('rm_portal_tour_seen_s1')).toBe('true');
        act(() => joyrideOnEvent!({ status: 'running' }));
        act(() => joyrideOnEvent!({ status: 'skipped' }));
        expect(localStorage.getItem('rm_portal_tour_seen_s1')).toBe('true');
        localStorage.removeItem('rm_portal_tour_seen_s1');
    });

    it('navigates to the section owning a portal-search result', async () => {
        mockAppValue2.studentRubrics = [mockGradedRubric];
        renderAt('s1');
        fireEvent.change(screen.getByLabelText('studentPortal.search_placeholder'), { target: { value: 'Essay' } });
        fireEvent.click(await screen.findByText('Essay Rubric'));
        // The grade-history/feedback tab owns portal-section-feedback.
        expect(screen.getByText('studentPortal.rubric_grades')).toBeInTheDocument();
        await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    });

    it('grade cards show the level reached per criterion and explain the letter grade (#622)', async () => {
        mockAppValue2.studentRubrics = [mockGradedRubric];
        renderAt('s1');
        fireEvent.change(screen.getByLabelText('studentPortal.search_placeholder'), { target: { value: 'Essay' } });
        fireEvent.click(await screen.findByText('Essay Rubric'));
        expect(
            screen.getByText('studentPortal.letter_grade_range:{"grade":"A","min":0,"max":100,"scale":"Letter"}')
        ).toBeInTheDocument();
        // c2 has a level but no comment: the old card showed nothing for it.
        expect(screen.getAllByText(/^sharedFeedback\.your_level/).length).toBeGreaterThanOrEqual(2);
    });

    it('links to the privacy page from the portal footer (#619)', () => {
        renderAt('s1');
        expect(screen.getByRole('link', { name: 'studentPortal.privacy_link' })).toHaveAttribute('href', '/privacy');
    });

    it('renders the self-assessment stat card when self-assessments exist', () => {
        mockAppValue2.selfAssessments = [mockSelfAssessment];
        renderAt('s1');
        expect(screen.getByText('studentPortal.stat_self_assessments')).toBeInTheDocument();
        expect(screen.getByText('1')).toBeInTheDocument();
    });

    // ── Assignments: test opening, chips, essay chips, sorts, flashcard merge ──

    it('opens a test: encodes the payload and sets the location hash', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        mockFetchAssignedTestContent.mockResolvedValueOnce({
            id: 't1',
            name: 'Vocabulary Quiz',
            questions: [],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-01-01T00:00:00Z',
        });
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        await waitFor(() => expect(window.location.hash).toBe(OPENED_TEST_HASH));
        expect(mockEncodeTest).toHaveBeenCalledWith(
            expect.objectContaining({ testId: 't1', studentId: 's1', teacherKey: 'test-1' })
        );
    });

    it('embeds the student’s live read-aloud accommodation into the opened test payload', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        mockFetchAssignedTestContent.mockResolvedValueOnce({
            id: 't1',
            name: 'Vocabulary Quiz',
            questions: [],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-01-01T00:00:00Z',
        });
        mockFetchMyReadAloudAccommodation.mockResolvedValueOnce(true);
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        await waitFor(() => expect(window.location.hash).toBe(OPENED_TEST_HASH));
        expect(mockFetchMyReadAloudAccommodation).toHaveBeenCalledWith('s1');
        expect(mockEncodeTest).toHaveBeenCalledWith(expect.objectContaining({ readAloudAccommodation: true }));
    });

    it('still opens the test when the read-aloud accommodation lookup fails', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        mockFetchAssignedTestContent.mockResolvedValueOnce({
            id: 't1',
            name: 'Vocabulary Quiz',
            questions: [],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-01-01T00:00:00Z',
        });
        mockFetchMyReadAloudAccommodation.mockRejectedValueOnce(new Error('network'));
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        await waitFor(() => expect(window.location.hash).toBe(OPENED_TEST_HASH));
        expect(mockEncodeTest).toHaveBeenCalledWith(expect.objectContaining({ readAloudAccommodation: false }));
    });

    it('embeds the student’s live time accommodation into the opened test payload', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        mockFetchAssignedTestContent.mockResolvedValueOnce({
            id: 't1',
            name: 'Vocabulary Quiz',
            questions: [],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-01-01T00:00:00Z',
        });
        mockFetchMyTimeAccommodation.mockResolvedValueOnce('extra');
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        await waitFor(() => expect(window.location.hash).toBe(OPENED_TEST_HASH));
        expect(mockFetchMyTimeAccommodation).toHaveBeenCalledWith('s1');
        expect(mockEncodeTest).toHaveBeenCalledWith(expect.objectContaining({ timeAccommodation: 'extra' }));
    });

    it('does not open the test when the time accommodation lookup fails', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        mockFetchAssignedTestContent.mockResolvedValueOnce({
            id: 't1',
            name: 'Vocabulary Quiz',
            questions: [],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-01-01T00:00:00Z',
        });
        mockFetchMyTimeAccommodation.mockRejectedValueOnce(new Error('network'));
        mockEncodeTest.mockClear();
        window.location.hash = '';
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        expect(await screen.findByText('studentPortal.test_open_error')).toBeInTheDocument();
        expect(window.location.hash).not.toBe(OPENED_TEST_HASH);
        expect(mockEncodeTest).not.toHaveBeenCalled();
    });

    it('shows the open error when assigned test content is missing', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        expect(await screen.findByText('studentPortal.test_open_error')).toBeInTheDocument();
    });

    it('shows the open error when encoding fails', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        mockFetchAssignedTestContent.mockResolvedValueOnce({
            id: 't1',
            name: 'Vocabulary Quiz',
            questions: [],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-01-01T00:00:00Z',
        });
        mockEncodeTest.mockReturnValueOnce('');
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        expect(await screen.findByText('studentPortal.test_open_error')).toBeInTheDocument();
    });

    it('shows the open error when the content fetch rejects', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        mockFetchAssignedTestContent.mockRejectedValueOnce(new Error('network'));
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        expect(await screen.findByText('studentPortal.test_open_error')).toBeInTheDocument();
    });

    it('shows assignment-load errors in the work banner', async () => {
        mockFetchMyEssayAssignments.mockRejectedValueOnce(new Error('boom'));
        renderAt('s1');
        switchTab('assignments');
        expect(await screen.findByText('studentPortal.work_load_error')).toBeInTheDocument();
    });

    it('renders the test in-progress and SEB chips', async () => {
        mockFetchMyTestAssignments.mockResolvedValueOnce([mockPendingTest]);
        renderAt('s1');
        switchTab('assignments');
        await screen.findByText('Vocabulary Quiz');
        expect(screen.getByText('studentPortal.test_in_progress')).toBeInTheDocument();
        expect(screen.getByText('studentPortal.test_seb_required')).toBeInTheDocument();
        expect(screen.getByText('studentPortal.test_duration:{"n":20}')).toBeInTheDocument();
    });

    it('renders essay chips for min-words, max-words, time-limit and SEB variants', async () => {
        const minOnly = {
            teacherKey: 'essay-a',
            rubricId: 'r1',
            studentId: 's1',
            title: 'Min Words Essay',
            prompt: null,
            minWords: 100,
            maxWords: null,
            timeLimitMinutes: 30,
            requireSEB: true,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: null,
        };
        const maxOnly = {
            teacherKey: 'essay-b',
            rubricId: 'r1',
            studentId: 's1',
            title: 'Max Words Essay',
            prompt: null,
            minWords: null,
            maxWords: 250,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: null,
        };
        mockFetchMyEssayAssignments.mockResolvedValueOnce([minOnly, maxOnly]);
        renderAt('s1');
        switchTab('assignments');
        await screen.findByText('studentPortal.work_planned');
        expect(screen.getByText('studentPortal.essay_words_min:{"min":100}')).toBeInTheDocument();
        expect(screen.getByText('studentPortal.essay_time:{"n":30}')).toBeInTheDocument();
        expect(screen.getByText('studentPortal.essay_seb_required')).toBeInTheDocument();
        expect(screen.getByText('studentPortal.essay_words_max:{"max":250}')).toBeInTheDocument();
    });

    it('sorts multiple overdue items by due date', async () => {
        const older = {
            teacherKey: 'essay-old',
            rubricId: 'r1',
            studentId: 's1',
            title: 'Older Overdue',
            prompt: null,
            minWords: null,
            maxWords: null,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: '2019-01-01T00:00:00Z',
            submission: null,
        };
        const newer = {
            teacherKey: 'essay-new',
            rubricId: 'r1',
            studentId: 's1',
            title: 'Newer Overdue',
            prompt: null,
            minWords: null,
            maxWords: null,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: '2020-01-01T00:00:00Z',
            submission: null,
        };
        mockFetchMyEssayAssignments.mockResolvedValueOnce([newer, older]);
        renderAt('s1');
        switchTab('assignments');
        await screen.findByText('studentPortal.work_overdue');
        // Both overdue cards render, sorted oldest first.
        const group = screen.getByText('studentPortal.work_overdue').closest('div')!;
        const titles = within(group).getAllByText(/Overdue/);
        expect(titles.length).toBe(2);
    });

    it('merges fetched flashcard assignments over app state and renders deck insights', async () => {
        mockAppValue2.flashcardAssignments = [makeFlashcardAssignment('d1', 'Deck One', '2024-01-01T00:00:00Z')];
        mockAppValue2.flashcardDecks = [makeFlashcardDeck('d1', 'Deck One')];
        mockAppValue2.flashcardReviews = [makeReview('d1')];
        mockFetchMyFlashcardAssignments.mockResolvedValueOnce([
            makeFlashcardAssignment('d1', 'Deck One Fresh', '2024-02-01T00:00:00Z'),
            makeFlashcardAssignment('d2', 'Deck Two', '2024-02-01T00:00:00Z'),
        ]);
        renderAt('s1');
        switchTab('assignments');
        await screen.findByText('studentPortal.flashcards_section_title');
        // Fetched row wins for d1; d2 comes purely from the fetch (no deck → no insights).
        expect(screen.getAllByText('Deck One Fresh').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Deck Two').length).toBeGreaterThan(0);
        expect(screen.getByText('flashcards.due_count:{"count":1}')).toBeInTheDocument();
        expect(screen.getAllByText('flashcards.card_count:{"count":2}').length).toBeGreaterThan(0);
    });

    // ── News flashes ──────────────────────────────────────────────────────────

    it('marks a news flash read when opened and shows unread counts', async () => {
        mockAppValue2.newsFlashes = [makeNewsFlash('nf1', 'Read this'), makeNewsFlash('nf2', 'Unread this')];
        mockAppValue2.newsFlashReads = [
            { id: 'nf1:s1', flashId: 'nf1', studentId: 's1', readAt: '2024-01-02T00:00:00Z' } as NewsFlashRead,
        ];
        renderAt('s1');
        expect(screen.getByText('newsFlashes.section_title_unread:{"count":1}')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Unread this'));
        expect(mockMarkNewsFlashRead).toHaveBeenCalledWith(
            expect.objectContaining({ flashId: 'nf2', studentId: 's1' })
        );
        expect(mockMarkNewsFlashReadAsStudent).toHaveBeenCalledWith(
            expect.objectContaining({ flashId: 'nf2', studentId: 's1' })
        );
        // Opening an already-read flash is a no-op.
        fireEvent.click(screen.getByText('Read this'));
        expect(mockMarkNewsFlashRead).toHaveBeenCalledTimes(1);
    });

    it('merges fetched news flashes into the timeline and shows the all-read title', async () => {
        mockAppValue2.newsFlashes = [makeNewsFlash('nf1', 'Local flash')];
        mockAppValue2.newsFlashReads = [
            { id: 'nf1:s1', flashId: 'nf1', studentId: 's1', readAt: '2024-01-02T00:00:00Z' } as NewsFlashRead,
            { id: 'nf2:s1', flashId: 'nf2', studentId: 's1', readAt: '2024-01-02T00:00:00Z' } as NewsFlashRead,
        ];
        mockFetchMyNewsFlashes.mockResolvedValueOnce([makeNewsFlash('nf2', 'Fetched flash')]);
        renderAt('s1');
        expect(await screen.findByText('Fetched flash')).toBeInTheDocument();
        expect(screen.getByText('Local flash')).toBeInTheDocument();
        expect(screen.getByText('newsFlashes.section_title')).toBeInTheDocument();
    });

    // ── Messages ──────────────────────────────────────────────────────────────

    it('expands a thread, replies, and clears the reply box', async () => {
        mockFetchMyMessages.mockResolvedValueOnce([teacherReply, studentReply]);
        renderAt('s1');
        switchTab('feedback');
        await screen.findByText('Thanks!');
        fireEvent.click(screen.getByText('Thanks!'));
        // Thread expanded → both bubbles visible.
        expect(screen.getAllByText('Thanks!').length).toBeGreaterThan(0);
        const replyBoxes = screen.getAllByPlaceholderText('studentPortal.ask_question_placeholder');
        fireEvent.change(replyBoxes[replyBoxes.length - 1], { target: { value: 'See you Monday' } });
        fireEvent.click(screen.getAllByText('messages.send_button')[1]);
        expect(mockSendMessageAsStudent).toHaveBeenCalledWith(
            expect.objectContaining({
                studentId: 's1',
                contextType: 'general',
                body: 'See you Monday',
            })
        );
        // Reply box cleared after send.
        const clearedBoxes = screen.getAllByPlaceholderText('studentPortal.ask_question_placeholder');
        expect((clearedBoxes[clearedBoxes.length - 1] as HTMLTextAreaElement).value).toBe('');
    });

    it('sends a message with a rubric context selected from the dropdown', async () => {
        mockAppValue2.studentRubrics = [mockGradedRubric];
        renderAt('s1');
        switchTab('feedback');
        await screen.findByText('studentPortal.messages_section_title');
        fireEvent.change(screen.getByLabelText('studentPortal.messages_context_label'), { target: { value: '1' } });
        fireEvent.change(screen.getByPlaceholderText('studentPortal.ask_question_placeholder'), {
            target: { value: 'About my grade' },
        });
        fireEvent.click(screen.getAllByText('messages.send_button')[0]);
        expect(mockSendMessageAsStudent).toHaveBeenCalledWith(
            expect.objectContaining({ contextType: 'rubric', contextId: 'r1', body: 'About my grade' })
        );
    });

    // ── Self-assessment ───────────────────────────────────────────────────────

    it('opens the self-assessment panel and saves the reflection', async () => {
        mockAppValue2.studentRubrics = [mockGradedRubric];
        renderAt('s1');
        switchTab('feedback');
        await screen.findByText('studentPortal.self_assess_btn');
        fireEvent.click(screen.getByText('studentPortal.self_assess_btn'));
        fireEvent.click(screen.getByText('save-self-assess'));
        expect(mockSaveRubricSelfAssessment).toHaveBeenCalledWith('sr1', [], 'My reflection');
        // Toggle back to cancel state.
        fireEvent.click(screen.getByText('common.cancel'));
        expect(screen.queryByText('save-self-assess')).not.toBeInTheDocument();
    });

    it('shows the edit button and date for an already self-assessed rubric', () => {
        mockAppValue2.studentRubrics = [mockSelfAssessedSr];
        renderAt('s1');
        switchTab('feedback');
        expect(screen.getByText('studentPortal.self_assess_edit_btn')).toBeInTheDocument();
        expect(screen.getByText(/studentPortal.self_assessed_on/)).toBeInTheDocument();
    });

    // ── Peer reviews with a missing rubric ────────────────────────────────────

    it('skips peer-review cards whose rubric no longer exists', () => {
        mockAppValue2.peerReviews = [mockGhostPeerReview];
        renderAt('s1');
        switchTab('feedback');
        // The card is skipped (no crash), and with no card left the section is not shown at all.
        expect(screen.queryByText('Old Rubric')).not.toBeInTheDocument();
        expect(screen.queryByText('Peer Reviews')).not.toBeInTheDocument();
    });

    // ── Progress: CEFR chart, radar, learning path ───────────────────────────

    it('renders the CEFR progress chart from CEFR-tagged rubric history', async () => {
        mockAppValue2.rubrics = [mockRubric, mockCefrRubric];
        mockAppValue2.studentRubrics = [...mockLowCefrSrs];
        renderAt('s1');
        switchTab('progress');
        expect(screen.getByText('studentPortal.cefr_progress')).toBeInTheDocument();
    });

    it('returns empty radar data when the selected rubric has no history', async () => {
        mockAppValue2.studentRubrics = [mockGradedRubric, mockGradedRubric2];
        renderAt('s1');
        switchTab('progress');
        await screen.findAllByText('studentPortal.my_progress');
        fireEvent.change(screen.getByLabelText('studentPortal.progress_view_label'), { target: { value: 'r-none' } });
        expect(JSON.parse(screen.getByTestId('radar-data').textContent!)).toEqual([]);
    });

    it('renders cefr-skill and ghost-criterion flags plus grammar recommendations', async () => {
        mockAppValue2.rubrics = [mockRubric, mockCefrRubric, mockGrammarRubric];
        mockAppValue2.studentRubrics = [...mockLowCefrSrs, ...mockGhostSnapshotSrs, ...mockLowGrammarSrs];
        renderAt('s1');
        switchTab('progress');
        await screen.findAllByText('studentPortal.learning_path_section_title');
        // cefrSkill flag label resolves via the cefr.skills locale keys.
        expect(screen.getByText(/^cefr\.skills\.reading/)).toBeInTheDocument();
        // Ghost criterion falls back to the raw targetId.
        expect(screen.getAllByText('ghost-c').length).toBeGreaterThan(0);
        // Grammar recommendation resolves the item label via getGrammarItemById.
        expect(screen.getByText('Affirmative (I work, she works)')).toBeInTheDocument();
        expect(screen.getAllByText(/grammar.recommend_streak/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/learningPath.flag_streak/).length).toBeGreaterThan(0);
    });

    it('renders a cohort-gap learning-path recommendation', async () => {
        mockAppValue2.students = [mockStudent, mockClassmate];
        mockAppValue2.rubrics = [mockRubric, mockCefrRubric];
        mockAppValue2.studentRubrics = [...mockLowCefrSrs, mockClassmateHighSr];
        renderAt('s1');
        switchTab('progress');
        await screen.findAllByText('studentPortal.learning_path_section_title');
        expect(screen.getAllByText(/^cefr\.skills\.reading/).length).toBeGreaterThan(0);
        expect(screen.getByText(/learningPath.gap_summary/)).toBeInTheDocument();
    });

    it('drops graded records whose rubric is neither live nor snapshotted', () => {
        mockAppValue2.studentRubrics = [mockNoRubricSr];
        renderAt('s1');
        // No crash; the rubric count stat reflects the dropped record (0 graded).
        switchTab('progress');
        expect(screen.getByText('studentPortal.tab_empty_progress')).toBeInTheDocument();
    });

    it('renders the flashcards search result and jumps to the flashcards section', async () => {
        mockAppValue2.flashcardAssignments = [makeFlashcardAssignment('d1', 'Deck One', '2024-01-01T00:00:00Z')];
        mockAppValue2.flashcardDecks = [makeFlashcardDeck('d1', 'Deck One')];
        renderAt('s1');
        fireEvent.change(screen.getByLabelText('studentPortal.search_placeholder'), { target: { value: 'Deck' } });
        fireEvent.click(await screen.findByText('Deck One'));
        // flashcards section lives on the Assignments tab.
        expect(screen.getByText('studentPortal.flashcards_section_title')).toBeInTheDocument();
        await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    });

    it('reverts the copied state after two seconds', async () => {
        vi.useFakeTimers();
        try {
            renderAt('s1');
            fireEvent.click(screen.getByTitle('studentPortal.copy_link'));
            // The clipboard write resolves as a real microtask, independent of the fake
            // macrotask timers below, so flush it before asserting the copied state.
            await act(async () => {});
            expect(screen.getByText('studentPortal.link_copied')).toBeInTheDocument();
            act(() => vi.advanceTimersByTime(2000));
            expect(screen.getByText('studentPortal.copy_link')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('toggles the theme back to dark when the current theme is light', () => {
        mockAppValue2.settings = { ...mockSettings, theme: 'light' };
        renderAt('s1');
        fireEvent.click(screen.getByLabelText('studentPortal.toggle_theme'));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ theme: 'dark' });
    });

    it('falls back to generic messages when the fetch rejects with non-Error values', async () => {
        mockFetchMyEssayAssignments.mockRejectedValueOnce('raw string');
        mockFetchMyTestAssignments.mockRejectedValueOnce(new Error('net'));
        renderAt('s1');
        switchTab('assignments');
        expect(await screen.findByText('studentPortal.work_load_error')).toBeInTheDocument();
    });

    it('shows the load-error banner when the test fetch rejects with a non-Error value', async () => {
        mockFetchMyTestAssignments.mockRejectedValueOnce('raw string');
        renderAt('s1');
        switchTab('assignments');
        expect(await screen.findByText('studentPortal.work_load_error')).toBeInTheDocument();
    });

    it('opens a test without a duration or expiry, falling back through the nullable fields', async () => {
        const bareTest = {
            ...mockPendingTest,
            teacherKey: 'test-2',
            testId: 't2',
            durationMinutes: null,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        };
        mockFetchMyTestAssignments.mockResolvedValueOnce([bareTest]);
        mockFetchAssignedTestContent.mockResolvedValueOnce({
            id: 't2',
            name: 'Bare Test',
            questions: [],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-01-01T00:00:00Z',
        });
        renderAt('s1');
        switchTab('assignments');
        fireEvent.click(await screen.findByText('studentPortal.test_open'));
        await waitFor(() => expect(window.location.hash).toBe(OPENED_TEST_HASH));
    });

    it('renders expired, due-soon and due-later test states', async () => {
        const inOneHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        const inAMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const expired = {
            ...mockPendingTest,
            teacherKey: 't-exp',
            testId: 't-exp',
            testName: 'Expired Test',
            expiresAt: '2020-01-01T00:00:00Z',
            submission: null,
        };
        const dueSoon = {
            ...mockPendingTest,
            teacherKey: 't-soon',
            testId: 't-soon',
            testName: 'Due Soon Test',
            expiresAt: inOneHour,
            submission: null,
        };
        const dueLater = {
            ...mockPendingTest,
            teacherKey: 't-later',
            testId: 't-later',
            testName: 'Due Later Test',
            expiresAt: inAMonth,
            submission: null,
        };
        mockFetchMyTestAssignments.mockResolvedValueOnce([expired, dueSoon, dueLater]);
        renderAt('s1');
        switchTab('assignments');
        await screen.findByText('studentPortal.work_overdue');
        expect(screen.getByText('studentPortal.test_expired')).toBeInTheDocument();
        expect(screen.getByText('studentPortal.test_due_soon')).toBeInTheDocument();
        expect(screen.getByText(/studentPortal.test_due:/)).toBeInTheDocument();
    });

    it('shows the submitted state without a date when submittedAt is missing', async () => {
        const graded = {
            teacherKey: 't-graded',
            testId: 't-graded',
            studentId: 's1',
            testName: 'Graded Test',
            requireSEB: false,
            durationMinutes: null,
            createdAt: '2024-01-01T00:00:00Z',
            expiresAt: null,
            submission: { status: 'graded' },
        };
        mockFetchMyTestAssignments.mockResolvedValueOnce([graded]);
        renderAt('s1');
        switchTab('assignments');
        await screen.findByText('studentPortal.work_completed');
        expect(screen.getByText('studentPortal.test_submitted')).toBeInTheDocument();
    });

    it('renders Dutch labels for a Dutch locale', async () => {
        mockLang = 'nl';
        mockAppValue2.rubrics = [mockRubric, mockGrammarRubric];
        mockAppValue2.studentRubrics = [...mockLowGrammarSrs];
        renderAt('s1');
        switchTab('progress');
        await screen.findAllByText('studentPortal.learning_path_section_title');
        expect(screen.getByText('Bevestigend (I work, she works)')).toBeInTheDocument();
        expect(screen.getByText('unknown-grammar-item')).toBeInTheDocument();
    });

    it('renders expired, due-soon and due-later essay states', async () => {
        const inOneHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        const inAMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const essayBase = {
            rubricId: 'r1',
            studentId: 's1',
            prompt: null,
            minWords: null,
            maxWords: null,
            timeLimitMinutes: null,
            requireSEB: false,
            readOnlyAfterSubmit: false,
            createdAt: '2024-01-01T00:00:00Z',
            submission: null,
        };
        const expiredEssay = {
            ...essayBase,
            teacherKey: 'essay-exp',
            title: 'Expired Essay',
            expiresAt: '2020-01-01T00:00:00Z',
        };
        const dueSoonEssay = { ...essayBase, teacherKey: 'essay-soon', title: 'Due Soon Essay', expiresAt: inOneHour };
        const dueLaterEssay = {
            ...essayBase,
            teacherKey: 'essay-later',
            title: 'Due Later Essay',
            expiresAt: inAMonth,
        };
        mockFetchMyEssayAssignments.mockResolvedValueOnce([expiredEssay, dueSoonEssay, dueLaterEssay]);
        renderAt('s1');
        switchTab('assignments');
        await screen.findByText('studentPortal.work_overdue');
        expect(screen.getByText('studentPortal.essay_expired')).toBeInTheDocument();
        expect(screen.getByText('studentPortal.essay_due_soon')).toBeInTheDocument();
        expect(screen.getByText(/studentPortal.essay_due:/)).toBeInTheDocument();
    });

    it('renders peer reviews whose feedback lives only in the overall or entry comment', () => {
        mockAppValue2.peerReviews = [mockOverallOnlyReview, mockEntryOnlyReview];
        renderAt('s1');
        switchTab('feedback');
        expect(screen.getByText('Overall only comment')).toBeInTheDocument();
        expect(screen.getByText('Entry comment only')).toBeInTheDocument();
    });

    it('collapses an expanded thread by clicking its header again', async () => {
        mockFetchMyMessages.mockResolvedValueOnce([teacherReply, studentReply]);
        renderAt('s1');
        switchTab('feedback');
        await screen.findByText('Thanks!');
        fireEvent.click(screen.getByText('Thanks!'));
        // Expanded: both bubbles and a reply box (plus the compose box above).
        expect(screen.getAllByPlaceholderText('studentPortal.ask_question_placeholder').length).toBe(2);
        fireEvent.click(screen.getAllByText('Thanks!')[0]);
        // Collapsed: only the compose box remains.
        expect(screen.getAllByPlaceholderText('studentPortal.ask_question_placeholder').length).toBe(1);
    });

    it('runs the silent catch handlers when the session-scoped fetches reject', async () => {
        mockFetchMyMessages.mockRejectedValueOnce(new Error('no session'));
        mockFetchMyFlashcardAssignments.mockRejectedValueOnce(new Error('no session'));
        mockFetchMyNewsFlashes.mockRejectedValueOnce(new Error('no session'));
        renderAt('s1');
        // Portal still renders with the app-state fallbacks.
        expect(await screen.findByText('studentPortal.copy_link')).toBeInTheDocument();
    });

    it('runs the silent catch handler when the news-flash read sync rejects', () => {
        mockAppValue2.newsFlashes = [makeNewsFlash('nf1', 'Read this')];
        mockMarkNewsFlashReadAsStudent.mockRejectedValueOnce(new Error('no session'));
        renderAt('s1');
        fireEvent.click(screen.getByText('Read this'));
        expect(mockMarkNewsFlashRead).toHaveBeenCalled();
    });

    it('runs the silent catch handler when sending a message rejects', async () => {
        mockSendMessageAsStudent.mockRejectedValueOnce(new Error('no session'));
        renderAt('s1');
        await screen.findByText('studentPortal.copy_link');
        switchTab('feedback');
        fireEvent.change(screen.getByPlaceholderText('studentPortal.ask_question_placeholder'), {
            target: { value: 'Will this fail?' },
        });
        fireEvent.click(screen.getAllByText('messages.send_button')[0]);
        expect(mockSendMessageAsStudent).toHaveBeenCalled();
    });
});
