import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { EssaySubmission, Message, Rubric, Student, StudentRubric, StudentTest } from '../types';
import { DEFAULT_FORMAT } from '../types';
import { useNotificationFeed } from './useNotificationFeed';

function daysAgo(n: number): string {
    return new Date(Date.now() - n * 86_400_000).toISOString();
}

let mockStudents: Student[] = [];
let mockStudentRubrics: StudentRubric[] = [];
let mockPeerReviews: StudentRubric[] = [];
let mockRubrics: Rubric[] = [];
let mockMessages: Message[] = [];
let mockStudentTests: StudentTest[] = [];
let mockEssaySubmissions: Array<
    Pick<EssaySubmission, 'teacherKey' | 'assignmentStudentId' | 'assignmentRubricId' | 'submittedAt'>
> = [];
let mockNotificationDismissals: Array<{ id: string; type: string; entityId: string; fingerprint: string }> = [];
let mockModerationThreshold: number | undefined;
const mockDismissNotification = vi.fn();
const mockMarkMessageReadByTeacher = vi.fn();

const makeAppContextMock = () => ({
    students: mockStudents,
    studentRubrics: mockStudentRubrics,
    peerReviews: mockPeerReviews,
    rubrics: mockRubrics,
    messages: mockMessages,
    tests: [{ id: 't1', name: 'Unit test' }],
    studentTests: mockStudentTests,
    essaySubmissions: mockEssaySubmissions,
    essayAssignments: [],
    notificationDismissals: mockNotificationDismissals,
    settings: { overdueReminderThreshold: 7, moderationThresholdPercent: mockModerationThreshold },
    dismissNotification: mockDismissNotification,
    markMessageReadByTeacher: mockMarkMessageReadByTeacher,
});
vi.mock('../context/useStore', () => ({
    useStoreSelector: <T>(selector: (state: ReturnType<typeof makeAppContextMock>) => T): T =>
        selector(makeAppContextMock()),
}));
vi.mock('../context/AppContext', () => ({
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
}));

const rubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'crit1',
            title: 'Argument',
            description: '',
            weight: 100,
            levels: [
                { id: 'lvl1', label: 'Poor', minPoints: 1, maxPoints: 1, description: '', subItems: [] },
                { id: 'lvl2', label: 'Great', minPoints: 4, maxPoints: 4, description: '', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 4,
    scoringMode: 'weighted-percentage',
};

const baseline: StudentRubric = {
    id: 'sr-baseline',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'crit1', levelId: 'lvl1', checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: daysAgo(1),
    isPeerReview: false,
};

const secondMarker: StudentRubric = {
    id: 'sr-second',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'crit1', levelId: 'lvl2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: daysAgo(3),
    isPeerReview: true,
    gradedBy: 'colleague-1',
    markerRole: 'second',
};

describe('useNotificationFeed', () => {
    beforeEach(() => {
        mockStudents = [];
        mockStudentRubrics = [];
        mockPeerReviews = [];
        mockRubrics = [];
        mockMessages = [];
        mockStudentTests = [];
        mockEssaySubmissions = [];
        mockModerationThreshold = undefined;
        mockNotificationDismissals = [];
        mockDismissNotification.mockClear();
        mockMarkMessageReadByTeacher.mockClear();
    });

    const submitted = (id: string, studentId: string, submittedAt: string): StudentTest =>
        ({ id, testId: 't1', studentId, status: 'submitted', submittedAt }) as StudentTest;

    it('returns an empty feed when there is nothing to surface', () => {
        const { result } = renderHook(() => useNotificationFeed());
        expect(result.current.toGrade.total).toBe(0);
        expect(result.current.overdueReminder).toEqual([]);
        expect(result.current.messageItems).toEqual([]);
        expect(result.current.count).toBe(0);
    });

    describe('to grade (#1528)', () => {
        it('counts every handed-in attempt, however recent, like the To grade page', () => {
            mockStudents = [
                { id: 's1', name: 'Alice', classId: 'c1' },
                { id: 's2', name: 'Bob', classId: 'c1' },
            ];
            mockStudentTests = [submitted('st1', 's1', daysAgo(10)), submitted('st2', 's2', daysAgo(0))];
            const { result } = renderHook(() => useNotificationFeed());
            expect(result.current.toGrade.items).toHaveLength(2);
            expect(result.current.toGrade.total).toBe(2);
            expect(result.current.count).toBe(2);
        });

        it('does not count students who were graded long ago but have nothing handed in (#665)', () => {
            mockStudents = [{ id: 's1', name: 'Alice', classId: 'c1' }];
            mockStudentRubrics = [
                {
                    id: 'sr1',
                    rubricId: 'r1',
                    studentId: 's1',
                    isPeerReview: false,
                    gradedAt: daysAgo(30),
                } as StudentRubric,
            ];
            expect(renderHook(() => useNotificationFeed()).result.current.count).toBe(0);
        });

        it('counts a disputed second mark as grading work', () => {
            mockStudents = [{ id: 's1', name: 'Alice', classId: 'c1' }];
            mockRubrics = [rubric];
            mockStudentRubrics = [baseline];
            mockPeerReviews = [secondMarker];
            const { result } = renderHook(() => useNotificationFeed());
            expect(result.current.toGrade.disputes).toHaveLength(1);
            expect(result.current.toGrade.total).toBe(1);
            expect(result.current.count).toBe(1);
        });

        it('respects the persisted moderation threshold', () => {
            mockStudents = [{ id: 's1', name: 'Alice', classId: 'c1' }];
            mockRubrics = [rubric];
            mockStudentRubrics = [baseline];
            mockPeerReviews = [secondMarker];
            mockModerationThreshold = 90;
            expect(renderHook(() => useNotificationFeed()).result.current.toGrade.disputes).toHaveLength(0);
        });
    });

    describe('overdue reminder', () => {
        it('lists only work waiting past the threshold', () => {
            mockStudents = [
                { id: 's1', name: 'Alice', classId: 'c1' },
                { id: 's2', name: 'Bob', classId: 'c1' },
            ];
            mockStudentTests = [submitted('st1', 's1', daysAgo(10)), submitted('st2', 's2', daysAgo(2))];
            const { result } = renderHook(() => useNotificationFeed());
            expect(result.current.overdueReminder.map((item) => item.studentId)).toEqual(['s1']);
            expect(result.current.toGrade.threshold).toBe(7);
        });

        it('stays hidden until more work passes the threshold, while the work still counts', () => {
            mockStudents = [
                { id: 's1', name: 'Alice', classId: 'c1' },
                { id: 's2', name: 'Bob', classId: 'c1' },
            ];
            const first = daysAgo(10);
            mockStudentTests = [submitted('st1', 's1', first)];
            mockNotificationDismissals = [
                { id: 'overdue_grading:to-grade', type: 'overdue_grading', entityId: 'to-grade', fingerprint: first },
            ];
            const hidden = renderHook(() => useNotificationFeed()).result.current;
            expect(hidden.overdueReminder).toHaveLength(0);
            expect(hidden.count).toBe(1);
            mockStudentTests = [submitted('st1', 's1', first), submitted('st2', 's2', daysAgo(8))];
            expect(renderHook(() => useNotificationFeed()).result.current.overdueReminder).toHaveLength(2);
        });

        it('hideOverdueReminder() snoozes against the newest overdue hand-in', () => {
            mockStudents = [
                { id: 's1', name: 'Alice', classId: 'c1' },
                { id: 's2', name: 'Bob', classId: 'c1' },
            ];
            const newest = daysAgo(8);
            mockStudentTests = [submitted('st1', 's1', daysAgo(10)), submitted('st2', 's2', newest)];
            const { result } = renderHook(() => useNotificationFeed());
            result.current.hideOverdueReminder();
            expect(mockDismissNotification).toHaveBeenCalledWith('overdue_grading', 'to-grade', newest);
        });
    });

    describe('unread messages', () => {
        it('surfaces a thread with an unread student message and counts it', () => {
            mockStudents = [{ id: 's1', name: 'Alice', classId: 'c1' }];
            mockMessages = [
                {
                    id: 'm1',
                    studentId: 's1',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'help',
                    createdAt: daysAgo(1),
                    readByTeacher: false,
                    readByStudent: true,
                },
            ];
            const { result } = renderHook(() => useNotificationFeed());
            expect(result.current.messageItems).toHaveLength(1);
            expect(result.current.messageItems[0].unreadCount).toBe(1);
            expect(result.current.count).toBe(1);
        });

        it('does not surface a thread that is already fully read by the teacher', () => {
            mockStudents = [{ id: 's1', name: 'Alice', classId: 'c1' }];
            mockMessages = [
                {
                    id: 'm1',
                    studentId: 's1',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'help',
                    createdAt: daysAgo(1),
                    readByTeacher: true,
                    readByStudent: true,
                },
            ];
            expect(renderHook(() => useNotificationFeed()).result.current.messageItems).toHaveLength(0);
        });

        it('keeps unknown and archived students out of the badge', () => {
            mockStudents = [{ id: 's2', name: 'Gone', classId: 'c1', archivedAt: daysAgo(3) }];
            mockMessages = [
                {
                    id: 'm1',
                    studentId: 'ghost',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'help',
                    createdAt: daysAgo(1),
                    readByTeacher: false,
                    readByStudent: true,
                },
                {
                    id: 'm2',
                    studentId: 's2',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'help',
                    createdAt: daysAgo(1),
                    readByTeacher: false,
                    readByStudent: true,
                },
            ];
            expect(renderHook(() => useNotificationFeed()).result.current.count).toBe(0);
        });

        it('sorts threads oldest first', () => {
            mockStudents = [
                { id: 's1', name: 'Alice', classId: 'c1' },
                { id: 's2', name: 'Bob', classId: 'c1' },
            ];
            mockMessages = [
                {
                    id: 'm-new',
                    studentId: 's1',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'newer',
                    createdAt: daysAgo(1),
                    readByTeacher: false,
                    readByStudent: true,
                },
                {
                    id: 'm-old',
                    studentId: 's2',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'older',
                    createdAt: daysAgo(5),
                    readByTeacher: false,
                    readByStudent: true,
                },
            ];
            const { result } = renderHook(() => useNotificationFeed());
            expect(result.current.messageItems.map((m) => m.studentName)).toEqual(['Bob', 'Alice']);
        });

        it('markThreadRead marks every unread-by-teacher message in the thread', () => {
            mockStudents = [{ id: 's1', name: 'Alice', classId: 'c1' }];
            mockMessages = [
                {
                    id: 'm1',
                    studentId: 's1',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'first',
                    createdAt: daysAgo(2),
                    readByTeacher: false,
                    readByStudent: true,
                },
                {
                    id: 'm2',
                    studentId: 's1',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'second',
                    createdAt: daysAgo(1),
                    readByTeacher: false,
                    readByStudent: true,
                },
            ];
            const { result } = renderHook(() => useNotificationFeed());
            result.current.markThreadRead(result.current.messageItems[0]);
            expect(mockMarkMessageReadByTeacher).toHaveBeenCalledWith('m1');
            expect(mockMarkMessageReadByTeacher).toHaveBeenCalledWith('m2');
            expect(mockMarkMessageReadByTeacher).toHaveBeenCalledTimes(2);
        });

        it('markAllMessagesRead marks every unread thread', () => {
            mockStudents = [
                { id: 's1', name: 'Alice', classId: 'c1' },
                { id: 's2', name: 'Bob', classId: 'c1' },
            ];
            mockMessages = [
                {
                    id: 'm1',
                    studentId: 's1',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'help',
                    createdAt: daysAgo(2),
                    readByTeacher: false,
                    readByStudent: true,
                },
                {
                    id: 'm2',
                    studentId: 's2',
                    contextType: 'general',
                    contextId: null,
                    contextLabel: null,
                    sender: 'student',
                    body: 'help',
                    createdAt: daysAgo(1),
                    readByTeacher: false,
                    readByStudent: true,
                },
            ];
            renderHook(() => useNotificationFeed()).result.current.markAllMessagesRead();
            expect(mockMarkMessageReadByTeacher).toHaveBeenCalledTimes(2);
        });
    });
});
