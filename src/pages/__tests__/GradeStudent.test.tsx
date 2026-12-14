import React from 'react';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, Class, EssayAssignment, GradeScale, Rubric, Student, StudentRubric } from '../../types';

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

// Stable references — see ComparativeGrading/StatisticsPage tests for why this matters:
// fresh array/object literals on every domain-hook call defeat memo/effect deps and can
// cause infinite render loops.
const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudent, mockStudentBob];
const mockClassesArr = [mockClass];
const mockStudentRubricsArr: StudentRubric[] = [];
const mockAttachmentsArr: never[] = [];
const mockAnalysisResultsArr: never[] = [];
const mockGradeScalesArr = [mockGradeScale];
const mockEssayTemplatesArr: never[] = [];

const mockAppValue = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr,
    attachments: mockAttachmentsArr,
    analysisResults: mockAnalysisResultsArr,
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    saveStudentRubric: mockSaveStudentRubric,
    updateSettings: mockUpdateSettings,
    saveAnalysisResult: vi.fn(),
    addCommentBankItem: vi.fn(),
    addAttachment: vi.fn(),
    saveEssayAssignment: vi.fn().mockResolvedValue({ success: true }),
    essayAssignments: [] as EssayAssignment[],
    addEssayAssignments: vi.fn(),
    essayTemplates: mockEssayTemplatesArr,
    saveEssayTemplate: vi.fn(),
    fetchEssaySubmissionsForStudent: vi.fn().mockResolvedValue([]),
    deleteEssaySubmission: vi.fn(),
    getEssaySignedUrl: vi.fn(),
    fetchSchoolMembers: vi.fn().mockResolvedValue([]),
    commentBank: [],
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

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate };
});

const mockShowToast = vi.fn();
vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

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

function renderPage(search = '') {
    const router = createMemoryRouter(
        [{ path: '/rubrics/:rubricId/grade/:studentId', element: <GradeStudentComp /> }],
        { initialEntries: [`/rubrics/r1/grade/s1${search}`] }
    );
    return render(<RouterProvider router={router} />);
}

