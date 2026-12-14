import React from 'react';
import { render, screen, fireEvent, within, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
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
};

vi.mock('../../context/AppContext', () => ({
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
}));

vi.mock('../../context/useStore', () => ({
    useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue as never),
    useStoreActions: () => mockAppValue,
}));

vi.mock('recharts', async (importOriginal) => {
    const mod = await importOriginal<typeof import('recharts')>();
    return {
        ...mod,
        ResponsiveContainer: ({ children }: { children: React.ReactElement<{ width?: number; height?: number }> }) =>
            React.cloneElement(children, { width: 600, height: 300 }),
    };
});

vi.mock('react-joyride', () => ({
    Joyride: () => null,
    STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
}));

const mockDbState = vi.hoisted(() => ({ connected: false, userId: null as string | null }));

vi.mock('../../services/database', () => ({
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
}));

vi.mock('../../utils/shareCode', () => ({
    encodeEssayAssignment: vi.fn(() => 'test-code'),
    encodeTestAssignment: vi.fn(() => 'test-code'),
}));

vi.mock('../../components/Students/StudentDecksSection', () => ({
    default: () => React.createElement('div', { 'data-testid': 'student-decks' }),
}));
vi.mock('../../components/Statistics/CefrProgressChart', () => ({ default: () => null }));
vi.mock('../../components/Students/RubricSelfAssessPanel', () => ({ default: () => null }));
vi.mock('../../components/Statistics/CriterionRadarChart', () => ({
    default: ({ data }: { data: { name: string; avg: number }[] }) => (
        <div data-testid="radar-data">{JSON.stringify(data)}</div>
    ),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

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
        // Grade history chart lives on the Progress tab.
        switchTab('progress');
        expect(screen.getAllByText('studentPortal.grade_history').length).toBeGreaterThan(0);
        // The rubric grades list lives on the Feedback tab.
        switchTab('feedback');
        expect(screen.getAllByText('studentPortal.rubric_grades').length).toBeGreaterThan(0);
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
        switchTab('progress');
        expect(screen.queryByText('studentPortal.grade_history')).not.toBeInTheDocument();
        switchTab('feedback');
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
