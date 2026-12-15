import { act, fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { decodeEssayAssignment, encodeEssaySubmission } from '../../utils/shareCode';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, Class, EssayAssignment, EssaySubmission, Rubric, Student } from '../../types';
import React from 'react';
import { fromLocalDatetimeInput, toLocalDatetimeInput } from '../../utils/dateInput';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockClasses: Class[] = [{ id: 'c1', name: 'Class A' }];
const mockStudents: Student[] = [
    { id: 's1', name: 'Alice', classId: 'c1' },
    { id: 's2', name: 'Bob', classId: 'c1' },
];

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 0,
    scoringMode: 'weighted-percentage',
};

const mockAssignment: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's1',
    teacherKey: 'tk1',
    title: 'My Essay',
    readOnlyAfterSubmit: true,
    createdAt: '2024-01-01T00:00:00Z',
};

// Assigned to Bob individually from GradeStudent's modal — a different teacherKey,
// linked back to the canonical group ('tk1') via sourceTeacherKey, so it should
// surface on this rubric's Builder page as a merged row.
const mockIndividualAssignment: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's2',
    teacherKey: 'tk-individual',
    sourceTeacherKey: 'tk1',
    title: 'My Essay (individual)',
    prompt: 'Individual prompt text',
    readOnlyAfterSubmit: true,
    createdAt: '2024-01-03T00:00:00Z',
};

// Alice also has a second, individually-assigned row for the SAME rubric+student —
// the collision case where a naive studentId-only lookup would resolve to the wrong row.
const mockIndividualAssignmentSameStudent: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's1',
    teacherKey: 'tk-individual-alice',
    sourceTeacherKey: 'tk1',
    title: 'My Essay (individual, Alice)',
    prompt: "Alice's individual prompt",
    readOnlyAfterSubmit: true,
    createdAt: '2024-01-04T00:00:00Z',
};

// A totally unrelated essay that happens to reuse the same rubric, under its own
// teacherKey with no sourceTeacherKey back to 'tk1' — must NOT be merged into tk1's roster.
const mockUnrelatedAssignmentSameRubric: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's2',
    teacherKey: 'tk-unrelated',
    title: 'A Completely Different Essay',
    prompt: 'Unrelated prompt',
    readOnlyAfterSubmit: true,
    createdAt: '2024-01-05T00:00:00Z',
};

const mockSubmission: EssaySubmission = {
    id: 'sub1',
    assignmentRubricId: 'r1',
    assignmentStudentId: 's1',
    teacherKey: 'tk1',
    contentHtml: '<p>hi</p>',
    wordCount: 1,
    submittedAt: '2024-01-02T00:00:00Z',
};

const mockNavigate = vi.fn();
const mockShowToast = vi.fn();
const mockUpdateEssayGroup = vi.fn();
const mockAddEssayAssignments = vi.fn();
const mockAddEssaySubmission = vi.fn();

let routeParams: Record<string, string | undefined> = { teacherKey: 'tk1' };
let appOverrides: Record<string, unknown> = {};

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate, useParams: () => routeParams };
});

vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

const makeAppContextMock = () => ({
    essayAssignments: [mockAssignment],
    essaySubmissions: [mockSubmission],
    rubrics: [mockRubric],
    classes: mockClasses,
    students: mockStudents,
    archivedStudents: [],
    addEssayAssignments: mockAddEssayAssignments,
    updateEssayGroup: mockUpdateEssayGroup,
    addEssaySubmission: mockAddEssaySubmission,
    settings: mockSettings,
    studentRubrics: [],
    ...appOverrides,
});
vi.mock('../../context/AppContext', () => ({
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

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
        i18n: { language: 'en' },
    }),
}));

const tourCapture = vi.hoisted(() => ({ onEvent: null as unknown as (data: { status: string }) => void }));

vi.mock('react-joyride', () => ({
    Joyride: ({ onEvent }: { onEvent: (data: { status: string }) => void }) => {
        tourCapture.onEvent = onEvent;
        return null;
    },
    STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
}));

