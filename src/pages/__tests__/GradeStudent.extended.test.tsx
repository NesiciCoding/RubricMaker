import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, Class, EssayAssignment, GradeScale, Rubric, Student } from '../../types';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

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
const mockStudentBob: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockSaveStudentRubric = vi.fn();
const mockUpdateSettings = vi.fn();
const mockDeleteStudentRubric = vi.fn();
const mockNavigate = vi.fn();

const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudent, mockStudentBob];
const mockClassesArr = [mockClass];
const mockGradeScalesArr = [mockGradeScale];

let mockStudentRubricsArr: never[] = [];

const mockAppValue: Record<string, unknown> = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr,
    attachments: [],
    analysisResults: [],
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    saveStudentRubric: mockSaveStudentRubric,
    updateSettings: mockUpdateSettings,
    deleteStudentRubric: mockDeleteStudentRubric,
    saveAnalysisResult: vi.fn(),
    addCommentBankItem: vi.fn(),
    recordCommentBankUsage: vi.fn(),
    addAttachment: vi.fn(),
    saveEssayAssignment: vi.fn().mockResolvedValue({ success: true }),
    essayAssignments: [] as EssayAssignment[],
    addEssayAssignments: vi.fn(),
    essayTemplates: [],
    saveEssayTemplate: vi.fn(),
    fetchEssaySubmissionsForStudent: vi.fn().mockResolvedValue([]),
    deleteEssaySubmission: vi.fn(),
    getEssaySignedUrl: vi.fn(),
    fetchSchoolMembers: vi.fn().mockResolvedValue([]),
    commentBank: [],
};

vi.mock('../../context/AppContext', () => ({
    useApp: () => mockAppValue,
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

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: false }),
}));

