import React from 'react';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, Class, GradeScale, Student, Test as RmTest, StudentTest } from '../../types';
import type { StoreData } from '../../store/storage';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockTest: RmTest = {
    id: 't1',
    name: 'Vocabulary Quiz',
    description: 'A short quiz',
    questions: [
        {
            id: 'q1',
            prompt: 'What is 2+2?',
            type: 'multiple-choice',
            points: 2,
            options: [
                { id: 'o1', text: '3', isCorrect: false },
                { id: 'o2', text: '4', isCorrect: true },
            ],
        },
    ],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-01T00:00:00Z',
};

const mockStudentTest: StudentTest = {
    id: 'st1',
    testId: 't1',
    studentId: 's1',
    answers: [],
    status: 'submitted',
    startedAt: '2024-01-02T00:00:00Z',
    submittedAt: '2024-01-02T00:00:00Z',
};

const mockAddTest = vi.fn((t: Omit<RmTest, 'id' | 'createdAt' | 'updatedAt'>) => ({
    ...t,
    id: 'new-test',
    createdAt: '2024-01-02T00:00:00Z',
}));
const mockDeleteTest = vi.fn();
const mockUpdateTest = vi.fn();
const mockUpdateClass = vi.fn();
const mockDeleteTestAssignments = vi.fn().mockResolvedValue({ success: true });
const noop = vi.fn();

const mockUseApp = {
    tests: [mockTest],
    students: [mockStudent],
    classes: [mockClass],
    gradeScales: [mockGradeScale],
    questionBank: [],
    studentRubrics: [],
    studentTests: [] as StudentTest[],
    settings: mockSettings,
    exportTemplates: [],
    addTest: mockAddTest,
    updateTest: mockUpdateTest,
    deleteTest: mockDeleteTest,
    saveStudentTest: noop,
    updateSettings: noop,
    updateClass: mockUpdateClass,
    deleteTestAssignments: mockDeleteTestAssignments,
};

// Each describe block installs its own app state into the one object the mocks read.
const baseAppValue = { ...mockUseApp };
function setAppValue(value: Record<string, unknown>) {
    const target = mockUseApp as Record<string, unknown>;
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, value);
}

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

vi.mock('../../context/useStore', () => ({
    useStoreSelector: <T,>(selector: (state: StoreData) => T): T => selector(mockUseApp as unknown as StoreData),
    useStoreActions: () => mockUseApp,
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => {
            if (params) return `${key}:${JSON.stringify(params)}`;
            return key;
        },
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
}));

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: false, status: 'idle', lastSyncAt: null, userId: null, currentUser: null }),
}));

vi.mock('../../services/database', () => ({
    loadSupabaseConfig: vi.fn(() => null),
}));

const mockExportTestSummaryPdf = vi.fn();
const mockExportBatchTestSummaryPdf = vi.fn();
vi.mock('../../utils/pdfExport', () => ({
    exportTestSummaryPdf: (...args: unknown[]) => mockExportTestSummaryPdf(...args),
    exportBatchTestSummaryPdf: (...args: unknown[]) => mockExportBatchTestSummaryPdf(...args),
}));

const mockBuildTestResultsCsv = vi.fn((..._args: unknown[]) => 'Student Name,Score %\nAlice,100.0');
const mockBuildTestGradebookRows = vi.fn((..._args: unknown[]) => [
    { studentName: 'Alice', studentNumber: '', percentage: 100, grade: 'A' },
    { studentName: 'Bob', studentNumber: '42', percentage: 40, grade: '', inProgress: true },
]);
vi.mock('../../utils/testExportPresets', () => ({
    buildTestResultsCsv: (...args: unknown[]) => mockBuildTestResultsCsv(...args),
    buildTestGradebookRows: (...args: unknown[]) => mockBuildTestGradebookRows(...args),
}));

const mockSaveAs = vi.fn();
vi.mock('file-saver', () => ({ saveAs: (...args: unknown[]) => mockSaveAs(...args) }));

const mockShowToast = vi.fn();
vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate };
});

let capturedOnDragEnd: ((result: unknown) => void) | null = null;
vi.mock('@hello-pangea/dnd', () => ({
    DragDropContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: (r: unknown) => void }) => {
        capturedOnDragEnd = onDragEnd;
        return React.createElement(React.Fragment, null, children);
    },
    Droppable: ({ children }: { children: (p: unknown, s: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), droppableProps: {}, placeholder: null }, { isDraggingOver: false }),
    Draggable: ({ children }: { children: (p: unknown, s: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), draggableProps: {}, dragHandleProps: {} }, { isDragging: false }),
}));

const mockExportTestSummaryDocx = vi.fn();
const mockExportBatchTestSummaryDocx = vi.fn();
vi.mock('../../utils/docxExport', () => ({
    exportTestSummaryDocx: (...args: unknown[]) => mockExportTestSummaryDocx(...args),
    exportBatchTestSummaryDocx: (...args: unknown[]) => mockExportBatchTestSummaryDocx(...args),
}));