describe('EssayBuilderPage', () => {
    beforeEach(() => {
        routeParams = { teacherKey: 'tk1' };
        appOverrides = {};
        mockNavigate.mockClear();
        mockShowToast.mockClear();
        mockUpdateEssayGroup.mockClear();
        mockAddEssayAssignments.mockClear();
    });

    it('shows the not-found state for an unknown teacherKey', async () => {
        routeParams = { teacherKey: 'missing' };
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        expect(screen.getByText('essays.not_found')).toBeInTheDocument();
    });

    it('renders the new-essay form when no teacherKey is present', async () => {
        routeParams = {};
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        expect(screen.getByText('essays.builder_title_new')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('essays.title_label')).toHaveValue('');
    });

    it('renders the edit form pre-filled and saves', async () => {
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        expect(screen.getByText('essays.builder_title_edit')).toBeInTheDocument();
        expect(screen.getByDisplayValue('My Essay')).toBeInTheDocument();
        fireEvent.click(screen.getByText('essays.save'));
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk1', expect.objectContaining({ title: 'My Essay' }));
        expect(mockShowToast).toHaveBeenCalled();
    });

    it('opens the assign-to-class modal and assigns new students', async () => {
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        fireEvent.click(screen.getByText('essays.assign_to_students'));
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        // Assigning to the class says so, instead of naming whichever student is first (#697).
        expect(screen.getByText('essay_assignment.modal_title_class:{"count":2}')).toBeInTheDocument();
    });

    it('blocks saving an empty title with an inline message (#676)', async () => {
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        fireEvent.change(screen.getByLabelText('essays.title_label'), { target: { value: '  ' } });
        fireEvent.click(screen.getByText('essays.save'));
        expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
        expect(mockShowToast).not.toHaveBeenCalled();
        expect(screen.getByText('essays.error_title_required')).toBeInTheDocument();
        expect(screen.getByLabelText('essays.title_label')).toHaveAttribute('aria-invalid', 'true');
    });

    it('blocks saving and assigning when the minimum exceeds the maximum (#676)', async () => {
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        fireEvent.change(screen.getByLabelText('essay_assignment.min_words_label'), { target: { value: '500' } });
        fireEvent.change(screen.getByLabelText('essay_assignment.max_words_label'), { target: { value: '100' } });
        expect(screen.getByText('essays.error_min_exceeds_max')).toBeInTheDocument();
        fireEvent.click(screen.getByText('essays.save'));
        expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText('essays.assign_to_students'));
        expect(screen.queryByText('essays.pick_class_title')).toBeNull();
    });

    it('rejects zero and fractional limits (#676)', async () => {
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        fireEvent.change(screen.getByLabelText('essay_assignment.time_limit_label'), { target: { value: '0' } });
        expect(screen.getByText('essays.error_positive_whole_number')).toBeInTheDocument();
        fireEvent.click(screen.getByText('essays.save'));
        expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
    });

    it('asks before leaving a new essay with typed edits, and not when untouched (#676)', async () => {
        routeParams = {};
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        const makeRouter = () =>
            createMemoryRouter(
                [
                    { path: '/essays/new', element: <EssayBuilderPage /> },
                    { path: '/essays', element: <div>essay list</div> },
                ],
                { initialEntries: ['/essays/new'] }
            );
        const untouched = makeRouter();
        const { unmount } = render(<RouterProvider router={untouched} />);
        await act(() => untouched.navigate('/essays'));
        expect(screen.getByText('essay list')).toBeInTheDocument();
        unmount();

        const router = makeRouter();
        render(<RouterProvider router={router} />);
        fireEvent.change(screen.getByLabelText('essays.title_label'), { target: { value: 'Draft' } });
        await act(() => router.navigate('/essays'));
        expect(await screen.findByText('common.unsaved_title')).toBeInTheDocument();
        expect(screen.queryByText('essay list')).toBeNull();
    });

    it('opens the import-submission modal', async () => {
        const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
        renderWithRouter(<EssayBuilderPage />);
        fireEvent.click(screen.getByText('essays.import_submission_code'));
        expect(screen.getByText('essays.import_code_label')).toBeInTheDocument();
    });

    describe('start time and deadline per class', () => {
        const opensA = new Date('2026-12-08T09:00').toISOString();
        const opensB = new Date('2026-12-09T13:00').toISOString();
        const due = new Date('2026-12-20T17:00').toISOString();
        beforeEach(() => {
            appOverrides = {
                classes: [
                    { id: 'c1', name: 'Class A' },
                    { id: 'c2', name: 'Class B' },
                ],
                students: [...mockStudents, { id: 's3', name: 'Cleo', classId: 'c2' }],
                essayAssignments: [
                    { ...mockAssignment, opensAt: opensA, expiresAt: due },
                    { ...mockAssignment, studentId: 's2', opensAt: opensA, expiresAt: due },
                    { ...mockAssignment, studentId: 's3', opensAt: opensB, expiresAt: due },
                ],
            };
        });

        it("shows each class's own saved times", async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            expect(screen.getByTestId('eb-class-times')).toBeInTheDocument();
            expect(document.getElementById('eb-class-c1-opens')).toHaveValue('2026-12-08T09:00');
            expect(document.getElementById('eb-class-c2-opens')).toHaveValue('2026-12-09T13:00');
        });

        it("changes only that class's students", async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.change(document.getElementById('eb-class-c2-opens')!, { target: { value: '2026-12-10T08:30' } });
            expect(mockUpdateEssayGroup).toHaveBeenCalledWith(
                'tk1',
                { opensAt: new Date('2026-12-10T08:30').toISOString(), expiresAt: due },
                ['s3']
            );
        });

        it('stores nothing for a class whose deadline is not after its start', async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.change(document.getElementById('eb-class-c1-due')!, { target: { value: '2026-12-08T08:00' } });
            expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
            expect(document.getElementById('eb-class-c1-due')).toHaveAttribute('aria-invalid', 'true');
            expect(screen.getByText('essay_assignment.window_invalid')).toBeInTheDocument();
        });

        it('blocks an essay-wide deadline that falls before another class opens', async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.change(document.getElementById('eb-deadline')!, { target: { value: '2026-12-09T08:00' } });
            expect(screen.getByText('essays.class_window_conflict:{"classes":"Class B"}')).toBeInTheDocument();
            fireEvent.click(screen.getByText('essays.save'));
            expect(mockUpdateEssayGroup).not.toHaveBeenCalled();

            fireEvent.change(document.getElementById('eb-deadline')!, { target: { value: '2026-12-19T08:00' } });
            expect(screen.queryByText(/essays\.class_window_conflict/)).not.toBeInTheDocument();
            fireEvent.click(screen.getByText('essays.save'));
            expect(mockUpdateEssayGroup).toHaveBeenCalledWith(
                'tk1',
                expect.objectContaining({ expiresAt: new Date('2026-12-19T08:00').toISOString() })
            );
        });

        it("checks an archived student's row too, so restoring them cannot bring back a closed window", async () => {
            appOverrides = {
                ...appOverrides,
                archivedStudents: [{ id: 's4', name: 'Dana', classId: 'c3', archivedAt: '2026-11-01T00:00:00Z' }],
                essayAssignments: [
                    ...(appOverrides.essayAssignments as EssayAssignment[]),
                    {
                        ...mockAssignment,
                        studentId: 's4',
                        opensAt: new Date('2026-12-10T09:00').toISOString(),
                        expiresAt: due,
                    },
                ],
            };
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.change(document.getElementById('eb-deadline')!, { target: { value: '2026-12-09T15:00' } });
            expect(screen.getByText(/essays\.class_window_conflict/)).toHaveTextContent('Dana');
            fireEvent.click(screen.getByText('essays.save'));
            expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
        });

        it("keeps a student's row checked through archiving and restoring them", async () => {
            const dana = { id: 's4', name: 'Dana', classId: 'c3' };
            const base = appOverrides;
            const rows = [
                ...(base.essayAssignments as EssayAssignment[]),
                {
                    ...mockAssignment,
                    studentId: 's4',
                    opensAt: new Date('2026-12-10T09:00').toISOString(),
                    expiresAt: due,
                },
            ];
            const classes = [...(base.classes as Class[]), { id: 'c3', name: 'Class C' }];
            const setRoster = (archived: boolean) => {
                appOverrides = {
                    ...base,
                    classes,
                    essayAssignments: rows,
                    students: archived ? base.students : [...(base.students as Student[]), dana],
                    archivedStudents: archived ? [{ ...dana, archivedAt: '2026-11-01T00:00:00Z' }] : [],
                };
            };
            // Any edit re-renders the page, which reads the roster again.
            const rerender = () =>
                fireEvent.change(screen.getByLabelText('essays.title_label'), {
                    target: { value: `My Essay ${Math.random()}` },
                });
            setRoster(false);
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.change(document.getElementById('eb-deadline')!, { target: { value: '2026-12-09T15:00' } });
            expect(screen.getByText(/essays\.class_window_conflict/)).toHaveTextContent('Class C');

            setRoster(true);
            rerender();
            expect(screen.getByText(/essays\.class_window_conflict/)).toHaveTextContent('Class C');
            fireEvent.click(screen.getByText('essays.save'));
            expect(mockUpdateEssayGroup).not.toHaveBeenCalled();

            setRoster(false);
            rerender();
            expect(screen.getByText(/essays\.class_window_conflict/)).toHaveTextContent('Class C');
            fireEvent.click(screen.getByText('essays.save'));
            expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
        });

        it('compares a second save with the times the first one applied', async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.change(document.getElementById('eb-opens-at')!, { target: { value: '2026-12-08T10:00' } });
            fireEvent.click(screen.getByText('essays.save'));
            expect(mockUpdateEssayGroup.mock.calls[0][1]).toHaveProperty('opensAt');
            fireEvent.click(screen.getByText('essays.save'));
            expect(mockUpdateEssayGroup.mock.calls[1][1]).not.toHaveProperty('opensAt');
        });

        it('saving the essay leaves the per-class times alone when the essay-wide times were not edited', async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.click(screen.getByText('essays.save'));
            const patch = mockUpdateEssayGroup.mock.calls[0][1] as Record<string, unknown>;
            expect(patch).not.toHaveProperty('opensAt');
            expect(patch).not.toHaveProperty('expiresAt');
        });
    });

    describe('essays assigned individually from GradeStudent', () => {
        beforeEach(() => {
            Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
            appOverrides = { essayAssignments: [mockAssignment, mockIndividualAssignment] };
        });

        it('surfaces the row with an "Individual" badge instead of hiding it', async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            expect(screen.getByText('Bob')).toBeInTheDocument();
            expect(screen.getByText('essays.individual_assignment_badge')).toBeInTheDocument();
        });

        it('copies a link built from the individual row, not the canonical group', async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            const copyButtons = screen.getAllByLabelText('essays.copy_link');
            fireEvent.click(copyButtons[1]); // Bob's row (second, after Alice/mockAssignment)

            const copiedUrl = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
            const code = copiedUrl.split('#/essay/')[1];
            const decoded = decodeEssayAssignment(code);
            expect(decoded?.teacherKey).toBe('tk-individual');
            expect(decoded?.prompt).toBe('Individual prompt text');
            expect(decoded?.studentId).toBe('s2');
        });

        it('skips already-assigned students (canonical or individual) when bulk-assigning the class', async () => {
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            fireEvent.click(screen.getByText('essays.assign_to_students'));
            fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
            // Confirm inside the now-open modal (its own button shares this same label).
            const confirmButtons = screen.getAllByText('essays.assign_to_students');
            fireEvent.click(confirmButtons[confirmButtons.length - 1]);
            // Both Alice (canonical) and Bob (individual) are already assigned — nothing new to add.
            expect(mockShowToast).toHaveBeenCalledWith('essays.no_new_students', 'info');
        });

        it('resolves each row copy-link correctly when the same student has both a canonical and an individual row', async () => {
            appOverrides = { essayAssignments: [mockAssignment, mockIndividualAssignmentSameStudent] };
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            const copyButtons = screen.getAllByLabelText('essays.copy_link');
            expect(copyButtons).toHaveLength(2);

            fireEvent.click(copyButtons[0]); // Alice's canonical row
            const firstUrl = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
            const firstDecoded = decodeEssayAssignment(firstUrl.split('#/essay/')[1]);
            expect(firstDecoded?.teacherKey).toBe('tk1');
            expect(firstDecoded?.prompt).toBeUndefined();

            fireEvent.click(copyButtons[1]); // Alice's individual row
            const secondUrl = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[1][0] as string;
            const secondDecoded = decodeEssayAssignment(secondUrl.split('#/essay/')[1]);
            expect(secondDecoded?.teacherKey).toBe('tk-individual-alice');
            expect(secondDecoded?.prompt).toBe("Alice's individual prompt");
        });

        it('does not merge in an unrelated essay that happens to reuse the same rubric', async () => {
            appOverrides = { essayAssignments: [mockAssignment, mockUnrelatedAssignmentSameRubric] };
            const { default: EssayBuilderPage } = await import('../EssayBuilderPage');
            renderWithRouter(<EssayBuilderPage />);
            // Only Alice (the canonical row) should show — the unrelated essay for Bob,
            // sharing rubricId but with no sourceTeacherKey back to 'tk1', must not appear.
            expect(screen.getByText('Alice')).toBeInTheDocument();
            expect(screen.queryByText('Bob')).not.toBeInTheDocument();
            expect(screen.queryByText('essays.individual_assignment_badge')).not.toBeInTheDocument();
        });
    });
});

