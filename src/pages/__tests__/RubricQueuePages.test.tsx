import React from 'react';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, Class, Rubric, Student, StudentRubric } from '../../types';

const settings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'light',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const rubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [{ id: 'c1', title: 'Content', description: '', weight: 100, levels: [] }],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const classA: Class = { id: 'c1', name: 'Class 4A', rubricIds: ['r1'] };
const classB: Class = { id: 'c2', name: 'Class 4B', rubricIds: ['r1'] };
const alice: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const bob: Student = { id: 's2', name: 'Bob', classId: 'c1' };
const cara: Student = { id: 's3', name: 'Cara', classId: 'c1' };
const dan: Student = { id: 's4', name: 'Dan', classId: 'c2' };

const gradedSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-02-01T00:00:00Z',
};

const notHandedInSr: StudentRubric = {
    id: 'sr3',
    rubricId: 'r1',
    studentId: 's3',
    entries: [{ criterionId: 'c1', levelId: null, comment: '', checkedSubItems: [] }],
    overallComment: '',
    isPeerReview: false,
    notHandedIn: true,
};

const mockAppValue = {
    rubrics: [rubric],
    students: [alice, bob, cara],
    classes: [classA],
    studentRubrics: [gradedSr, notHandedInSr],
    peerReviews: [
        {
            id: 'pr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [],
            overallComment: '',
            isPeerReview: true,
            gradedBy: 's3',
            round: 2,
        },
    ],
    settings,
    updateSettings: vi.fn(),
    createGroupStudentRubrics: vi.fn(),
    updateStudentGroup: vi.fn(),
    saveStudentRubric: vi.fn(),
};

vi.mock('../../context/AppContext', () => ({
    useRoster: () => mockAppValue,
    useStudents: () => mockAppValue,
    useClasses: () => mockAppValue,
    useGrading: () => mockAppValue,
    useAuthoring: () => mockAppValue,
    useAssessment: () => mockAppValue,
    useEssays: () => ({ ...mockAppValue, essayAssignments: [], essaySubmissions: [] }),
    useSettings: () => mockAppValue,
}));