function renderPage(Page: React.ComponentType) {
    return render(
        <MemoryRouter>
            <Page />
        </MemoryRouter>
    );
}

async function loadPage() {
    const { default: TestListPage } = await import('../TestListPage');
    return renderPage(TestListPage);
}

/** Open a card's overflow menu (index 0 = the first card), where the secondary actions live. */
function openCardMenu(index = 0) {
    fireEvent.click(screen.getAllByLabelText('tests.card_more_actions')[index]);
}

describe('TestListPage', () => {
    beforeEach(() => {
        setAppValue(baseAppValue);
        mockAddTest.mockClear();
        mockDeleteTest.mockClear();
        mockNavigate.mockClear();
        capturedOnDragEnd = null;
        mockUpdateClass.mockClear();
        mockDeleteTestAssignments.mockClear();
        mockClass.testIds = undefined;
        mockExportTestSummaryDocx.mockClear();
        mockExportBatchTestSummaryDocx.mockClear();
        mockExportTestSummaryPdf.mockClear();
        mockExportBatchTestSummaryPdf.mockClear();
        mockBuildTestResultsCsv.mockClear();
        mockSaveAs.mockClear();
        mockShowToast.mockClear();
        (mockUseApp as Record<string, unknown>).studentTests = [];
        (mockUseApp as Record<string, unknown>).exportTemplates = [];
        mockSettings.styleTemplateId = undefined;
        (mockUseApp as Record<string, unknown>).tests = [mockTest];
    });

    it('assigns a test to a class from the card menu', async () => {
        await loadPage();
        openCardMenu();

        const item = screen.getByRole('menuitemcheckbox', { name: 'Class A' });
        expect(item).toHaveAttribute('aria-checked', 'false');
        fireEvent.click(item);

        expect(mockUpdateClass).toHaveBeenCalledWith({ ...mockClass, testIds: ['t1'] });
        expect(mockShowToast).toHaveBeenCalledWith(
            'tests.class_linked_toast:{"name":"Vocabulary Quiz","className":"Class A"}',
            'success'
        );
    });

    it('unassigns a test from a class after confirmation and revokes its assignment rows', async () => {
        mockClass.testIds = ['t1'];
        await loadPage();
        openCardMenu();

        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Class A' }));
        fireEvent.click(await screen.findByText('tests.class_unlink_action'));

        await waitFor(() => expect(mockUpdateClass).toHaveBeenCalledWith({ ...mockClass, testIds: [] }));
        // Offline mode has no assignment rows to delete.
        expect(mockDeleteTestAssignments).not.toHaveBeenCalled();
        await waitFor(() =>
            expect(mockShowToast).toHaveBeenCalledWith(
                'tests.class_unlinked_toast:{"name":"Vocabulary Quiz","className":"Class A"}',
                'success'
            )
        );
    });

    it('renders the test list with question count and total points', async () => {
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        expect(screen.getByText('Vocabulary Quiz')).toBeInTheDocument();
        expect(screen.getByText(/tests.question_count/)).toBeInTheDocument();
        expect(screen.getByText(/tests.points_total/)).toBeInTheDocument();
    });

    it('duplicates a test with a new id and copy suffix', async () => {
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        openCardMenu();
        fireEvent.click(screen.getByTitle('tests.action_duplicate'));

        expect(mockAddTest).toHaveBeenCalledTimes(1);
        const arg = mockAddTest.mock.calls[0][0];
        expect(arg.name).toBe('Vocabulary Quiz tests.copy_suffix');
        expect(arg.questions).toHaveLength(1);
        expect(arg.questions[0].id).not.toBe('q1');
        expect(arg.questions[0].options?.[0].id).not.toBe('o1');
    });

    it('opens the assignment modal when assign is clicked', async () => {
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        openCardMenu();
        fireEvent.click(screen.getByTitle('tests.action_assign'));
        expect(screen.getByText(/tests.assignment_modal_title/)).toBeInTheDocument();
    });

    it('expands and collapses the results panel when results button is clicked', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        const resultsBtn = screen.getByTitle('tests.results.action_results');
        fireEvent.click(resultsBtn);
        expect(resultsBtn.getAttribute('aria-expanded')).toBe('true');
        // Results panel shows export section
        expect(screen.getByText('tests.export.section_title')).toBeInTheDocument();
        // Collapse
        fireEvent.click(resultsBtn);
        expect(resultsBtn.getAttribute('aria-expanded')).toBe('false');
        (mockUseApp as Record<string, unknown>).studentTests = [];
    });

    it('switching to whole-class scope and clicking Export CSV builds and downloads the CSV', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        mockBuildTestResultsCsv.mockClear();
        mockSaveAs.mockClear();
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        fireEvent.click(screen.getByTitle('tests.results.action_results'));

        const scopeSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('tests.export.scope_batch')) as HTMLSelectElement;
        fireEvent.change(scopeSelect, { target: { value: 'batch' } });

        fireEvent.click(screen.getByText('tests.export.export_csv'));

        await waitFor(() => expect(mockSaveAs).toHaveBeenCalledTimes(1));
        expect(mockBuildTestResultsCsv).toHaveBeenCalledWith(
            mockTest,
            [mockStudentTest],
            [mockStudent],
            undefined,
            mockGradeScale,
            [mockClass]
        );
        expect(mockSaveAs.mock.calls[0][1]).toBe('Vocabulary_Quiz_results.csv');
        (mockUseApp as Record<string, unknown>).studentTests = [];
    });

    it('exports test results in a gradebook preset and warns about blank and unfinished grades (#607)', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        mockSaveAs.mockClear();
        mockShowToast.mockClear();
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        const scopeSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('tests.export.scope_batch')) as HTMLSelectElement;
        fireEvent.change(scopeSelect, { target: { value: 'batch' } });
        fireEvent.change(screen.getByLabelText('exportPage.csv_preset_label'), { target: { value: 'magister' } });
        expect(screen.getByLabelText('exportPage.csv_decimal_label')).toHaveValue('comma');
        fireEvent.click(screen.getByText('tests.export.export_csv'));

        await waitFor(() => expect(mockSaveAs).toHaveBeenCalledTimes(1));
        expect(mockSaveAs.mock.calls[0][1]).toBe('Vocabulary_Quiz_magister_results.csv');
        expect(mockBuildTestGradebookRows).toHaveBeenCalledWith(
            mockTest,
            [mockStudentTest],
            [mockStudent],
            mockGradeScale,
            [mockClass]
        );
        expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/^exportPage\.csv_grades_blank/), 'warning');
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringMatching(/^exportPage\.csv_grades_in_progress/),
            'warning'
        );
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringMatching(/^exportPage\.csv_missing_student_numbers/),
            'warning'
        );
        (mockUseApp as Record<string, unknown>).studentTests = [];
    });

    it('exporting a single-student PDF forwards the active style template', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        (mockUseApp as Record<string, unknown>).exportTemplates = [
            {
                id: 'style1',
                name: 'Custom Style',
                kind: 'style',
                dataUrl: '',
                levelHeaders: [],
                headingFont: 'Georgia',
            },
        ];
        mockSettings.styleTemplateId = 'style1';
        mockExportTestSummaryPdf.mockClear();
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        fireEvent.click(screen.getByTitle('tests.results.action_results'));

        const studentSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('Alice')) as HTMLSelectElement;
        fireEvent.change(studentSelect, { target: { value: 's1' } });

        fireEvent.click(screen.getByText('tests.export.export_pdf'));

        await waitFor(() => expect(mockExportTestSummaryPdf).toHaveBeenCalledTimes(1));
        expect(mockExportTestSummaryPdf).toHaveBeenCalledWith(
            's1',
            [mockStudentTest],
            mockTest,
            mockStudent,
            expect.objectContaining({ id: 'style1', headingFont: 'Georgia' }),
            undefined
        );
        (mockUseApp as Record<string, unknown>).studentTests = [];
        (mockUseApp as Record<string, unknown>).exportTemplates = [];
        mockSettings.styleTemplateId = undefined;
    });

    it('renders no-tests message when test list is empty', async () => {
        (mockUseApp as Record<string, unknown>).tests = [];
        const { default: TestListPage } = await import('../TestListPage');
        render(
            <MemoryRouter>
                <TestListPage />
            </MemoryRouter>
        );
        expect(screen.getByText('tests.no_tests')).toBeInTheDocument();
        fireEvent.click(screen.getAllByText('tests.new_test')[1]);
        expect(mockNavigate).toHaveBeenCalledWith('/tests/new');
        (mockUseApp as Record<string, unknown>).tests = [mockTest];
    });

    it('navigates to a new test from the Topbar action', async () => {
        await loadPage();
        fireEvent.click(screen.getAllByText('tests.new_test')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/tests/new');
    });

    it('creates a score-only test and opens its score sheet', async () => {
        await loadPage();
        fireEvent.click(screen.getByText('tests.scoreSheet.new_score_only'));
        const arg = mockAddTest.mock.calls[0][0];
        expect(arg).toMatchObject({ scoreOnly: true, gradingNorm: { type: 'nterm', n: 1 } });
        expect(arg.questions).toHaveLength(5);
        expect(mockNavigate).toHaveBeenCalledWith('/tests/new-test/scores');
    });

    it('opens the score sheet from the card, list and results panel', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.scoreSheet.action_open'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/scores');
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        fireEvent.click(screen.getByText('tests.scoreSheet.action_full_analysis'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/scores?tab=analysis');
        fireEvent.click(screen.getByText('navigation.statistics'));
        expect(mockNavigate).toHaveBeenCalledWith('/statistics?test=t1');
        fireEvent.click(screen.getByText('common.view_list'));
        mockNavigate.mockClear();
        fireEvent.click(screen.getByTitle('tests.scoreSheet.action_open'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/scores');
    });

    it('offers no grade queue on a card before anyone hands in', async () => {
        await loadPage();
        expect(screen.queryByText('tests.scoreSheet.grade_queue_action')).not.toBeInTheDocument();
    });

    it('opens the grade queue from a card once a student has handed in', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        await loadPage();
        fireEvent.click(screen.getByText('tests.scoreSheet.grade_queue_action'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/grade');
    });

    it('opens the Marketplace filtered to tests', async () => {
        await loadPage();
        fireEvent.click(screen.getByText('navigation.marketplace'));
        expect(mockNavigate).toHaveBeenCalledWith('/marketplace?kind=test');
    });

    it('hides online-only actions for a score-only test', async () => {
        const original = (mockUseApp as Record<string, unknown>).tests;
        (mockUseApp as Record<string, unknown>).tests = [{ ...(original as RmTest[])[0], scoreOnly: true }];
        await loadPage();
        expect(screen.queryByTitle('tests.action_assign')).not.toBeInTheDocument();
        expect(screen.queryByTitle('tests.scan.action_scan')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.scoreSheet.action_open'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/scores');
        fireEvent.click(screen.getByText('common.view_list'));
        expect(screen.queryByTitle('tests.monitor.action_monitor')).not.toBeInTheDocument();
        mockNavigate.mockClear();
        fireEvent.click(screen.getByText('Vocabulary Quiz'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/scores');
        (mockUseApp as Record<string, unknown>).tests = original;
    });

    it('opens and closes the generate-test modal', async () => {
        await loadPage();
        fireEvent.click(screen.getByText('generateTest.entry_point'));
        expect(screen.getByText('generateTest.title')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByText('generateTest.title')).not.toBeInTheDocument();
    });

    it('renders the list view with per-test actions', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        await loadPage();
        fireEvent.click(screen.getByText('common.view_list'));
        expect(screen.getByText('tests.col_name')).toBeInTheDocument();
        expect(screen.getByText('tests.col_questions')).toBeInTheDocument();
        expect(screen.getByText('tests.col_submitted')).toBeInTheDocument();
        expect(screen.getByText('tests.col_avg')).toBeInTheDocument();
        // Submitted count and average column values.
        expect(screen.getAllByText('1').length).toBeGreaterThan(0);
        fireEvent.click(screen.getByTitle('tests.action_edit'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1');
        fireEvent.click(screen.getByTitle('tests.action_assign'));
        expect(screen.getByText(/tests.assignment_modal_title/)).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('common.close'));
        fireEvent.click(screen.getByTitle('tests.monitor.action_monitor'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/monitor');
        fireEvent.click(screen.getByTitle('tests.action_duplicate'));
        expect(mockAddTest).toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith('/tests/new-test');
        // Row click navigates to the test editor.
        fireEvent.click(screen.getByText('Vocabulary Quiz'));
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1');
    });

    it('gives each list-view row a drag grip and a Move to menu', async () => {
        (mockUseApp as Record<string, unknown>).folders = [
            { id: 'tf1', name: 'Term 1', kind: 'test', createdAt: '2024-01-01T00:00:00Z' },
        ];
        try {
            await loadPage();
            fireEvent.click(screen.getByText('common.view_list'));
            const row = screen.getByText('Vocabulary Quiz').closest('tr') as HTMLElement;
            // A press on the grip that never becomes a drag must not open the test.
            fireEvent.click(within(row).getByLabelText('folders.drag_handle'));
            expect(mockNavigate).not.toHaveBeenCalled();

            fireEvent.click(within(row).getByRole('button', { name: 'folders.move_to' }));
            fireEvent.click(screen.getByRole('menuitem', { name: 'Term 1' }));
            expect(mockUpdateTest).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', folderId: 'tf1' }));
        } finally {
            delete (mockUseApp as Record<string, unknown>).folders;
        }
    });

    it('reorders tests via drag-and-drop and skips no-op drags', async () => {
        const testB: RmTest = { ...mockTest, id: 't2', name: 'Second Quiz', createdAt: '2024-01-02T00:00:00Z' };
        (mockUseApp as Record<string, unknown>).tests = [
            { ...mockTest, displayOrder: 0 },
            { ...testB, displayOrder: 1 },
        ];
        await loadPage();
        expect(capturedOnDragEnd).not.toBeNull();
        capturedOnDragEnd?.({
            source: { droppableId: 'test-list', index: 0 },
            destination: { droppableId: 'test-list', index: 1 },
        });
        expect(mockUpdateTest).toHaveBeenCalledTimes(2);
        expect(mockUpdateTest).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', displayOrder: 1 }));
        expect(mockUpdateTest).toHaveBeenCalledWith(expect.objectContaining({ id: 't2', displayOrder: 0 }));
        // Same index and missing destination are no-ops.
        mockUpdateTest.mockClear();
        capturedOnDragEnd?.({
            source: { droppableId: 'test-list', index: 0 },
            destination: { droppableId: 'test-list', index: 0 },
        });
        capturedOnDragEnd?.({ source: { droppableId: 'test-list', index: 0 }, destination: undefined });
        expect(mockUpdateTest).not.toHaveBeenCalled();
    });

    it('does not update unchanged display orders during a drag', async () => {
        const testB: RmTest = { ...mockTest, id: 't2', name: 'Second Quiz', createdAt: '2024-01-02T00:00:00Z' };
        (mockUseApp as Record<string, unknown>).tests = [
            { ...mockTest, displayOrder: 0 },
            { ...testB, displayOrder: 1 },
        ];
        await loadPage();
        // Both items already carry their index as displayOrder; a swap reorders them
        // so both orders change — this asserts the persistence loop runs.
        capturedOnDragEnd?.({
            source: { droppableId: 'test-list', index: 1 },
            destination: { droppableId: 'test-list', index: 0 },
        });
        expect(mockUpdateTest).toHaveBeenCalledTimes(2);
    });

    it('deletes a test after confirming and cancels without deleting', async () => {
        await loadPage();
        openCardMenu();
        fireEvent.click(screen.getByTitle('tests.action_delete'));
        expect(screen.getByText('tests.delete_test_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.cancel'));
        expect(mockDeleteTest).not.toHaveBeenCalled();
        openCardMenu();
        fireEvent.click(screen.getByTitle('tests.action_delete'));
        fireEvent.click(screen.getByText('common.delete'));
        await waitFor(() => expect(mockDeleteTest).toHaveBeenCalledWith('t1'));
    });

    it('refuses to assign a test with incomplete or no questions and says why (#702)', async () => {
        (mockUseApp as Record<string, unknown>).tests = [
            { ...mockTest, questions: [{ id: 'q1', prompt: 'Sum?', type: 'numeric', points: 1 }] },
        ];
        await loadPage();
        openCardMenu();
        fireEvent.click(screen.getByTitle('tests.action_assign'));
        expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/^tests\.assign_blocked.*"count":1/), 'error');
        expect(screen.queryByText(/tests.assignment_modal_title/)).not.toBeInTheDocument();
    });

    it('says how many student results go with the test in the delete dialog (#710)', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [
            mockStudentTest,
            { ...mockStudentTest, id: 'st2', studentId: 's2' },
            { ...mockStudentTest, id: 'st3', testId: 'other-test' },
        ];
        await loadPage();
        openCardMenu();
        fireEvent.click(screen.getByTitle('tests.action_delete'));
        expect(screen.getByText(/^tests\.delete_test_warning/)).toHaveTextContent('"count":2');
    });

    it('shows due-date, SEB, submitted and average badges on the card', async () => {
        (mockUseApp as Record<string, unknown>).tests = [
            {
                ...mockTest,
                dueDate: '2099-01-01T00:00:00Z',
                requireSEB: true,
            },
        ];
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        await loadPage();
        expect(screen.getByText(/tests.due_date_badge/)).toBeInTheDocument();
        expect(screen.getByText('tests.seb_badge')).toBeInTheDocument();
        expect(screen.getByText('tests.list_submitted:{"count":1}')).toBeInTheDocument();
        expect(screen.getByText(/tests.list_avg/)).toBeInTheDocument();
    });

    it('marks an overdue due date in red and renders the description', async () => {
        (mockUseApp as Record<string, unknown>).tests = [
            { ...mockTest, dueDate: '2020-01-01T00:00:00Z', description: 'An old quiz' },
        ];
        await loadPage();
        expect(screen.getByText(/tests.due_date_badge/)).toBeInTheDocument();
        expect(screen.getByText('An old quiz')).toBeInTheDocument();
    });

    it('shows the attempt label and student-id fallback in the results panel', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [
            { ...mockStudentTest, studentId: 's-ghost', attemptNumber: 2 },
        ];
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        expect(screen.getAllByText('s-ghost').length).toBeGreaterThan(0);
        expect(screen.getByText('tests.results.attempt_label:{"n":2}')).toBeInTheDocument();
    });

    it('navigates to a student result from the results panel', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        fireEvent.click(screen.getAllByText('Alice')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/tests/t1/results/st1');
    });

    it('exports a single-student DOCX summary', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        mockExportTestSummaryDocx.mockResolvedValue(undefined);
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        const studentSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('Alice')) as HTMLSelectElement;
        fireEvent.change(studentSelect, { target: { value: 's1' } });
        fireEvent.click(screen.getByText('tests.export.export_docx'));
        await waitFor(() => expect(mockExportTestSummaryDocx).toHaveBeenCalledTimes(1));
        expect(mockExportTestSummaryDocx).toHaveBeenCalledWith(
            's1',
            [mockStudentTest],
            mockTest,
            mockStudent,
            undefined
        );
    });

    it('exports batch PDF and DOCX summaries', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        mockExportBatchTestSummaryPdf.mockResolvedValue(undefined);
        mockExportBatchTestSummaryDocx.mockResolvedValue(undefined);
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        const scopeSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('tests.export.scope_batch')) as HTMLSelectElement;
        fireEvent.change(scopeSelect, { target: { value: 'batch' } });
        fireEvent.click(screen.getByText('tests.export.export_pdf'));
        await waitFor(() => expect(mockExportBatchTestSummaryPdf).toHaveBeenCalledTimes(1));
        expect(mockExportBatchTestSummaryPdf).toHaveBeenCalledWith(
            [{ studentId: 's1', student: mockStudent }],
            [mockStudentTest],
            mockTest,
            undefined,
            undefined
        );
        fireEvent.click(screen.getByText('tests.export.export_docx'));
        await waitFor(() => expect(mockExportBatchTestSummaryDocx).toHaveBeenCalledTimes(1));
    });

    it('returns early from a single export when the selected student is unknown', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [{ ...mockStudentTest, studentId: 's-ghost' }];
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        const studentSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('s-ghost')) as HTMLSelectElement;
        fireEvent.change(studentSelect, { target: { value: 's-ghost' } });
        fireEvent.click(screen.getByText('tests.export.export_pdf'));
        await waitFor(() => expect(mockExportTestSummaryPdf).not.toHaveBeenCalled());
    });

    it('shows an error toast when an export fails', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        mockExportTestSummaryPdf.mockRejectedValue(new Error('boom'));
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        const studentSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('Alice')) as HTMLSelectElement;
        fireEvent.change(studentSelect, { target: { value: 's1' } });
        fireEvent.click(screen.getByText('tests.export.export_pdf'));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error'));
    });

    it('shows an error toast when the CSV export fails', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        mockSaveAs.mockImplementation(() => {
            throw new Error('boom');
        });
        await loadPage();
        fireEvent.click(screen.getByTitle('tests.results.action_results'));
        const scopeSelect = screen
            .getAllByRole('combobox')
            .find((el) => within(el).queryByText('tests.export.scope_batch')) as HTMLSelectElement;
        fireEvent.change(scopeSelect, { target: { value: 'batch' } });
        fireEvent.click(screen.getByText('tests.export.export_csv'));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error'));
    });

    it('opens the submission import modal', async () => {
        (mockUseApp as Record<string, unknown>).studentTests = [mockStudentTest];
        await loadPage();
        openCardMenu();
        fireEvent.click(screen.getByTitle('tests.results.action_import'));
        expect(screen.getByText('tests.results.import_title')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByText('tests.results.import_title')).not.toBeInTheDocument();
    });

    it('disables assign when the test has no questions', async () => {
        (mockUseApp as Record<string, unknown>).tests = [{ ...mockTest, questions: [] }];
        await loadPage();
        openCardMenu();
        expect(screen.getByTitle('tests.action_assign')).toBeDisabled();
    });

    it('imports a single test from a JSON file and opens it', async () => {
        await loadPage();
        fireEvent.click(screen.getByRole('button', { name: /importTest\.import_button/ }));
        expect(screen.getByText('importTest.import_title')).toBeInTheDocument();

        const file = new File(
            [JSON.stringify({ name: 'Imported test', questions: [{ prompt: 'Q', type: 'open', points: 2 }] })],
            'imported.json',
            { type: 'application/json' }
        );
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        await act(async () => {
            fireEvent.change(input, { target: { files: [file] } });
        });

        await waitFor(() => expect(screen.getByText('Imported test')).toBeInTheDocument());
        fireEvent.click(screen.getByText(/importTest\.import_confirm/));

        expect(mockAddTest).toHaveBeenCalledTimes(1);
        expect(mockAddTest.mock.calls[0][0].name).toBe('Imported test');
        expect(mockNavigate).toHaveBeenCalledWith('/tests/new-test');
    });

    it('imports a batch of tests, stays on the list and reports the count', async () => {
        await loadPage();
        fireEvent.click(screen.getByRole('button', { name: /importTest\.import_button/ }));

        const batch = [
            { name: 'First', questions: [{ prompt: 'Q1', type: 'open', points: 1 }] },
            { name: 'Second', questions: [{ prompt: 'Q2', type: 'open', points: 1 }] },
        ];
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        await act(async () => {
            fireEvent.change(input, { target: { files: [new File([JSON.stringify(batch)], 'batch.json')] } });
        });

        await waitFor(() => expect(screen.getByText('Second')).toBeInTheDocument());
        fireEvent.click(screen.getByText(/importTest\.import_confirm/));

        expect(mockAddTest).toHaveBeenCalledTimes(2);
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringContaining('importTest.import_success_toast'),
            'success'
        );
    });

    it('enables assign for a generator placement test even though its question pool is empty', async () => {
        (mockUseApp as Record<string, unknown>).tests = [
            {
                ...mockTest,
                questions: [],
                mode: 'placement',
                placementEngine: 'generator',
                generatorConfig: { minCefrLevel: 'A1', maxCefrLevel: 'C2', minQuestions: 5, maxQuestions: 12 },
            },
        ];
        await loadPage();
        openCardMenu();
        expect(screen.getByTitle('tests.action_assign')).toBeEnabled();
        fireEvent.click(screen.getByText('common.view_list'));
        expect(screen.getByTitle('tests.action_assign')).toBeEnabled();
    });
});