describe('GradeStudent', () => {
    beforeEach(async () => {
        // jsdom has no scrollIntoView; focusing a criterion triggers it.
        Element.prototype.scrollIntoView = vi.fn();
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        mockSaveStudentRubric.mockClear();
        mockUpdateSettings.mockClear();
        mockShowToast.mockClear();
        mockNavigate.mockClear();
        const mod = await import('../GradeStudent');
        GradeStudentComp = mod.default;
    });

    describe('queue view navigation', () => {
        it('moves Save & Next along the queue view the teacher came from', () => {
            renderPage('?from=queue&q=bob');
            fireEvent.click(screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')[0]);
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2?q=bob&from=queue', { replace: true });
        });

        it("judges a record without a snapshot by the live rubric, not the open record's snapshot", () => {
            const liveRubric = {
                ...mockRubric,
                criteria: [...mockRubric.criteria, { ...mockRubric.criteria[0], id: 'c2' }],
            };
            const carol: Student = { id: 's3', name: 'Carol', classId: 'c1' };
            const entry = (criterionId: string, levelId: string | null) => ({
                criterionId,
                levelId,
                comment: '',
                checkedSubItems: [],
            });
            const base = { rubricId: 'r1', overallComment: '', isPeerReview: false };
            // Alice was graded on a one-criterion version; Bob has no snapshot and one of two live criteria scored.
            const records: StudentRubric[] = [
                { ...base, id: 'sa', studentId: 's1', entries: [entry('c1', 'l1')], rubricSnapshot: mockRubric },
                { ...base, id: 'sb', studentId: 's2', entries: [entry('c1', 'l1'), entry('c2', null)] },
            ];
            mockStudentsArr.push(carol);
            mockAppValue.rubrics = [liveRubric];
            mockAppValue.studentRubrics = records;
            try {
                renderPage('?from=queue');
                expect(
                    screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}').length
                ).toBeGreaterThan(0);
            } finally {
                mockStudentsArr.pop();
                mockAppValue.rubrics = mockRubricsArr;
            }
        });

        it('offers no next student when the queue view holds nobody else', () => {
            renderPage('?from=queue&q=alice');
            expect(screen.queryByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')).not.toBeInTheDocument();
        });

        it('returns to the same filtered queue from the Back button', () => {
            renderPage('?from=queue&status=ungraded&q=bob');
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade?status=ungraded&q=bob');
        });

        it('keeps the plain queue path for a direct link without queue context', () => {
            renderPage();
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
            fireEvent.click(screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')[0]);
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
        });
    });

    describe('unsaved-changes guard (#658)', () => {
        function renderWithElsewhere() {
            const router = createMemoryRouter(
                [
                    { path: '/rubrics/:rubricId/grade/:studentId', element: <GradeStudentComp /> },
                    { path: '/tests', element: <div>tests page</div> },
                ],
                { initialEntries: ['/rubrics/r1/grade/s1'] }
            );
            render(<RouterProvider router={router} />);
            return router;
        }

        it('asks before in-app navigation discards an unsaved level', async () => {
            const router = renderWithElsewhere();
            fireEvent.click(screen.getByText('Excellent'));
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('common.unsaved_title')).toBeInTheDocument();
            expect(router.state.location.pathname).toBe('/rubrics/r1/grade/s1');
            fireEvent.click(screen.getByText('common.unsaved_stay'));
            await waitFor(() => expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument());
            expect(screen.queryByText('tests page')).not.toBeInTheDocument();
        });

        it('navigates without a prompt when nothing changed', async () => {
            const router = renderWithElsewhere();
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('tests page')).toBeInTheDocument();
            expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument();
        });

        it('navigates without a prompt after saving', async () => {
            const router = renderWithElsewhere();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('tests page')).toBeInTheDocument();
        });
    });

    describe('tiered rubrics', () => {
        const level = (
            id: string,
            bandId: string,
            points: number,
            subItems: Rubric['criteria'][0]['levels'][0]['subItems']
        ) => ({
            id,
            bandId,
            label: `${bandId.toUpperCase()}-level`,
            minPoints: points,
            maxPoints: points,
            description: '',
            subItems,
        });
        const tieredRubric: Rubric = {
            ...mockRubric,
            criteria: [
                {
                    id: 'c1',
                    title: 'Spelling',
                    description: '',
                    weight: 100,
                    subItemMode: 'checklist',
                    levels: [
                        level('le', 'e', 2, [{ id: 'he', label: 'Havo E statement', tierId: 'havo' }]),
                        level('lb', 'b', 1, [
                            { id: 'mb', label: 'Mavo B statement', tierId: 'mavo' },
                            { id: 'hb', label: 'Havo B statement', tierId: 'havo' },
                        ]),
                        level('lio', 'io', 0, [{ id: 'mio', label: 'Mavo IO statement', tierId: 'mavo' }]),
                    ],
                },
            ],
            tiered: {
                tiers: [
                    { id: 'mavo', year: 'jaar-1', track: 'vmbo-tl', label: 'Mavo' },
                    { id: 'havo', year: 'jaar-1', track: 'havo', label: 'Havo' },
                ],
                bands: [
                    { id: 'io', code: 'IO', label: 'In ontwikkeling', points: 0 },
                    { id: 'b', code: 'B', label: 'Beheerst', points: 1 },
                    { id: 'e', code: 'E', label: 'Expert', points: 2 },
                ],
                requirements: [{ id: 'r1', text: 'Handed in on time' }],
            },
        };

        function setup(cls: Partial<Class> = { year: 'jaar-1', voTrack: 'havo' }) {
            mockAppValue.rubrics = [tieredRubric];
            mockAppValue.classes = [{ ...mockClass, ...cls }];
            renderPage();
        }
        const save = () => fireEvent.click(screen.getAllByText(/^gradeStudent\.action_saved?$/)[0]);
        const saved = () => mockSaveStudentRubric.mock.calls.at(-1)![0] as StudentRubric;

        afterEach(() => {
            mockAppValue.rubrics = mockRubricsArr;
            mockAppValue.classes = mockClassesArr;
        });

        it("shows the class tier's statements, switches tier per grade and saves the tier on it", () => {
            setup();
            expect(screen.getByText('Havo B statement')).toBeInTheDocument();
            expect(screen.queryByText('Mavo B statement')).toBeNull();
            expect(screen.getByText('gradeStudent.tiered_tier_from_class')).toBeInTheDocument();
            fireEvent.click(screen.getByText('B-level'));
            save();
            expect(saved().tierId).toBe('havo');

            fireEvent.change(screen.getByLabelText('gradeStudent.tiered_tier'), { target: { value: 'mavo' } });
            expect(screen.getByText('Mavo B statement')).toBeInTheDocument();
            expect(screen.queryByText('Havo B statement')).toBeNull();
            expect(screen.getByText('gradeStudent.tiered_tier_changed')).toBeInTheDocument();
            save();
            expect(saved().tierId).toBe('mavo');

            fireEvent.click(screen.getByLabelText('gradeStudent.tiered_use_class_tier'));
            expect(screen.getByText('Havo B statement')).toBeInTheDocument();
        });

        it('asks for a tier and shows every statement when the class matches none', () => {
            setup({ year: 'jaar-2' });
            expect(screen.getByText('gradeStudent.tiered_no_tier')).toBeInTheDocument();
            expect(screen.getByText('Mavo B statement')).toBeInTheDocument();
            expect(screen.getByText('Havo B statement')).toBeInTheDocument();
            fireEvent.click(screen.getByText('B-level'));
            save();
            expect(saved().tierId).toBeUndefined();
        });

        it('gives a verdict from points, capped by an unmet requirement, and overridable', () => {
            setup();
            expect(screen.getByText('gradeStudent.tiered_verdict_pending')).toBeInTheDocument();
            fireEvent.click(screen.getByText('E-level'));
            expect(screen.getByText('gradeStudent.tiered_verdict_reason_score:{"pct":100}')).toBeInTheDocument();

            const requirement = screen.getByRole('group', { name: 'Handed in on time' });
            fireEvent.click(within(requirement).getByText('gradeStudent.tiered_requirement_not_met'));
            expect(screen.getByText('gradeStudent.tiered_verdict_reason_requirement:{"pct":100}')).toBeInTheDocument();
            expect(within(requirement).getByText('gradeStudent.tiered_requirement_not_met')).toHaveAttribute(
                'aria-pressed',
                'true'
            );

            fireEvent.change(screen.getByLabelText(/tiered_verdict_override/), { target: { value: 'b' } });
            expect(screen.getByText('gradeStudent.tiered_verdict_reason_override:{"pct":100}')).toBeInTheDocument();
            save();
            expect(saved()).toMatchObject({ requirementsMet: { r1: false }, verdictOverride: 'b', tierId: 'havo' });

            // Pressing a requirement's active state again clears it; the override goes back to automatic.
            fireEvent.click(within(requirement).getByText('gradeStudent.tiered_requirement_not_met'));
            fireEvent.change(screen.getByLabelText(/tiered_verdict_override/), { target: { value: '' } });
            save();
            expect(saved().requirementsMet).toEqual({});
            expect(saved().verdictOverride).toBeUndefined();
        });

        it('saves a requirement on Save & Next instead of skipping the ungraded student', () => {
            setup();
            const requirement = screen.getByRole('group', { name: 'Handed in on time' });
            fireEvent.click(within(requirement).getByText('gradeStudent.tiered_requirement_not_met'));
            fireEvent.click(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}'));
            expect(saved().requirementsMet).toEqual({ r1: false });
        });
    });

    it('renders the rubric and student name', () => {
        renderPage();
        expect(screen.getAllByText(/Alice/).length).toBeGreaterThan(0);
        expect(screen.getByText('Criterion 1')).toBeInTheDocument();
    });

    it('selects a level and saves', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l1' })]),
            })
        );
    });

    it('toggles feedback-only and anchor checkboxes', () => {
        renderPage();
        // Both are checkbox inputs inside <label> elements at the bottom of the page.
        // feedback_only_label has no nested markup; mark_as_anchor has an info <span>,
        // so getByLabelText with exact match fails for it — find by label text via
        // getAllByRole and match position relative to the known text nodes instead.
        const feedbackOnlyBox = screen.getByLabelText('gradeStudent.feedback_only_label') as HTMLInputElement;
        fireEvent.click(feedbackOnlyBox);
        expect(feedbackOnlyBox.checked).toBe(true);

        // Anchor label contains a nested info span, so locate via its parent label text.
        const anchorLabel = Array.from(document.querySelectorAll('label')).find((l) =>
            l.textContent?.includes('gradeStudent.mark_as_anchor')
        );
        const anchorBox = anchorLabel?.querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(anchorBox).toBeTruthy();
        fireEvent.click(anchorBox!);
        expect(anchorBox.checked).toBe(true);
    });

    it('collapses the footer options behind a toggle that reflects their state (#660)', () => {
        renderPage();
        const toggle = screen.getByRole('button', { name: 'gradeStudent.footer_options' });
        const options = document.getElementById('grade-footer-options')!;
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(toggle).toHaveAttribute('aria-controls', 'grade-footer-options');
        expect(options).not.toHaveClass('open');
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(options).toHaveClass('open');
        expect(toggle).toHaveClass('btn-ghost');
        fireEvent.click(screen.getByLabelText('gradeStudent.feedback_only_label'));
        expect(toggle).toHaveClass('btn-secondary');
    });

    it('wraps the Save & Next first name in a truncating span titled with the full name (#660)', () => {
        renderPage();
        const name = document.querySelector('.grade-footer-actions .grade-footer-next-name')!;
        expect(name).toHaveTextContent('Bob');
        expect(name).toHaveAttribute('title', 'Bob');
    });

    it('counts graded criteria with a plural-aware key (#660)', () => {
        renderPage();
        expect(screen.getByText(/^gradeStudent\.criteria_graded:\{"graded":\d+,"count":\d+\}$/)).toBeInTheDocument();
    });

    function tickFeedbackOnlyAndAnchor() {
        fireEvent.click(screen.getByLabelText('gradeStudent.feedback_only_label'));
        const anchorLabel = Array.from(document.querySelectorAll('label')).find((l) =>
            l.textContent?.includes('gradeStudent.mark_as_anchor')
        );
        fireEvent.click(anchorLabel!.querySelector('input[type="checkbox"]')!);
    }

    it('persists feedback-only and anchor flags on Save & Next (#606)', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        tickFeedbackOnlyAndAnchor();
        fireEvent.click(screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')[0]);
        expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
            expect.objectContaining({ feedbackOnly: true, isAnchor: true })
        );
    });

    it('persists feedback-only and anchor flags on Ctrl+S (#606)', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        tickFeedbackOnlyAndAnchor();
        fireEvent.keyDown(window, { key: 's', ctrlKey: true });
        expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
            expect.objectContaining({ feedbackOnly: true, isAnchor: true })
        );
    });

    it('persists feedback-only and anchor flags on Not handed in (#606)', () => {
        renderPage();
        tickFeedbackOnlyAndAnchor();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
            expect.objectContaining({ notHandedIn: true, feedbackOnly: true, isAnchor: true })
        );
    });

    describe('not handed in (#662)', () => {
        const record = (over: Partial<StudentRubric>): StudentRubric => ({
            id: 'sr-alice',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: null, comment: '', checkedSubItems: [] }],
            overallComment: '',
            isPeerReview: false,
            ...over,
        });
        afterEach(() => {
            mockStudentRubricsArr.length = 0;
        });

        function clickNotHandedIn() {
            fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
            fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        }

        it('asks before marking an already graded student and keeps their comment', async () => {
            mockStudentRubricsArr.push(
                record({
                    entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
                    overallComment: 'Strong argument',
                    gradedAt: '2026-01-01T00:00:00Z',
                })
            );
            renderPage();
            clickNotHandedIn();
            expect(await screen.findByText('gradeStudent.nhi_confirm_title')).toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            fireEvent.click(screen.getByText('gradeStudent.nhi_confirm_action'));
            await waitFor(() =>
                expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                    expect.objectContaining({ notHandedIn: true, overallComment: 'Strong argument' })
                )
            );
        });

        it('does nothing when the confirmation is cancelled', async () => {
            mockStudentRubricsArr.push(
                record({
                    entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
                    gradedAt: '2026-01-01T00:00:00Z',
                })
            );
            renderPage();
            clickNotHandedIn();
            fireEvent.click(await screen.findByText('common.cancel'));
            await waitFor(() => expect(screen.queryByText('gradeStudent.nhi_confirm_title')).not.toBeInTheDocument());
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(mockNavigate).not.toHaveBeenCalled();
        });

        it('shows a banner on a not-handed-in record and undoes the mark', () => {
            mockStudentRubricsArr.push(
                record({ notHandedIn: true, overallComment: 'gradeStudent.not_handed_in_comment' })
            );
            renderPage();
            expect(screen.getByText('gradeStudent.nhi_banner')).toBeInTheDocument();
            fireEvent.click(screen.getByText('gradeStudent.nhi_undo'));
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({ notHandedIn: false, overallComment: '' })
            );
            expect(screen.queryByText('gradeStudent.nhi_banner')).not.toBeInTheDocument();
        });

        it('clears the mark and the canned comment when the late work is scored and saved', () => {
            mockStudentRubricsArr.push(
                record({ notHandedIn: true, overallComment: 'gradeStudent.not_handed_in_comment' })
            );
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({ notHandedIn: false, overallComment: '' })
            );
            expect(screen.queryByText('gradeStudent.nhi_banner')).not.toBeInTheDocument();
        });
    });

    it('edits the overall comment', () => {
        renderPage();
        const editors = screen.getAllByTestId('tiptap-mock');
        const overallCommentEditor = editors[editors.length - 1];
        fireEvent.change(overallCommentEditor, { target: { value: 'Great work overall' } });
        expect(overallCommentEditor).toHaveValue('Great work overall');
    });

    it('marks the student as not handed in and navigates to the next student', () => {
        renderPage();
        // Not-handed-in now lives in the settings-cog menu (Phase 40) — open it first.
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(expect.objectContaining({ notHandedIn: true }));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
    });

    describe('grade that hydrates after mount (#643)', () => {
        const hydrated = {
            id: 'sr-real',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '', selectedPoints: 80 }],
            overallComment: 'Real feedback',
            isPeerReview: false,
            gradedAt: '2026-01-01T00:00:00Z',
        };

        it('adopts the saved grade instead of saving a blank duplicate', () => {
            renderPage();
            // The store hands out a new array when hydration merges records.
            mockAppValue.studentRubrics = [hydrated] as never[];
            // Any re-render picks up the newly merged record.
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr-real',
                    overallComment: 'Real feedback',
                    entries: [expect.objectContaining({ levelId: 'l2', selectedPoints: 80 })],
                })
            );
        });

        it('lays the teacher edits over the existing record when already editing', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            mockAppValue.studentRubrics = [hydrated] as never[];
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr-real',
                    overallComment: 'Real feedback',
                    entries: [expect.objectContaining({ levelId: 'l1' })],
                })
            );
        });
    });

    describe('a co-teacher’s live edit to an already-loaded grade (#1061)', () => {
        const original: StudentRubric = {
            id: 'sr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
            overallComment: '',
            isPeerReview: false,
            gradedAt: '2026-01-01T00:00:00Z',
        };
        // The colleague changes the level only (comment untouched) — used by the "not editing" case.
        const remoteLevelChange: StudentRubric = {
            ...original,
            entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
            lastEditedBy: 'colleague-id',
        };
        // The colleague adds feedback only, without touching the level — used by the "already
        // editing" case, so a real conflict exists between the teacher's own level pick and the
        // colleague's comment, on two different fields.
        const remoteCommentOnly: StudentRubric = {
            ...original,
            overallComment: 'Changed by a colleague',
            lastEditedBy: 'colleague-id',
        };

        it('adopts the colleague’s edit when the teacher has not started editing', () => {
            mockAppValue.studentRubrics = [original] as never[];
            renderPage();
            // Realtime (StorageSync.ts's unfiltered student_rubrics subscription) drives a
            // hydratePartial merge that hands this page a NEW array — same record id, changed
            // content — without the page ever reloading or re-navigating.
            mockAppValue.studentRubrics = [remoteLevelChange] as never[];
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr1',
                    entries: [expect.objectContaining({ levelId: 'l2' })],
                })
            );
        });

        it('lays the teacher’s own in-progress edit over the colleague’s, instead of being clobbered by it', () => {
            mockAppValue.studentRubrics = [original] as never[];
            renderPage();
            fireEvent.click(screen.getAllByText('Good')[0]); // teacher's own unsaved change (l1 -> l2)
            mockAppValue.studentRubrics = [remoteCommentOnly] as never[];
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr1',
                    overallComment: 'Changed by a colleague', // the field the teacher never touched
                    entries: [expect.objectContaining({ levelId: 'l2' })], // the teacher's own pick
                })
            );
        });
    });

    it('toggles to the grid layout and selects a level cell', () => {
        renderPage();
        fireEvent.click(screen.getByText('common.view_grid'));
        // The grid renders each level as a cell button; select "Excellent".
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l1' })]),
            })
        );
    });

    it('supports the criterion-letter + number chord to select a level', () => {
        renderPage();
        fireEvent.keyDown(window, { key: 'a' });
        fireEvent.keyDown(window, { key: '1' });
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l1' })]),
            })
        );
    });

    it('saves and advances to the next student', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}'));
        expect(mockSaveStudentRubric).toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
    });

    describe('keyboard save shortcuts (#624)', () => {
        it('Ctrl+S saves and stays on the student', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.keyDown(window, { key: 's', ctrlKey: true });
            expect(mockSaveStudentRubric).toHaveBeenCalled();
            expect(mockNavigate).not.toHaveBeenCalled();
        });

        it('Ctrl+Enter saves and advances, replacing the history entry', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
            expect(mockSaveStudentRubric).toHaveBeenCalled();
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
        });

        const gradedRecord = (id: string, studentId: string) => ({
            id,
            rubricId: 'r1',
            studentId,
            entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
            overallComment: '',
            isPeerReview: false,
        });

        it.each([
            ['Ctrl+S', { key: 's', ctrlKey: true }],
            ['Ctrl+Enter', { key: 'Enter', ctrlKey: true }],
        ])('%s on the last ungraded student announces completion and stays', (_label, keys) => {
            (mockStudentRubricsArr as unknown[]).push(gradedRecord('sr-bob', 's2'));
            try {
                renderPage();
                expect(
                    screen.queryByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')
                ).not.toBeInTheDocument();
                fireEvent.click(screen.getByText('Excellent'));
                fireEvent.keyDown(window, keys);
                expect(mockSaveStudentRubric).toHaveBeenCalled();
                expect(mockShowToast).toHaveBeenCalledWith('gradeStudent.all_students_graded', 'success');
                expect(mockNavigate).not.toHaveBeenCalled();
            } finally {
                mockStudentRubricsArr.length = 0;
            }
        });

        it('still wraps round to graded students for a review pass once everyone is graded', () => {
            (mockStudentRubricsArr as unknown[]).push(gradedRecord('sr-alice', 's1'), gradedRecord('sr-bob', 's2'));
            try {
                renderPage();
                fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
                expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
                expect(mockShowToast).not.toHaveBeenCalledWith('gradeStudent.all_students_graded', 'success');
            } finally {
                mockStudentRubricsArr.length = 0;
            }
        });

        it('does not announce completion while other students are ungraded', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
            expect(mockShowToast).not.toHaveBeenCalledWith('gradeStudent.all_students_graded', 'success');
        });
    });

    describe('saving with nothing scored (#620)', () => {
        it('asks before saving a blank grade and saves only on confirm', async () => {
            renderPage();
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(await screen.findByText('gradeStudent.confirm_nothing_scored_message')).toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();

            fireEvent.click(screen.getByText('gradeStudent.confirm_nothing_scored_save'));
            // The Save button flips to "Saved" once the confirmed save has gone through.
            expect((await screen.findAllByText('gradeStudent.action_saved')).length).toBeGreaterThan(0);
            expect(mockSaveStudentRubric).toHaveBeenCalled();
        });

        it('does not save when the confirmation is cancelled', async () => {
            renderPage();
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            await screen.findByText('gradeStudent.confirm_nothing_scored_message');
            fireEvent.click(screen.getByText('common.cancel'));
            expect(screen.queryByText('gradeStudent.confirm_nothing_scored_message')).not.toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(screen.queryByText('gradeStudent.action_saved')).not.toBeInTheDocument();
        });

        it('skips an ungraded student on Save & Next without creating a grade', () => {
            renderPage();
            fireEvent.click(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}'));
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith(
                expect.stringContaining('gradeStudent.skipped_nothing_scored'),
                'info'
            );
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
        });

        it('saves without asking when only a comment was written', () => {
            renderPage();
            const editors = screen.getAllByTestId('tiptap-mock');
            fireEvent.change(editors[editors.length - 1], { target: { value: 'See me after class' } });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalled();
        });
    });

    it('opens the keyboard shortcuts panel via the "?" key', () => {
        renderPage();
        fireEvent.keyDown(window, { key: '?' });
        expect(screen.getByText('gradeStudent.shortcuts_title')).toBeInTheDocument();
    });

    describe('Assign Essay modal prefill', () => {
        const existingAssignment = {
            rubricId: 'r1',
            studentId: 's2', // Bob — a different student than the one being graded here (Alice)
            teacherKey: 'tk-existing',
            title: 'Essay Test',
            prompt: 'Write a short story...',
            readOnlyAfterSubmit: true,
            createdAt: '2024-01-01T00:00:00Z',
        };
        // Neither row belongs to 's1' (Alice, the student being graded in these tests),
        // so the "this student's own row" shortcut never applies and the ambiguity
        // check (distinct teacherKey groups sharing rubricId) is what's exercised.
        const ambiguousAssignment = {
            ...existingAssignment,
            teacherKey: 'tk-another-essay',
            title: 'A Different Essay',
            prompt: 'A completely different prompt',
        };

        afterEach(() => {
            mockAppValue.essayAssignments = [];
        });

        it('pre-fills the prompt from an existing assignment for this rubric', () => {
            mockAppValue.essayAssignments = [existingAssignment];
            renderPage();
            fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
            fireEvent.click(screen.getByText('gradeStudent.action_essay'));
            expect(screen.getByLabelText(/prompt_label/)).toHaveValue('Write a short story...');
        });

        it('does not guess a prompt when the rubric is used by more than one distinct essay', () => {
            // Two distinct teacherKey groups share rubricId 'r1' — neither is "the" essay
            // for this rubric, so guessing could prefill the wrong prompt/limits.
            mockAppValue.essayAssignments = [existingAssignment, ambiguousAssignment];
            renderPage();
            fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
            fireEvent.click(screen.getByText('gradeStudent.action_essay'));
            expect(screen.getByLabelText(/prompt_label/)).toHaveValue('');
        });
    });
});