vi.mock('../../hooks/useSharedMaterials', () => ({
    useSharedMaterials: () => ({ status: 'ready', connected: false, items: [], folders: [], refresh: vi.fn() }),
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

function renderAt(path: string, element: React.ReactElement, pattern: string) {
    const router = createMemoryRouter([{ path: pattern, element }], { initialEntries: [path] });
    return render(<RouterProvider router={router} />);
}

let QueuePage: React.ComponentType;
let RosterPage: React.ComponentType;

describe('rubric grading queue and peer-review roster', () => {
    beforeEach(async () => {
        QueuePage = (await import('../RubricGradingQueuePage')).default;
        RosterPage = (await import('../PeerReviewRosterPage')).default;
        mockAppValue.rubrics = [rubric];
        mockAppValue.students = [alice, bob, cara];
        mockAppValue.classes = [classA];
        mockAppValue.studentRubrics = [gradedSr, notHandedInSr];
        mockAppValue.updateStudentGroup.mockClear();
        mockAppValue.saveStudentRubric.mockClear();
        mockAppValue.updateSettings.mockClear();
        delete settings.gradeQueueClassId;
        delete settings.gradeQueueLayout;
    });

    it('lists the rubric roster with graded, ungraded and not-handed-in status plus deep links', () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');

        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('Bob')).toBeInTheDocument();
        expect(screen.getAllByText('rubricQueue.graded').length).toBeGreaterThan(0);
        expect(screen.getAllByText('rubricQueue.not_graded').length).toBeGreaterThan(0);
        expect(screen.getAllByText('rubricQueue.not_handed_in').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Class 4A').length).toBeGreaterThanOrEqual(3);

        const open = screen.getByRole('link', { name: 'rubricQueue.action_open_for:{"name":"Alice"}' });
        expect(open).toHaveAttribute('href', '/rubrics/r1/grade/s1?from=queue');
        expect(open).toHaveTextContent('rubricQueue.action_open');
        const grade = screen.getByRole('link', { name: 'rubricQueue.action_grade_for:{"name":"Bob"}' });
        expect(grade).toHaveAttribute('href', '/rubrics/r1/grade/s2?from=queue');
        expect(grade).toHaveTextContent('rubricQueue.action_grade');
        // Repeated actions must still be distinguishable to screen readers.
        expect(screen.getByRole('link', { name: 'rubricQueue.action_grade_for:{"name":"Cara"}' })).toHaveAttribute(
            'href',
            '/rubrics/r1/grade/s3?from=queue'
        );
    });

    it('filters the queue by name', () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.change(screen.getByLabelText('rubricQueue.search'), { target: { value: 'bob' } });
        expect(screen.getByText('Bob')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    });

    it('shows cards by default and list when that layout was saved', () => {
        const { unmount } = renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
        unmount();

        settings.gradeQueueLayout = 'list';
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.getByRole('table')).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'rubricQueue.col_score' })).toBeInTheDocument();
    });

    it('persists the chosen layout for this teacher', () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.click(screen.getByRole('button', { name: 'common.view_list' }));
        expect(mockAppValue.updateSettings).toHaveBeenCalledWith({ gradeQueueLayout: 'list' });
    });

    it('scopes the queue to the saved class and persists a new class choice', () => {
        mockAppValue.classes = [classA, classB];
        mockAppValue.students = [alice, bob, cara, dan];
        settings.gradeQueueClassId = 'c2';

        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.getByText('Dan')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).not.toBeInTheDocument();
        expect(screen.getByText('rubricQueue.summary_title:{"graded":0,"total":1}')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /search\.all_classes/ }));
        expect(mockAppValue.updateSettings).toHaveBeenCalledWith({ gradeQueueClassId: undefined });
    });

    it('filters by status and clears an empty result back to the full roster', () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');

        fireEvent.click(screen.getByRole('button', { name: /rubricQueue\.not_handed_in/ }));
        expect(screen.getByText('Cara')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('rubricQueue.search'), { target: { value: 'zzz' } });
        expect(screen.getByText('rubricQueue.no_matches')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'rubricQueue.clear_filters' }));
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('Cara')).toBeInTheDocument();
    });

    it('lists named groups and edits their name and members from the queue', () => {
        mockAppValue.studentRubrics = [
            { ...gradedSr, groupId: 'g1', groupName: 'Group 3' },
            { ...notHandedInSr, groupId: 'g1', groupName: 'Group 3' },
        ];
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');

        expect(screen.getByText('rubricQueue.groups_title')).toBeInTheDocument();
        expect(screen.getAllByText('Group 3').length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole('button', { name: 'rubricQueue.group_edit' }));
        const dialog = screen.getByRole('dialog');
        const nameInput = within(dialog).getByLabelText('rubricList.group_grade_name_label');
        expect(nameInput).toHaveValue('Group 3');

        fireEvent.change(nameInput, { target: { value: 'Renamed' } });
        fireEvent.click(within(dialog).getByText('rubricList.group_grade_update_btn:{"count":2}'));
        expect(mockAppValue.updateStudentGroup).toHaveBeenCalledWith(
            'g1',
            expect.arrayContaining(['s1', 's3']),
            'Renamed'
        );
    });

    it('shows a group badge on grouped students', () => {
        mockAppValue.studentRubrics = [{ ...gradedSr, groupId: 'g1', groupName: 'Group 3' }, notHandedInSr];
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.getAllByText('Group 3').length).toBeGreaterThan(0);
        // A named group shows its name instead of the generic badge.
        expect(screen.queryAllByText('rubricQueue.in_group')).toHaveLength(0);
    });

    it('counts a partially scored student as in progress, not graded', () => {
        mockAppValue.rubrics = [
            {
                ...rubric,
                criteria: [...rubric.criteria, { id: 'c2', title: 'Style', description: '', weight: 0, levels: [] }],
            },
        ];
        mockAppValue.studentRubrics = [
            {
                ...gradedSr,
                entries: [
                    { criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] },
                    { criterionId: 'c2', levelId: null, comment: '', checkedSubItems: [] },
                ],
            },
        ];
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');

        expect(screen.getByText('rubricQueue.summary_title:{"graded":0,"total":3}')).toBeInTheDocument();
        expect(screen.getByText('rubricQueue.criteria_progress:{"scored":1,"total":2}')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /rubricQueue\.in_progress/ }));
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.queryByText('Bob')).not.toBeInTheDocument();
    });

    it('restores class, status and search from the URL and ignores invalid params', () => {
        renderAt('/rubrics/r1/grade?status=ungraded&q=bob', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.getByLabelText('rubricQueue.search')).toHaveValue('bob');
        expect(screen.getByText('Bob')).toBeInTheDocument();
        expect(screen.queryByText('Cara')).not.toBeInTheDocument();
    });

    it('falls back to the full queue for unknown params', () => {
        renderAt('/rubrics/r1/grade?status=bogus&class=nope&group=x', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('Cara')).toBeInTheDocument();
    });

    it('finds students by accent-free, reordered name and by class label', () => {
        mockAppValue.students = [{ id: 's9', name: 'José Díaz', classId: 'c1' }, bob];
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.change(screen.getByLabelText('rubricQueue.search'), { target: { value: 'diaz jose' } });
        expect(screen.getByText('José Díaz')).toBeInTheDocument();
        expect(screen.queryByText('Bob')).not.toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('rubricQueue.search'), { target: { value: '4a' } });
        expect(screen.getByText('Bob')).toBeInTheDocument();
    });

    it('filters by group, shows group progress and clears the filter again', () => {
        mockAppValue.studentRubrics = [
            { ...gradedSr, groupId: 'g1', groupName: 'Group 3' },
            { ...notHandedInSr, groupId: 'g1', groupName: 'Group 3' },
        ];
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        const chips = screen.getByRole('group', { name: 'rubricQueue.filter_group' });
        expect(within(chips).getByText('rubricQueue.group_progress:{"graded":1,"members":2}')).toBeInTheDocument();

        fireEvent.click(within(chips).getByRole('button', { name: /Group 3/ }));
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.queryByText('Bob')).not.toBeInTheDocument();

        fireEvent.click(within(chips).getByRole('button', { name: 'rubricQueue.group_all' }));
        expect(screen.getByText('Bob')).toBeInTheDocument();
    });

    it('marks only the selected visible students not handed in after confirming', async () => {
        renderAt('/rubrics/r1/grade?q=b', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.click(screen.getByRole('button', { name: /rubricQueue\.select_mode/ }));
        fireEvent.click(screen.getByLabelText('rubricQueue.select_all_visible'));
        expect(screen.getByText('rubricQueue.selected_count:{"count":1}')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'rubricQueue.bulk_mark_nhi' }));
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: 'rubricQueue.bulk_mark_nhi' }));

        await waitFor(() => expect(mockAppValue.saveStudentRubric).toHaveBeenCalledTimes(1));
        const saved = mockAppValue.saveStudentRubric.mock.calls[0][0];
        expect(saved).toMatchObject({ studentId: 's2', rubricId: 'r1', notHandedIn: true });
        expect(saved.gradedAt).toBeTruthy();
        expect(saved.entries).toHaveLength(1);
        expect(mockAppValue.saveStudentRubric.mock.calls[0][1]).toEqual({ skipGroupFanOut: true });
    });

    it('keeps members outside the class filter when a group is edited from a filtered queue', () => {
        mockAppValue.classes = [classA, classB];
        mockAppValue.students = [alice, bob, cara, dan];
        mockAppValue.studentRubrics = [
            { ...gradedSr, groupId: 'g1', groupName: 'Mixed' },
            { ...notHandedInSr, groupId: 'g1', groupName: 'Mixed' },
            { ...gradedSr, id: 'sr4', studentId: 's4', groupId: 'g1', groupName: 'Mixed' },
        ];
        renderAt('/rubrics/r1/grade?class=c1', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.click(screen.getByRole('button', { name: 'rubricQueue.group_edit' }));
        const dialog = screen.getByRole('dialog');
        fireEvent.click(within(dialog).getByText(/group_grade_update_btn/));
        expect(mockAppValue.updateStudentGroup).toHaveBeenCalledWith(
            'g1',
            expect.arrayContaining(['s1', 's3', 's4']),
            'Mixed'
        );
    });

    it('does not write anything when the confirmation is cancelled', async () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.click(screen.getByRole('button', { name: /rubricQueue\.select_mode/ }));
        fireEvent.click(screen.getByLabelText('rubricQueue.select_student:{"name":"Bob"}'));
        fireEvent.click(screen.getByRole('button', { name: 'rubricQueue.bulk_mark_nhi' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'common.cancel' }));
        expect(mockAppValue.saveStudentRubric).not.toHaveBeenCalled();
    });

    it('restores not-handed-in students without touching their scores', () => {
        mockAppValue.studentRubrics = [
            {
                ...notHandedInSr,
                overallComment: 'gradeStudent.not_handed_in_comment',
                entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
                gradedAt: '2024-02-01T00:00:00Z',
            },
        ];
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.click(screen.getByRole('button', { name: /rubricQueue\.select_mode/ }));
        fireEvent.click(screen.getByLabelText('rubricQueue.select_student:{"name":"Cara"}'));
        fireEvent.click(screen.getByRole('button', { name: 'rubricQueue.bulk_restore' }));

        expect(mockAppValue.saveStudentRubric).toHaveBeenCalledTimes(1);
        const saved = mockAppValue.saveStudentRubric.mock.calls[0][0];
        expect(saved.notHandedIn).toBe(false);
        expect(saved.entries[0].levelId).toBe('l1');
        expect(saved.gradedAt).toBe('2024-02-01T00:00:00Z');
        expect(saved.overallComment).toBe('');
    });

    it('clears the selection when a filter changes', () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        fireEvent.click(screen.getByRole('button', { name: /rubricQueue\.select_mode/ }));
        fireEvent.click(screen.getByLabelText('rubricQueue.select_student:{"name":"Bob"}'));
        expect(screen.getByText('rubricQueue.selected_count:{"count":1}')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('rubricQueue.search'), { target: { value: 'a' } });
        expect(screen.getByText('rubricQueue.selected_count:{"count":0}')).toBeInTheDocument();
    });

    it('sends Grade next to the next student in the filtered view and carries the view along', () => {
        renderAt('/rubrics/r1/grade?q=cara&status=notHandedIn', <QueuePage />, '/rubrics/:rubricId/grade');
        const next = screen.getByRole('link', { name: /rubricQueue\.grade_next/ });
        expect(next).toHaveAttribute('href', expect.stringContaining('/rubrics/r1/grade/s3?'));
        expect(next.getAttribute('href')).toContain('from=queue');
        expect(next.getAttribute('href')).toContain('q=cara');
    });

    it('does not offer a not-handed-in student as next while other work remains', () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.getByRole('link', { name: /rubricQueue\.grade_next/ })).toHaveAttribute(
            'href',
            expect.stringContaining('/grade/s2?')
        );
    });

    it('offers every grading mode from the queue (#1511)', () => {
        renderAt('/rubrics/r1/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        const modes = screen.getByRole('group', { name: 'rubricQueue.mode_label' });
        expect(within(modes).getByText('rubricQueue.mode_one_by_one')).toHaveAttribute('aria-current', 'true');
        expect(within(modes).getByRole('link', { name: /rubricList\.action_compare/ })).toHaveAttribute(
            'href',
            expect.stringMatching(/^\/rubrics\/r1\/compare\?from=%2F/)
        );
        expect(within(modes).getByRole('button', { name: /rubricList\.action_group_grade/ })).toBeInTheDocument();
        fireEvent.click(within(modes).getByRole('button', { name: 'rubricQueue.mode_speaking' }));
        expect(screen.getByRole('menuitem', { name: /Alice/ })).toBeInTheDocument();
        // No linked CEFR descriptors: there is nothing for a self-assessment to rate.
        expect(within(modes).queryByRole('button', { name: 'rubricQueue.mode_self_assess' })).not.toBeInTheDocument();
    });

    it('compares the class chosen in the queue and offers self-assessment for CEFR-linked rubrics', () => {
        mockAppValue.rubrics = [
            {
                ...rubric,
                criteria: [
                    {
                        ...rubric.criteria[0],
                        cefrDescriptors: [
                            {
                                descriptorId: 'd1',
                                level: 'B1',
                                skill: 'writing',
                                descriptionEn: 'Can write',
                                descriptionNl: 'Kan schrijven',
                            },
                        ],
                    },
                ],
            },
        ];
        renderAt('/rubrics/r1/grade?class=c1', <QueuePage />, '/rubrics/:rubricId/grade');
        const modes = screen.getByRole('group', { name: 'rubricQueue.mode_label' });
        expect(within(modes).getByRole('link', { name: /rubricList\.action_compare/ })).toHaveAttribute(
            'href',
            expect.stringMatching(/^\/rubrics\/r1\/compare\/c1\?from=%2F/)
        );
        expect(within(modes).getByRole('button', { name: 'rubricQueue.mode_self_assess' })).toBeInTheDocument();
    });

    it('shows a not-found state for a rubric that no longer exists', () => {
        mockAppValue.rubrics = [];
        renderAt('/rubrics/gone/grade', <QueuePage />, '/rubrics/:rubricId/grade');
        expect(screen.getAllByText('rubricQueue.not_found_title').length).toBeGreaterThan(0);
    });

    it('shows who reviewed whom per round, with links to each view', () => {
        renderAt('/rubrics/r1/peer-review', <RosterPage />, '/rubrics/:rubricId/peer-review');

        expect(screen.getByRole('link', { name: 'Cara' })).toHaveAttribute(
            'href',
            expect.stringMatching(/^\/rubrics\/r1\/peer-review\/s1\?reviewerId=s3&from=%2F/)
        );
        expect(screen.getByText('peerReview.round_n:{"n":2}')).toBeInTheDocument();
        expect(screen.getAllByText('peerReviewRoster.no_reviews').length).toBeGreaterThan(0);
        expect(screen.getAllByRole('link', { name: 'peerReviewRoster.action_open' })[0]).toHaveAttribute(
            'href',
            expect.stringMatching(/^\/rubrics\/r1\/peer-review\/s1\?from=%2F/)
        );
    });

    it('shows a not-found state on the peer-review roster too', () => {
        mockAppValue.rubrics = [];
        renderAt('/rubrics/gone/peer-review', <RosterPage />, '/rubrics/:rubricId/peer-review');
        expect(screen.getAllByText('peerReviewRoster.not_found_title').length).toBeGreaterThan(0);
    });
});