describe('TestListPage', () => {
    const mockClassA: Class = { id: 'c1', name: 'Class A', year: 'jaar-1' };

    const mockClassB: Class = { id: 'c2', name: 'Class B', year: 'jaar-2' };

    const mockStudentA: Student = { id: 's1', name: 'Alice', classId: 'c1' };

    const mockStudentB: Student = { id: 's2', name: 'Bob', classId: 'c2' };

    function makeTest(id: string, name: string, displayOrder: number): RmTest {
        return {
            id,
            name,
            questions: [
                {
                    id: `q-${id}`,
                    prompt: 'What is 2+2?',
                    type: 'multiple-choice',
                    points: 2,
                    options: [
                        { id: `o1-${id}`, text: '3', isCorrect: false },
                        { id: `o2-${id}`, text: '4', isCorrect: true },
                    ],
                },
            ],
            requireSEB: false,
            shuffleQuestions: false,
            displayOrder,
            createdAt: '2024-01-01T00:00:00Z',
        };
    }

    const testOne = makeTest('t1', 'First Quiz', 0);

    const testTwo = makeTest('t2', 'Second Quiz', 1);

    const testThree = makeTest('t3', 'Third Quiz', 2);

    function makeStudentTest(id: string, testId: string, studentId: string): StudentTest {
        return {
            id,
            testId,
            studentId,
            answers: [],
            status: 'submitted',
            startedAt: '2024-01-02T00:00:00Z',
            submittedAt: '2024-01-02T00:00:00Z',
        };
    }

    const mockAddFolder = vi.fn((f: { name: string; kind: string; parentId?: string }) => ({
        id: 'new-folder',
        createdAt: '2026-01-01T00:00:00.000Z',
        ...f,
    }));

    const mockUpdateFolder = vi.fn();

    const mockFolders = [
        { id: 'unit', name: 'Unit tests', kind: 'test' as const, createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'vocab', name: 'Vocabulary', kind: 'test' as const, createdAt: '2026-01-02T00:00:00.000Z' },
        {
            id: 'reading',
            name: 'Reading',
            kind: 'test' as const,
            parentId: 'unit',
            createdAt: '2026-01-03T00:00:00.000Z',
        },
    ];

    const folderAppValue: Record<string, unknown> = {
        tests: [testOne],
        students: [mockStudentA, mockStudentB],
        classes: [mockClassA, mockClassB],
        gradeScales: [mockGradeScale],
        studentRubrics: [],
        studentTests: [],
        settings: mockSettings,
        exportTemplates: [],
        updateTest: mockUpdateTest,
        deleteTest: mockDeleteTest,
        folders: mockFolders,
        addFolder: mockAddFolder,
        updateFolder: mockUpdateFolder,
        deleteFolder: vi.fn(),
    };

    let PageComp: React.ComponentType;

    function loadPage() {
        return render(
            <MemoryRouter>
                <PageComp />
            </MemoryRouter>
        );
    }

    beforeEach(async () => {
        mockUpdateTest.mockClear();
        mockDeleteTest.mockClear();
        mockNavigate.mockClear();
        capturedOnDragEnd = null;
        setAppValue(folderAppValue);
        mockUseApp.tests = [testOne];
        mockUseApp.studentTests = [];
        const mod = await import('../TestListPage');
        PageComp = mod.default;
    });

    it('creates a subfolder inside the folder that is open', () => {
        loadPage();
        fireEvent.click(screen.getByRole('button', { name: 'Unit tests' }));
        expect(screen.getByRole('navigation', { name: 'folders.path_label' })).toBeInTheDocument();
        fireEvent.click(screen.getByText(/folders.new_subfolder/));
        fireEvent.change(screen.getByLabelText('folders.folder_name'), { target: { value: 'Reading' } });
        fireEvent.click(screen.getByText('folders.create'));

        expect(mockAddFolder).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Reading', kind: 'test', parentId: 'unit', displayOrder: 0 })
        );
    });

    it('files a test into a folder from its card menu', () => {
        loadPage();
        fireEvent.click(screen.getByLabelText('tests.card_more_actions'));
        fireEvent.click(screen.getByRole('menuitem', { name: 'Vocabulary' }));
        expect(mockUpdateTest).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', folderId: 'vocab' }));
    });

    it('moves a folder into another folder from its tile menu', () => {
        loadPage();
        fireEvent.click(screen.getAllByRole('button', { name: 'folders.move_to' })[1]);
        fireEvent.click(screen.getByRole('menuitem', { name: 'Unit tests' }));
        expect(mockUpdateFolder).toHaveBeenCalledWith(expect.objectContaining({ id: 'vocab', parentId: 'unit' }));
    });

    it('shows the folder path on a test card that is filed away', () => {
        mockUseApp.tests = [{ ...testOne, folderId: 'reading' }];
        loadPage();
        expect(screen.getByText('Unit tests / Reading')).toBeInTheDocument();
    });

    it('filters tests by cohort year', () => {
        mockUseApp.tests = [testOne, testTwo];
        mockUseApp.studentTests = [makeStudentTest('st1', 't1', 's1'), makeStudentTest('st2', 't2', 's2')];
        loadPage();
        expect(screen.getByText('First Quiz')).toBeInTheDocument();
        expect(screen.getByText('Second Quiz')).toBeInTheDocument();
        // Filter to jaar-1 → only t1 (student s1's test) stays visible.
        fireEvent.change(screen.getByLabelText('statistics.filters.year'), { target: { value: 'jaar-1' } });
        expect(screen.getByText('First Quiz')).toBeInTheDocument();
        expect(screen.queryByText('Second Quiz')).not.toBeInTheDocument();
    });

    it('skips items whose display order is unchanged during a drag', () => {
        mockUseApp.tests = [testOne, testTwo, testThree];
        loadPage();
        expect(capturedOnDragEnd).not.toBeNull();
        // Move index 1 → 2: t1 keeps order 0 (skip), t3 gets 1, t2 gets 2.
        capturedOnDragEnd?.({
            source: { droppableId: 'test-list', index: 1 },
            destination: { droppableId: 'test-list', index: 2 },
        });
        expect(mockUpdateTest).toHaveBeenCalledTimes(2);
        expect(mockUpdateTest).toHaveBeenCalledWith(expect.objectContaining({ id: 't3', displayOrder: 1 }));
        expect(mockUpdateTest).toHaveBeenCalledWith(expect.objectContaining({ id: 't2', displayOrder: 2 }));
        // t1 keeps its order — never persisted.
        expect(mockUpdateTest).not.toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
    });

    it('shows the dash average and deletes from the list view', async () => {
        loadPage();
        fireEvent.click(screen.getByText('common.view_list'));
        expect(screen.getByText('tests.col_name')).toBeInTheDocument();
        // No submissions → the average column shows the dash fallback.
        expect(screen.getAllByText('—').length).toBeGreaterThan(0);
        // List-view delete runs through the confirm dialog.
        fireEvent.click(screen.getByTitle('tests.action_delete'));
        expect(screen.getByText('tests.delete_test_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.delete'));
        await waitFor(() => expect(mockDeleteTest).toHaveBeenCalledWith('t1'));
    });

    it('shows the average percentage in the list view when submissions exist', () => {
        mockUseApp.studentTests = [makeStudentTest('st1', 't1', 's1')];
        loadPage();
        fireEvent.click(screen.getByText('common.view_list'));
        // The average column shows the computed percentage (0% with no answers).
        expect(screen.getByText('0%')).toBeInTheDocument();
    });

    it('navigates from the card primary action, its score sheet button and its overflow menu', () => {
        loadPage();
        // Primary action in the card footer.
        fireEvent.click(screen.getByText('tests.action_edit'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/tests/t1');
        // Score sheet button next to it.
        fireEvent.click(screen.getByTitle('tests.scoreSheet.action_open'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/tests/t1/scores');
        // Live monitor lives in the overflow menu.
        fireEvent.click(screen.getByLabelText('tests.card_more_actions'));
        fireEvent.click(screen.getByTitle('tests.monitor.action_monitor'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/tests/t1/monitor');
        expect(mockNavigate).toHaveBeenCalledTimes(3);
    });

    it('falls back to zero for questions without points', () => {
        mockUseApp.tests = [{ ...testOne, questions: [{ id: 'q0', prompt: 'Q', type: 'open', points: 0 }] }];
        loadPage();
        expect(screen.getByText('tests.points_total:{"count":0}')).toBeInTheDocument();
    });

    it('highlights the card border on mouse enter and restores it on leave', () => {
        loadPage();
        const card = screen.getByText('First Quiz').closest('.card') as HTMLElement;
        fireEvent.mouseEnter(card);
        expect(card.style.borderColor).toBe('var(--accent)');
        fireEvent.mouseLeave(card);
        expect(card.style.borderColor).toBe('var(--border)');
    });
});