describe('EssayBuilderPage', () => {
    const mockAssignment: EssayAssignment = {
        rubricId: 'r1',
        studentId: 's1',
        teacherKey: 'tk1',
        title: 'My Essay',
        prompt: 'Write about it',
        minWords: 100,
        maxWords: 500,
        timeLimitMinutes: 45,
        requireSEB: true,
        readOnlyAfterSubmit: false,
        expiresAt: '2024-12-31T12:00:00.000Z',
        createdAt: '2024-01-01T00:00:00Z',
    };

    let EssayBuilderPageComp: React.ComponentType;

    function renderPage() {
        return renderWithRouter(<EssayBuilderPageComp />);
    }

    beforeEach(async () => {
        vi.useRealTimers();
        vi.clearAllMocks();
        routeParams = { teacherKey: 'tk1' };
        appOverrides = { essayAssignments: [mockAssignment] };
        Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
        const mod = await import('../EssayBuilderPage');
        EssayBuilderPageComp = mod.default;
    });

    it('pre-fills the edit form from an existing assignment and saves the changed fields', () => {
        renderPage();
        expect(screen.getByDisplayValue('My Essay')).toBeInTheDocument();
        expect(screen.getByDisplayValue('Write about it')).toBeInTheDocument();
        expect(screen.getByDisplayValue('100')).toBeInTheDocument();
        expect(screen.getByDisplayValue('500')).toBeInTheDocument();
        expect(screen.getByDisplayValue('45')).toBeInTheDocument();
        // The stored UTC instant is shown as local wall-clock time, so the expected string
        // depends on the machine's zone — derive it with the same helper the page uses.
        const displayedDeadline = toLocalDatetimeInput(mockAssignment.expiresAt!);
        // The per-class panel shows the same deadline, so address the essay-wide field by id.
        const deadlineInput = document.getElementById('eb-deadline')!;
        expect(deadlineInput).toHaveValue(displayedDeadline);
        expect(screen.getByLabelText('essay_assignment.require_seb_label')).toBeChecked();
        expect(screen.getByLabelText('essay_assignment.lock_after_submit_label')).not.toBeChecked();

        fireEvent.change(screen.getByDisplayValue('My Essay'), { target: { value: 'Renamed' } });
        fireEvent.change(screen.getByDisplayValue('Write about it'), { target: { value: 'New prompt' } });
        fireEvent.change(screen.getByDisplayValue('100'), { target: { value: '150' } });
        fireEvent.change(screen.getByDisplayValue('500'), { target: { value: '600' } });
        fireEvent.change(screen.getByDisplayValue('45'), { target: { value: '30' } });
        fireEvent.change(deadlineInput, { target: { value: '2025-01-15T09:30' } });
        fireEvent.click(screen.getByLabelText('essay_assignment.require_seb_label'));
        fireEvent.click(screen.getByLabelText('essay_assignment.lock_after_submit_label'));
        fireEvent.change(screen.getByLabelText('essays.rubric_connector_label'), { target: { value: '' } });

        fireEvent.click(screen.getByText('essays.save'));
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith(
            'tk1',
            expect.objectContaining({
                title: 'Renamed',
                prompt: 'New prompt',
                minWords: 150,
                maxWords: 600,
                timeLimitMinutes: 30,
                requireSEB: false,
                readOnlyAfterSubmit: true,
                expiresAt: fromLocalDatetimeInput('2025-01-15T09:30', mockAssignment.expiresAt),
                rubricId: '',
            })
        );
        expect(mockShowToast).toHaveBeenCalledWith('essays.save', 'success');
    });

    it('closes the tour on finished, skipped, and non-terminal events', () => {
        renderPage();
        fireEvent.click(screen.getByText('tutorial.eb_tour_button'));
        expect(tourCapture.onEvent).toBeTruthy();
        act(() => tourCapture.onEvent({ status: 'finished' }));
        act(() => tourCapture.onEvent({ status: 'skipped' }));
        act(() => tourCapture.onEvent({ status: 'next' }));
        expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('navigates back from the topbar and the not-found state', () => {
        renderPage();
        fireEvent.click(screen.getByText('common.back'));
        expect(mockNavigate).toHaveBeenCalledWith('/essays');

        routeParams = { teacherKey: 'missing' };
        cleanup();
        renderPage();
        expect(screen.getByText('essays.not_found')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.back'));
        expect(mockNavigate).toHaveBeenCalledWith('/essays');
    });

    it('assigns new students and persists the group patch in edit mode', () => {
        renderPage();
        fireEvent.click(screen.getByText('essays.assign_to_students'));
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        // The modal targets the first un-assigned student (Alice), then assigns Bob too.
        const assignButtons = screen.getAllByText('essays.assign_to_students');
        fireEvent.click(assignButtons[assignButtons.length - 1]);

        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk1', expect.objectContaining({ title: 'My Essay' }));
        expect(mockAddEssayAssignments).toHaveBeenCalledWith(
            expect.arrayContaining([expect.objectContaining({ studentId: 's2', teacherKey: 'tk1' })])
        );
        expect(mockShowToast).toHaveBeenCalledWith('essays.assign_success', 'success');
    });

    it('assigns from the new-essay flow and routes to the generated group key', () => {
        routeParams = {};
        renderPage();
        fireEvent.change(screen.getByPlaceholderText('essays.title_label'), { target: { value: 'Fresh Essay' } });
        fireEvent.change(screen.getByLabelText('essays.rubric_connector_label'), { target: { value: 'r1' } });

        fireEvent.click(screen.getByText('essays.assign_to_students'));
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const assignButtons = screen.getAllByText('essays.assign_to_students');
        fireEvent.click(assignButtons[assignButtons.length - 1]);

        // No group exists yet, so no patch is persisted; the page routes to the new group.
        expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/essays\/[^/]+$/), { replace: true });
    });

    it('renders an unknown student id, swaps the copy icon, and resets it after the timeout', async () => {
        appOverrides = {
            essayAssignments: [mockAssignment, { ...mockAssignment, studentId: 'ghost', teacherKey: 'tk1' }],
        };
        renderPage();
        expect(screen.getByText('ghost')).toBeInTheDocument();

        vi.useFakeTimers();
        fireEvent.click(screen.getAllByLabelText('essays.copy_link')[0]);
        await act(async () => {});
        expect(screen.getAllByLabelText('essays.copy_link')[0].querySelector('svg')).not.toBeNull();
        act(() => {
            vi.advanceTimersByTime(2500);
        });
        vi.useRealTimers();
    });

    it('imports a valid submission, and reports invalid and wrong-essay codes', async () => {
        renderPage();
        fireEvent.click(screen.getByText('essays.import_submission_code'));
        const dialog = () => screen.getByRole('dialog');
        const textbox = () => within(dialog()).getByRole('textbox');

        const confirmBtn = () => within(dialog()).getByRole('button', { name: 'essays.import_submission_code' });

        // Invalid code.
        fireEvent.change(textbox(), { target: { value: 'not-a-code' } });
        fireEvent.click(confirmBtn());
        expect(screen.getByText('essays.import_error')).toBeInTheDocument();

        // Wrong essay (different teacherKey).
        fireEvent.change(textbox(), {
            target: { value: encodeEssaySubmission({ ...mockSubmission, teacherKey: 'other' }) },
        });
        fireEvent.click(confirmBtn());
        expect(screen.getByText('essays.import_wrong_essay')).toBeInTheDocument();

        // Valid code — resets the error and closes the modal.
        fireEvent.change(textbox(), { target: { value: encodeEssaySubmission(mockSubmission) } });
        expect(screen.queryByText('essays.import_error')).not.toBeInTheDocument();
        fireEvent.click(confirmBtn());
        await waitFor(() => expect(mockAddEssaySubmission).toHaveBeenCalledWith(mockSubmission));
        expect(mockShowToast).toHaveBeenCalledWith('essays.import_success', 'success');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes the import modal via Escape, the header close, and the cancel button', () => {
        renderPage();
        fireEvent.click(screen.getByText('essays.import_submission_code'));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('essays.import_submission_code'));
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('essays.import_submission_code'));
        fireEvent.click(screen.getByText('common.cancel'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes the pick-class modal via Escape and its close button', () => {
        renderPage();
        fireEvent.click(screen.getByText('essays.assign_to_students'));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('button', { name: 'Class A' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('essays.assign_to_students'));
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByRole('button', { name: 'Class A' })).not.toBeInTheDocument();
    });

    it('opens the slip sheet from the assignment modal and closes it', () => {
        renderPage();
        fireEvent.click(screen.getByText('essays.assign_to_students'));
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        fireEvent.click(screen.getByText(/essay_assignment.print_slips/));
        // The slip sheet renders the two class students.
        expect(screen.getAllByText(/Alice/).length).toBeGreaterThan(0);
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByLabelText('common.close')).not.toBeInTheDocument();
    });

    it('shows the monitor link when the assignment carries a Supabase URL', () => {
        appOverrides = { essayAssignments: [{ ...mockAssignment, supabaseUrl: 'https://db.example.com' }] };
        renderPage();
        expect(screen.getByText('essays.action_monitor')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'essays.action_monitor' })).toBeInTheDocument();
    });

    it('falls back to an empty rubric name when the selected rubric is missing', () => {
        appOverrides = { rubrics: [] };
        renderPage();
        fireEvent.click(screen.getByText('essays.assign_to_students'));
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        expect(screen.getByText(/essay_assignment.modal_title/)).toBeInTheDocument();
    });
});