vi.mock('../../components/Editor/TiptapEditor', () => ({
    default: ({ content, onChange }: { content: string; onChange: (html: string) => void }) =>
        React.createElement('textarea', {
            'data-testid': 'tiptap-mock',
            value: content,
            onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
        }),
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

let GradeStudentComp: React.ComponentType;

function renderPage() {
    const router = createMemoryRouter(
        [{ path: '/rubrics/:rubricId/grade/:studentId', element: <GradeStudentComp /> }],
        { initialEntries: ['/rubrics/r1/grade/s1'] }
    );
    return render(<RouterProvider router={router} />);
}

const existingSR = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    classId: 'c1',
    isPeerReview: false,
    entries: [{ criterionId: 'c1', levelId: 'l2', comment: '', checkedSubItems: [], selectedPoints: undefined }],
    overallComment: 'Existing comment',
    gradedAt: '2024-01-01T00:00:00Z',
};

describe('GradeStudent extended', () => {
    beforeEach(async () => {
        Element.prototype.scrollIntoView = vi.fn();
        mockSaveStudentRubric.mockClear();
        mockUpdateSettings.mockClear();
        mockDeleteStudentRubric.mockClear();
        mockNavigate.mockClear();
        mockStudentRubricsArr = [];
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        mockAppValue.students = mockStudentsArr;
        const mod = await import('../GradeStudent');
        GradeStudentComp = mod.default;
    });

    it('applies a global score modifier and saves it', () => {
        renderPage();
        fireEvent.change(screen.getByRole('combobox', { name: 'gradeStudent.label_modifier' }), {
            target: { value: 'points' },
        });
        fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
        // The footer shows the offset applied to the points, so points and percentage reconcile (#674).
        expect(screen.getByTitle('gradeStudent.points_before_modifier')).toHaveTextContent('(0 + 5)');
        fireEvent.change(screen.getByPlaceholderText('gradeStudent.modifier_reason_placeholder'), {
            target: { value: 'Late penalty' },
        });
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                globalModifier: { type: 'points', value: 5, reason: 'Late penalty' },
            })
        );
    });

    it('leaves the modifier type select its natural width so "Points offset" is not clipped (#701)', () => {
        renderPage();
        const select = screen.getByRole('combobox', { name: 'gradeStudent.label_modifier' });
        expect(select.style.width).toBe('');
        expect(select.style.flexShrink).toBe('0');
    });

    it('rounds the modifier offset shown in the footer', () => {
        mockStudentRubricsArr = [
            {
                ...existingSR,
                entries: [{ criterionId: 'c1', levelId: null, overridePoints: 80.7, comment: '', checkedSubItems: [] }],
                globalModifier: { type: 'points', value: 0.1, reason: '' },
            },
        ] as never[];
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        renderPage();
        expect(screen.getByTitle('gradeStudent.points_before_modifier')).toHaveTextContent('(80.7 + 0.1)');
    });

    it('holds the letter grade back until the scoring has started (#681)', () => {
        renderPage();
        // A grade that has not been started used to show a red "F" straight away, which reads as
        // a final mark rather than work in progress.
        expect(document.querySelector('.grade-chip-pending')).toHaveTextContent('—');

        fireEvent.click(screen.getAllByText('Excellent')[0]);

        expect(document.querySelector('.grade-chip-pending')).toBeNull();
        expect(document.querySelector('.grade-chip')).toHaveTextContent('A');
    });

    it('holds the letter grade back while a rubric is only partly scored (#681)', () => {
        const original = mockRubricsArr[0];
        mockRubricsArr[0] = {
            ...mockRubric,
            criteria: [
                mockRubric.criteria[0],
                {
                    ...mockRubric.criteria[0],
                    id: 'c2',
                    title: 'Criterion 2',
                    // Distinct level ids, so nothing can carry the first criterion's level over.
                    levels: [
                        { id: 'l9', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                        { id: 'l10', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
                    ],
                },
            ],
        };
        try {
            mockStudentRubricsArr = [
                {
                    ...existingSR,
                    entries: [
                        { criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] },
                        { criterionId: 'c2', levelId: null, comment: '', checkedSubItems: [] },
                    ],
                },
            ] as never[];
            mockAppValue.studentRubrics = mockStudentRubricsArr;
            renderPage();
            expect(document.querySelector('.grade-chip-pending')).toHaveTextContent('—');
            // 1 of 2 criteria scored — the count still tells the teacher where they are.
            expect(screen.getByText(/^gradeStudent\.criteria_graded:/)).toHaveTextContent('"graded":1,"count":2');
        } finally {
            mockRubricsArr[0] = original;
        }
    });

    it('labels the footer tally as raw points when the percentage is weighted (#681)', () => {
        mockStudentRubricsArr = [
            { ...existingSR, entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }] },
        ] as never[];
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        renderPage();
        expect(screen.getByTitle('gradeStudent.points_raw_hint')).toHaveTextContent('gradeStudent.raw_points_unit');
    });

    it('keeps the plain points label in total points mode, where the tally does reconcile (#681)', () => {
        const original = mockRubricsArr[0];
        mockRubricsArr[0] = { ...mockRubric, scoringMode: 'total-points' };
        try {
            mockStudentRubricsArr = [
                { ...existingSR, entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }] },
            ] as never[];
            mockAppValue.studentRubrics = mockStudentRubricsArr;
            renderPage();
            expect(screen.queryByTitle('gradeStudent.points_raw_hint')).not.toBeInTheDocument();
            const footer = document.querySelector('.grade-footer-summary')!;
            expect(footer.textContent).toContain('gradeStudent.table_points');
            expect(footer.textContent).not.toContain('gradeStudent.raw_points_unit');
        } finally {
            mockRubricsArr[0] = original;
        }
    });

    it('saves and advances with Ctrl+Enter', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('Excellent')[0]);
        fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
        expect(mockSaveStudentRubric).toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
    });

    it('closes the shortcuts panel with Escape and addresses criteria by letter', () => {
        renderPage();
        fireEvent.keyDown(window, { key: '?' });
        expect(screen.getByText('gradeStudent.shortcuts_title')).toBeInTheDocument();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByText('gradeStudent.shortcuts_title')).not.toBeInTheDocument();

        // The letter A focuses criterion 0; a number key then picks its level.
        fireEvent.keyDown(window, { key: 'a' });
        fireEvent.keyDown(window, { key: '2' });
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l2' })]),
            })
        );
    });

    it('toggles the grade navigation scope from the actions menu', () => {
        renderPage();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.nav_scope_switch_current'));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ gradeNavigationScope: 'current-class' });
    });

    it('marks not-handed-in and navigates back when no next student exists', () => {
        mockAppValue.students = [mockStudent];
        renderPage();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(expect.objectContaining({ notHandedIn: true }));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
    });

    it('deletes an existing grade via the confirm dialog', () => {
        mockStudentRubricsArr = [existingSR] as never[];
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        renderPage();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_delete_grade'));
        expect(screen.getByText('gradeStudent.delete_grade_message')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.delete'));
        expect(mockDeleteStudentRubric).toHaveBeenCalledWith('sr1', 'student');
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
    });

    it('names the group in the grading banner', () => {
        mockStudentRubricsArr = [
            { ...existingSR, groupId: 'g1', groupName: 'Group 3' },
            { ...existingSR, id: 'sr2', studentId: 's2', groupId: 'g1', groupName: 'Group 3' },
        ] as never[];
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        renderPage();
        expect(screen.getByText(/gradeStudent.group_grade_banner_named.*Group 3/)).toBeInTheDocument();
    });

    it('deletes a group grade with the group scope selected', () => {
        const groupSR = {
            ...existingSR,
            id: 'sr2',
            studentId: 's2',
            groupId: 'g1',
        };
        mockStudentRubricsArr = [{ ...existingSR, groupId: 'g1' }, groupSR] as never[];
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        renderPage();
        // Group banner shows the group member names.
        expect(screen.getByText(/gradeStudent.group_grade_banner/)).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_delete_grade'));
        expect(screen.getByText(/gradeStudent.delete_grade_group_message/)).toBeInTheDocument();

        // Default scope is 'student'; switch to group.
        fireEvent.click(screen.getByText('gradeStudent.delete_grade_scope_group:{"names":"Bob"}'));
        fireEvent.click(screen.getAllByText('common.delete')[0]);
        expect(mockDeleteStudentRubric).toHaveBeenCalledWith('sr1', 'group');
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
    });

    it('starts a co-grading session from the actions menu', () => {
        mockStudentRubricsArr = [existingSR] as never[];
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        renderPage();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('coGrading.action_co_grade'));
        expect(screen.getByText('coGrading.modal_title')).toBeInTheDocument();

        // Disconnected → free-text colleague input; submit is disabled until named.
        const startBtn = screen.getByText('coGrading.action_start');
        expect(startBtn).toBeDisabled();
        fireEvent.change(screen.getByLabelText('coGrading.colleague_label'), {
            target: { value: 'Ms. Jones' },
        });
        fireEvent.click(startBtn);
        expect(mockNavigate).toHaveBeenCalledWith(
            '/rubrics/r1/peer-review/s1?reviewerId=' + encodeURIComponent('Ms. Jones')
        );
    });
});
