import React from 'react';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type StudentTest, type TestSection } from '../../types';
import type { AppSettings, GradeScale, Test as RmTest, QuestionBankItem, TestQuestion } from '../../types';
import { questionTypeLabelKey } from '../../utils/questionTypeKey';
import { RemountOnParam } from '../../components/ui/RemountOnParam';
import { builderDraftKey } from '../../utils/testBuilderDraft';
import { loadBuilderDraft } from '../../store/storage';

function renderBuilder(TestBuilderPage: React.ComponentType, route = '/tests/new') {
    const router = createMemoryRouter(
        [
            { path: '/tests/new', element: <TestBuilderPage /> },
            { path: '/tests/:id', element: <TestBuilderPage /> },
            { path: '/tests', element: <div data-testid="tests-list" /> },
        ],
        { initialEntries: [route] }
    );
    return { router, ...render(<RouterProvider router={router} />) };
}

/** Adding a question opens the #1210 type picker first; choose the type for the new question. */
function pickNewQuestionType(type: TestQuestion['type'] = 'multiple-choice') {
    // The card names itself from the type label, so the quiz can be asked the way a user asks it.
    fireEvent.click(screen.getByRole('button', { name: questionTypeLabelKey(type) }));
}

// Mirrors the App.tsx wiring, which remounts the builder whenever the :id changes (#612).
function renderKeyedBuilder(TestBuilderPage: React.ComponentType, route: string) {
    const element = (
        <RemountOnParam param="id">
            <TestBuilderPage />
        </RemountOnParam>
    );
    const router = createMemoryRouter(
        [
            { path: '/tests/new', element },
            { path: '/tests/:id', element },
            { path: '/tests', element: <div data-testid="tests-list" /> },
        ],
        { initialEntries: [route] }
    );
    return { router, ...render(<RouterProvider router={router} />) };
}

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

const mockExistingTest: RmTest = {
    id: 't1',
    name: 'Existing Test',
    description: 'desc',
    questions: [],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-01T00:00:00Z',
};

const mockAddTest = vi.fn((t: Omit<RmTest, 'id' | 'createdAt' | 'updatedAt'>) => ({
    ...t,
    id: 'new-test',
    createdAt: '2024-01-02T00:00:00Z',
}));
const mockUpdateTest = vi.fn();
const mockDeleteTest = vi.fn();
const mockShowToast = vi.fn();
const noop = vi.fn();

let mockTests: RmTest[] = [];
let mockQuestionBank: QuestionBankItem[] = [];

const mockUseApp = {
    get tests() {
        return mockTests;
    },
    students: [],
    classes: [],
    gradeScales: [mockGradeScale],
    studentRubrics: [],
    settings: mockSettings,
    addTest: mockAddTest,
    updateTest: mockUpdateTest,
    deleteTest: mockDeleteTest,
    updateSettings: noop,
    get questionBank() {
        return mockQuestionBank;
    },
    addSectionBankItem: noop,
};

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

// ---- Hoisted mocks ----
const mockLangState = vi.hoisted(() => ({ value: 'en' }));

const joyrideState = vi.hoisted(() => ({ onEvent: null as null | ((d: { status: string }) => void) }));

vi.mock('../../components/Tests/TestA4Preview', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            default: ({ test }: { test: RmTest }) => (
                <div data-testid="a4-printHeader" dangerouslySetInnerHTML={{ __html: test.printHeader ?? '' }} />
            ),
        }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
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
        () => ({
            useRoster: () => mockUseApp2,
            useStudents: () => mockUseApp2,
            useClasses: () => mockUseApp2,
            useGrading: () => mockUseApp2,
            useAuthoring: () => mockUseApp2,
            useAssessment: () => mockUseApp2,
            useEssays: () => mockUseApp2,
            useFlashcards: () => mockUseApp2,
            useSettings: () => mockUseApp2,
            usePlatform: () => mockUseApp2,
        })
    )
);

// The page reads its data through the selector store; serve it from the same mocked domain values.
vi.mock('../../context/useStore', async () => {
    const app = await import('../../context/AppContext');
    const state = () => ({
        ...app.useRoster(),
        ...app.useAuthoring(),
        ...app.useAssessment(),
        ...app.useFlashcards(),
        ...app.useSettings(),
    });
    return {
        useStoreSelector: <T,>(selector: (s: never) => T) => selector(state() as never),
        useStoreActions: () => state(),
    };
});

vi.mock('react-i18next', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({
                t: (key: string, params?: Record<string, unknown>) => {
                    if (params) return `${key}:${JSON.stringify(params)}`;
                    return key;
                },
                i18n: { language: 'en', changeLanguage: vi.fn() },
            }),
        }),
        () => ({
            useTranslation: () => ({
                t: (key: string, params?: Record<string, unknown>) => {
                    if (params) return `${key}:${JSON.stringify(params)}`;
                    return key;
                },
                i18n: {
                    get language() {
                        return mockLangState.value;
                    },
                    changeLanguage: vi.fn(),
                },
            }),
        })
    )
);

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: mockShowToast }) }));

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: false, status: 'idle', lastSyncAt: null, userId: null, currentUser: null }),
}));

vi.mock('../../services/database', () => ({
    loadSupabaseConfig: vi.fn(() => null),
}));

vi.mock('../../components/Standards/StandardsPickerModal', () => ({
    default: () => null,
}));

vi.mock('../../components/CEFR/CefrPickerModal', () => ({
    default: () => null,
}));

// Replace TipTap-heavy editor with a plain textarea (same pattern as StudentEssayPage.test.tsx)
vi.mock('../../components/Editor/EssayEditor', () => ({
    default: ({
        content,
        onChange,
        placeholder,
    }: {
        content: string;
        onChange: (html: string) => void;
        placeholder?: string;
    }) => (
        <textarea
            aria-label={placeholder || 'tests.question_prompt_label'}
            placeholder={placeholder}
            value={content}
            onChange={(e) => onChange(e.target.value)}
        />
    ),
}));

vi.mock('react-joyride', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => {
            const STATUS = { FINISHED: 'finished', SKIPPED: 'skipped', RUNNING: 'running' };
            return {
                STATUS,
                Joyride: ({ onEvent }: { onEvent: (d: { status: string }) => void }) => {
                    joyrideState.onEvent = onEvent;
                    return React.createElement('div', { 'data-testid': 'joyride-mock' });
                },
            };
        }
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

const mockBankItem: QuestionBankItem = {
    id: 'bank-1',
    kind: 'question',
    cefrLevel: 'B1',
    question: {
        id: 'q-bank-1',
        prompt: 'Bank question prompt',
        type: 'multiple-choice',
        points: 5,
        options: [
            { id: 'opt-a', text: 'A', isCorrect: false },
            { id: 'opt-b', text: 'B', isCorrect: true },
        ],
    },
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
};

function closeSettings() {
    fireEvent.click(screen.getByText('tests.settings_done'));
}

/**
 * The test settings are a tabbed drawer now: open the tab that holds the field before touching it.
 */
function openSettings(tab: 'basics' | 'delivery' | 'scoring' | 'placement' | 'print' = 'basics') {
    fireEvent.click(screen.getByTestId(`settings-tile-${tab}`));
}

describe('TestBuilderPage', () => {
    beforeEach(() => {
        mockTests = [];
        mockQuestionBank = [];
        mockAddTest.mockClear();
        mockUpdateTest.mockClear();
        mockShowToast.mockClear();
    });

    it('configures a generator-engine placement test: range, question counts, skills, and starter item', async () => {
        mockQuestionBank = [mockBankItem];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage);

        fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Generator Test' } });
        openSettings('basics');
        fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
        openSettings('placement');
        fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
        closeSettings();

        fireEvent.change(screen.getByLabelText('tests.generator_min_level_label'), { target: { value: 'B1' } });
        fireEvent.change(screen.getByLabelText('tests.generator_max_level_label'), { target: { value: 'C1' } });

        // Raising min above the current max should pull max up with it.
        fireEvent.change(screen.getByLabelText('tests.generator_min_questions_label'), { target: { value: '15' } });
        expect(screen.getByLabelText('tests.generator_max_questions_label')).toHaveValue(15);

        fireEvent.change(screen.getByLabelText('tests.generator_max_questions_label'), { target: { value: '20' } });
        expect(screen.getByLabelText('tests.generator_max_questions_label')).toHaveValue(20);

        const skillCheckboxes = screen
            .getAllByRole('checkbox')
            .filter((el) => el.closest('.form-group')?.textContent?.includes('tests.generator_skills_label'));
        expect(skillCheckboxes.length).toBeGreaterThan(0);
        fireEvent.click(skillCheckboxes[0]);
        fireEvent.click(skillCheckboxes[0]);

        expect(screen.getByText('tests.generator_starter_item_none')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /tests.generator_pick_starter_button/ }));
        fireEvent.click(screen.getByText('Bank question prompt'));

        expect(screen.getByText('Bank question prompt')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'common.clear' }));
        expect(screen.getByText('tests.generator_starter_item_none')).toBeInTheDocument();

        fireEvent.click(screen.getByText('common.save'));

        expect(mockAddTest).toHaveBeenCalledTimes(1);
        const payload = mockAddTest.mock.calls[0][0];
        expect(payload.placementEngine).toBe('generator');
        expect(payload.generatorConfig).toMatchObject({
            minCefrLevel: 'B1',
            maxCefrLevel: 'C1',
            minQuestions: 15,
            maxQuestions: 20,
        });
    });

    it('creates a new test, adds a multiple-choice question, marks an option correct, and saves', async () => {
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage);

        fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'My New Test' } });

        fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
        pickNewQuestionType();

        const promptInputs = screen.getAllByLabelText('tests.question_prompt_label');
        fireEvent.change(promptInputs[0], { target: { value: 'What is the capital of France?' } });

        const correctButtons = screen.getAllByLabelText(/tests.mark_correct_option/);
        expect(correctButtons.length).toBeGreaterThanOrEqual(2);
        fireEvent.click(correctButtons[1]);

        fireEvent.click(screen.getByText('common.save'));

        expect(mockAddTest).toHaveBeenCalledTimes(1);
        const payload = mockAddTest.mock.calls[0][0];
        expect(payload.name).toBe('My New Test');
        expect(payload.questions).toHaveLength(1);
        expect(payload.questions[0].prompt).toBe('What is the capital of France?');
        expect(payload.questions[0].options?.[1].isCorrect).toBe(true);
        expect(payload.questions[0].options?.[0].isCorrect).toBe(false);
    });

    it('saves the grading norm chosen in the builder', async () => {
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage);
        fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Normed' } });
        expect(screen.queryByLabelText('tests.norm.scale_label')).not.toBeInTheDocument();
        openSettings('scoring');
        fireEvent.change(document.getElementById('builder-norm-type')!, { target: { value: 'nterm' } });
        fireEvent.change(screen.getByLabelText('tests.norm.n_label'), { target: { value: '1.3' } });
        fireEvent.change(screen.getByLabelText('tests.norm.decimals_label'), { target: { value: '2' } });
        fireEvent.click(screen.getByText('common.save'));
        expect(mockAddTest.mock.calls[0][0]).toMatchObject({
            gradingNorm: { type: 'nterm', n: 1.3 },
            gradeDecimals: 2,
        });
    });

    it('does not show the unsaved-changes prompt after saving a new test (redirect)', async () => {
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        const { router } = renderBuilder(TestBuilderPage);

        fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Draft' } });
        fireEvent.click(screen.getByText('common.save'));

        expect(mockAddTest).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(router.state.location.pathname).not.toBe('/tests/new'));
        expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument();
    });

    it('shows a validation error when saving without a name', async () => {
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage);

        fireEvent.click(screen.getByText('common.save'));

        expect(mockAddTest).not.toHaveBeenCalled();
        expect(screen.getByText('tests.name_required')).toBeInTheDocument();
    });

    it('loads an existing test and saves via updateTest', async () => {
        mockTests = [mockExistingTest];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage, '/tests/t1');

        expect(screen.getByDisplayValue('Existing Test')).toBeInTheDocument();

        fireEvent.click(screen.getByText('common.save'));

        expect(mockUpdateTest).toHaveBeenCalledTimes(1);
        const payload = mockUpdateTest.mock.calls[0][0];
        expect(payload.id).toBe('t1');
        expect(payload.name).toBe('Existing Test');
    });

    it('saves with Ctrl+S and Cmd+S from anywhere in the builder', async () => {
        mockTests = [mockExistingTest];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage, '/tests/t1');

        fireEvent.keyDown(screen.getByDisplayValue('Existing Test'), { key: 's', ctrlKey: true });
        expect(mockUpdateTest).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(window, { key: 'S', metaKey: true });
        expect(mockUpdateTest).toHaveBeenCalledTimes(2);
        fireEvent.keyDown(window, { key: 's' });
        expect(mockUpdateTest).toHaveBeenCalledTimes(2);
    });

    it('duplicates a question in place and restores a removed one with Undo', async () => {
        const questions: RmTest['questions'] = [
            { id: 'qa', prompt: 'First', type: 'short-answer', points: 1, expectedAnswers: ['a'] },
            { id: 'qb', prompt: 'Second', type: 'short-answer', points: 2, expectedAnswers: ['b'] },
        ];
        mockTests = [{ ...mockExistingTest, questions }];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage, '/tests/t1');

        fireEvent.click(screen.getByRole('button', { name: 'tests.duplicate_question' }));
        fireEvent.click(screen.getByText('common.save'));
        const saved = mockUpdateTest.mock.calls.at(-1)![0].questions as RmTest['questions'];
        expect(saved.map((q) => q.points)).toEqual([1, 1, 2]);
        expect(saved[1].id).not.toBe('qa');
        expect(saved[1].expectedAnswers).toEqual(['a']);

        mockShowToast.mockClear();
        // Duplicating opens the copy in the pane, so the remove button is the copy's.
        fireEvent.click(screen.getByRole('button', { name: 'tests.remove_question' }));
        const [message, , options] = mockShowToast.mock.calls.at(-1)!;
        expect(message).toBe('tests.question_removed:{"number":2}');
        fireEvent.click(screen.getByText('common.save'));
        expect(mockUpdateTest.mock.calls.at(-1)![0].questions).toHaveLength(2);

        act(() => options.action.onClick());
        fireEvent.click(screen.getByText('common.save'));
        expect((mockUpdateTest.mock.calls.at(-1)![0].questions as RmTest['questions']).map((q) => q.id).at(-1)).toBe(
            'qb'
        );
    });

    it('numbers issues the way the cards are shown when sections reorder questions', async () => {
        const questions: RmTest['questions'] = [
            { id: 'qs', prompt: '', type: 'short-answer', points: 1, sectionId: 's1' },
            { id: 'qu', prompt: 'Loose', type: 'short-answer', points: 1, expectedAnswers: ['a'] },
        ];
        mockTests = [{ ...mockExistingTest, questions, sections: [{ id: 's1', title: 'Part A' }] }];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage, '/tests/t1');

        fireEvent.click(screen.getByTestId('checks_open'));
        fireEvent.click(screen.getByRole('button', { name: 'tests.issue_question:{"number":2}' }));
        // A jump lands on the question's heading, so the move is announced rather than silent.
        expect(document.activeElement?.id).toBe('question-heading-qs');
        expect(document.activeElement).toHaveTextContent('tests.question_number:{"number":2}');
    });

    it('collapses all questions and jumps to an incomplete one from the issue list', async () => {
        const questions: RmTest['questions'] = [
            { id: 'qa', prompt: 'First', type: 'short-answer', points: 1, expectedAnswers: ['a'] },
            { id: 'qb', prompt: '', type: 'short-answer', points: 1 },
        ];
        mockTests = [{ ...mockExistingTest, questions }];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage, '/tests/t1');

        // One editor at a time: the pane shows the first question.
        expect(screen.getAllByLabelText('tests.question_type_label')).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: 'tests.collapse_all_questions' }));
        expect(screen.queryAllByLabelText('tests.question_type_label')).toHaveLength(0);

        fireEvent.click(screen.getByTestId('checks_open'));
        fireEvent.click(screen.getByRole('button', { name: 'tests.issue_question:{"number":2}' }));
        expect(screen.getAllByLabelText('tests.question_type_label')).toHaveLength(1);
        expect(document.activeElement?.id).toBe('question-heading-qb');
        expect(screen.getByText('tests.question_incomplete')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'tests.collapse_all_questions' }));
        expect(screen.getByRole('button', { name: 'tests.expand_all_questions' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'tests.expand_all_questions' }));
        expect(screen.getAllByLabelText('tests.question_type_label')).toHaveLength(1);
    });

    it('reloads the form when navigating between tests and to /tests/new (#612)', async () => {
        const other: RmTest = { ...mockExistingTest, id: 't2', name: 'Other Test', description: 'other' };
        mockTests = [mockExistingTest, other];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        const { router } = renderKeyedBuilder(TestBuilderPage, '/tests/t1');
        expect(screen.getByLabelText('tests.name_label')).toHaveValue('Existing Test');

        await act(() => router.navigate('/tests/t2'));
        expect(screen.getByLabelText('tests.name_label')).toHaveValue('Other Test');
        fireEvent.click(screen.getByText('common.save'));
        expect(mockUpdateTest).toHaveBeenLastCalledWith(expect.objectContaining({ id: 't2', name: 'Other Test' }));

        await act(() => router.navigate('/tests/new'));
        expect(screen.getByLabelText('tests.name_label')).toHaveValue('');
    });

    it('toggles the A4 preview pane and saves its header text with the test', async () => {
        mockTests = [{ ...mockExistingTest, printHeader: '<p>Springfield</p>' }];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        renderBuilder(TestBuilderPage, '/tests/t1');

        expect(screen.queryByTestId('a4-pane')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /tests.a4_preview_toggle/ }));
        expect(screen.getByTestId('a4-pane')).toBeInTheDocument();
        expect(screen.getByTestId('a4-printHeader')).toHaveTextContent('Springfield');

        fireEvent.click(screen.getByText('common.save'));
        expect(mockUpdateTest.mock.calls.at(-1)![0].printHeader).toBe('<p>Springfield</p>');
    });

    it('saves a new test from the checks screen and lands on the Tests list', async () => {
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        const { router } = renderBuilder(TestBuilderPage);
        fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Assignable' } });
        fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
        pickNewQuestionType();

        fireEvent.click(screen.getByTestId('checks_open'));
        fireEvent.click(screen.getByTestId('checks-assign'));

        expect(mockAddTest).toHaveBeenCalledTimes(1);
        // handleSave creates the test, then hands over to the list where assigning happens.
        await waitFor(() => expect(screen.getByTestId('tests-list')).toBeInTheDocument());
        expect(router.state.location.pathname).toBe('/tests');
    });

    it('saves an existing test from the checks screen and lands on the Tests list', async () => {
        mockTests = [
            {
                ...mockExistingTest,
                questions: [{ id: 'q1', prompt: '', type: 'short-answer', points: 1 }],
            },
        ];
        const { default: TestBuilderPage } = await import('../TestBuilderPage');
        const { router } = renderBuilder(TestBuilderPage, '/tests/t1');

        fireEvent.click(screen.getByTestId('checks_open'));
        expect(screen.getByTestId('checks-row-q1')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('checks-assign'));

        expect(mockUpdateTest).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
        await waitFor(() => expect(screen.getByTestId('tests-list')).toBeInTheDocument());
        expect(router.state.location.pathname).toBe('/tests');
    });
});

const mockAddSectionBankItem = vi.fn();

let mockStudentTests: StudentTest[] = [];

const mockUseApp2 = {
    get tests() {
        return mockTests;
    },
    get studentTests() {
        return mockStudentTests;
    },
    students: [],
    classes: [],
    gradeScales: [mockGradeScale],
    studentRubrics: [],
    settings: mockSettings,
    addTest: mockAddTest,
    updateTest: mockUpdateTest,
    deleteTest: vi.fn(),
    updateSettings: noop,
    get questionBank() {
        return mockQuestionBank;
    },
    addSectionBankItem: mockAddSectionBankItem,
};

let TestBuilderPageComp: React.ComponentType;

function renderBuilder2(route = '/tests/new', state?: Record<string, unknown>) {
    const initialEntries = state ? [{ pathname: route, state }] : [route];
    const router = createMemoryRouter(
        [
            { path: '/tests/new', element: <TestBuilderPageComp /> },
            { path: '/tests/:id', element: <TestBuilderPageComp /> },
            { path: '/tests', element: <div /> },
            { path: '*', element: <div /> },
        ],
        { initialEntries }
    );
    return { router, ...render(<RouterProvider router={router} />) };
}

const sectionItem: QuestionBankItem = {
    id: 'bank-section',
    kind: 'section',
    cefrLevel: 'B1',
    section: {
        title: 'Bank Passage',
        content: '<p>Passage</p>',
        questions: [
            {
                id: 'qs1',
                prompt: 'Section question',
                type: 'multiple-choice',
                points: 1,
                options: [
                    { id: 'o1', text: 'A', isCorrect: true },
                    { id: 'o2', text: 'B', isCorrect: false },
                ],
            },
        ],
    },
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
};

const questionItem: QuestionBankItem = {
    id: 'bank-question',
    kind: 'question',
    cefrLevel: 'A1',
    // invalid skill probes the bank filter fallback; CefrSkill is a closed union
    cefrSkill: 'reading_production' as QuestionBankItem['cefrSkill'],
    question: {
        id: 'q-bank-1',
        prompt: 'Bank question prompt',
        type: 'multiple-choice',
        points: 5,
        options: [
            { id: 'opt-a', text: 'A', isCorrect: false },
            { id: 'opt-b', text: 'B', isCorrect: true },
        ],
    },
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
};

const nonAutoItem: QuestionBankItem = {
    id: 'bank-open',
    kind: 'question',
    cefrLevel: 'C2',
    question: {
        id: 'q-bank-open',
        prompt: 'Open question',
        type: 'open',
        points: 3,
    },
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
};

const s1: TestSection = { id: 's1', title: 'Reading' };

const s2: TestSection = { id: 's2', title: 'Listening' };

const q1: TestQuestion = {
    id: 'qq1',
    prompt: 'Question one',
    type: 'multiple-choice',
    points: 2,
    options: [
        { id: 'a', text: 'A', isCorrect: true },
        { id: 'b', text: 'B', isCorrect: false },
    ],
};

const q2: TestQuestion = {
    id: 'qq2',
    prompt: 'Question two',
    type: 'multiple-choice',
    points: 3,
    options: [
        { id: 'c', text: 'C', isCorrect: true },
        { id: 'd', text: 'D', isCorrect: false },
    ],
};

describe('TestBuilderPage, more cases', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    describe('TestBuilderPage', () => {
        beforeEach(async () => {
            localStorage.clear();
            mockTests = [];
            mockQuestionBank = [];
            mockStudentTests = [];
            mockAddTest.mockClear();
            mockUpdateTest.mockClear();
            mockShowToast.mockClear();
            mockAddSectionBankItem.mockClear();
            joyrideState.onEvent = null;
            mockLangState.value = 'en';
            const mod = await import('../TestBuilderPage');
            TestBuilderPageComp = mod.default;
        });

        it('shows the not-found state for an unknown test id', () => {
            renderBuilder2('/tests/missing');
            expect(screen.getByText('tests.not_found')).toBeInTheDocument();
            fireEvent.click(screen.getByText('tests.back_to_list'));
        });

        it('expands generated passages and toasts generator shortfalls', () => {
            renderBuilder2('/tests/new', {
                generated: {
                    name: 'Generated',
                    sections: [{ id: 'gs1', title: 'Gen Section', content: '<p>Body</p>' }],
                    questions: [q1],
                },
                generatedShortfalls: ['Missing A2 items', 'Missing B1 items'],
            });
            expect(mockShowToast).toHaveBeenCalledWith('Missing A2 items Missing B1 items', 'info');
            // The generated section opens from the switcher, and its passage is the first thing it shows.
            fireEvent.click(screen.getByTestId('switcher-section-gs1'));
            expect(screen.getByLabelText('tests.section_passage_placeholder')).toBeInTheDocument();
        });

        it('renders generator pool warnings from mixed bank items', () => {
            mockQuestionBank = [sectionItem, questionItem, nonAutoItem];
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            // A1 has 1 autoscore (questionItem), B1 has 1 (sectionItem counts its section question),
            // C2 has 0 (non-auto open question) — all below MIN_QUESTIONS_PER_LEVEL (3).
            expect(screen.getAllByText(/tests.generator_pool_warning/).length).toBeGreaterThan(0);
        });

        it('labels a section-kind starter item with its title', () => {
            mockQuestionBank = [sectionItem];
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            fireEvent.click(screen.getByRole('button', { name: /tests.generator_pick_starter_button/ }));
            fireEvent.click(screen.getByText('questionBank.section_bundle_title:{"title":"Bank Passage"}'));
            // The modal closes and the starter label resolves to the section title.
            expect(screen.getByText('Bank Passage')).toBeInTheDocument();
            expect(screen.queryByText('questionBank.insert_title')).not.toBeInTheDocument();
        });

        it('manages sections: add, rename, collapse, remove with routing cleanup', () => {
            const routingTest: RmTest = {
                id: 't1',
                name: 'Existing',
                questions: [
                    { ...q1, sectionId: 's1' },
                    { ...q1, id: 'q2', prompt: 'Question two', sectionId: 's2' },
                ],
                sections: [{ ...s1, routing: { thresholdPct: 60, passSectionId: 's2', failSectionId: 's2' } }, s2],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2024-01-01T00:00:00Z',
            };
            mockTests = [routingTest];
            renderBuilder2('/tests/t1');

            // add a section via the input + Enter
            fireEvent.change(screen.getByPlaceholderText('tests.new_section_placeholder'), {
                target: { value: 'New Section' },
            });
            fireEvent.keyDown(screen.getByPlaceholderText('tests.new_section_placeholder'), { key: 'Enter' });
            expect(screen.getAllByLabelText('tests.section_name_label').length).toBe(3);

            // rename the first section
            fireEvent.change(screen.getAllByLabelText('tests.section_name_label')[0], {
                target: { value: 'Renamed Reading' },
            });
            expect(screen.getAllByDisplayValue('Renamed Reading').length).toBeGreaterThan(0);

            // collapse/expand the section header in the questions panel
            fireEvent.click(screen.getAllByText('Renamed Reading')[0]);
            fireEvent.click(screen.getAllByText('Renamed Reading')[0]);

            // remove the routing-referenced section (s2): the remaining section's routing is cleaned
            const removeButtons = screen.getAllByLabelText('tests.remove_section');
            fireEvent.click(removeButtons[1]);
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            const remaining = payload.sections.find((s: TestSection) => s.id === 's1');
            expect(remaining.routing.passSectionId).toBe('');
            expect(remaining.routing.failSectionId).toBe('');
            // the question that lived in the removed section s2 is detached
            expect(payload.questions.find((q: TestQuestion) => q.id === 'q2').sectionId).toBeUndefined();
            expect(payload.questions.find((q: TestQuestion) => q.id === 'qq1').sectionId).toBe('s1');
        });

        it('toggles section routing, edits thresholds, and saves sanitized values', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Routing',
                    questions: [],
                    sections: [s1, s2],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });

            // enable routing on the first section
            fireEvent.click(screen.getAllByText('tests.section_routing_toggle')[0]);
            // set an out-of-range threshold, then a NaN one
            fireEvent.change(screen.getByLabelText(/tests.section_routing_threshold_label/), {
                target: { value: '150' },
            });
            fireEvent.change(screen.getByLabelText(/tests.section_routing_threshold_label/), {
                target: { value: 'abc' },
            });
            // change pass/fail targets to the empty option
            fireEvent.change(screen.getByLabelText(/tests.section_routing_pass_label/), { target: { value: '' } });
            fireEvent.change(screen.getByLabelText(/tests.section_routing_fail_label/), { target: { value: '' } });
            // disable routing again
            fireEvent.click(screen.getAllByText('tests.section_routing_toggle')[0]);

            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            expect(payload.sections[0].routing).toBeUndefined();
        });

        it('shows staircase pool warnings for untagged or thin sections', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Staircase',
                    questions: [{ ...q1, sectionId: 's1' }],
                    sections: [s1, s2],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'staircase' } });
            closeSettings();
            expect(screen.getAllByText('tests.section_level_pool_untagged').length).toBeGreaterThan(0);
            // tag the first section
            const selects = screen.getAllByRole('combobox');
            const cefrSelect = selects.find((s) => s.id.startsWith('section-cefr-')) as HTMLSelectElement;
            fireEvent.change(cefrSelect, { target: { value: 'A1' } });
            expect(screen.getByText(/tests.section_level_pool_count/)).toBeInTheDocument();
        });

        it('saves practice-mode extras and invalid durations', () => {
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'practice' } });
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Practice Test' } });
            fireEvent.change(screen.getByLabelText('tests.content_area_label'), { target: { value: 'reading' } });
            openSettings('delivery');
            fireEvent.click(screen.getByText('tests.allow_multiple_attempts_label'));
            fireEvent.click(screen.getByText('tests.shuffle_questions_label'));
            fireEvent.click(screen.getByText('tests.require_seb_label'));
            fireEvent.change(screen.getByLabelText('tests.duration_label'), { target: { value: 'not-a-number' } });
            openSettings('scoring');
            fireEvent.change(screen.getByLabelText('tests.grade_scale_label'), { target: { value: '' } });
            openSettings('delivery');
            fireEvent.change(screen.getByLabelText('tests.due_date_label'), { target: { value: '2025-01-15T10:00' } });
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('cefr.target_level_label'), { target: { value: 'B2' } });
            fireEvent.change(screen.getByLabelText('cefr.skill_label'), { target: { value: 'writing' } });
            fireEvent.change(screen.getByLabelText(/tests.description_label/), { target: { value: 'A description' } });

            fireEvent.click(screen.getByText('common.save'));
            const payload = mockAddTest.mock.calls[0][0];
            expect(payload.mode).toBe('practice');
            expect(payload.contentArea).toBe('reading');
            expect(payload.allowMultipleAttempts).toBe(true);
            expect(payload.shuffleQuestions).toBe(true);
            expect(payload.requireSEB).toBe(true);
            expect(payload.durationMinutes).toBeUndefined();
            expect(payload.gradeScaleId).toBeUndefined();
            // The page converts the local datetime input to ISO; mirror that conversion so the
            // assertion holds in every timezone (CI runs UTC, dev machines do not).
            expect(payload.dueDate).toBe(new Date('2025-01-15T10:00').toISOString());
            expect(payload.cefrTargetLevel).toBe('B2');
            expect(payload.cefrSkill).toBe('writing');
            expect(payload.description).toBe('A description');
            expect(payload.placementEngine).toBeUndefined();
        });

        it('clears the name error on typing and saves a valid duration', () => {
            renderBuilder2();
            fireEvent.click(screen.getByText('common.save'));
            expect(screen.getByText('tests.name_required')).toBeInTheDocument();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Named' } });
            expect(screen.queryByText('tests.name_required')).not.toBeInTheDocument();
            openSettings('delivery');
            fireEvent.change(screen.getByLabelText('tests.duration_label'), { target: { value: '45' } });
            fireEvent.click(screen.getByText('common.save'));
            expect(mockAddTest.mock.calls[0][0].durationMinutes).toBe(45);
        });

        it('runs the tour and closes via back button', () => {
            renderBuilder2();
            fireEvent.click(screen.getByText('tutorial.tb_tour_button'));
            joyrideState.onEvent!({ status: 'finished' });
            joyrideState.onEvent!({ status: 'skipped' });
            joyrideState.onEvent!({ status: 'running' });
            fireEvent.click(screen.getByText('tests.back_to_list'));
        });

        it('adds and edits two questions, then removes one', () => {
            renderBuilder2();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Two Questions' } });
            fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
            pickNewQuestionType();
            fireEvent.click(screen.getAllByText(/tests.add_question/)[1]);
            pickNewQuestionType();
            const prompts = screen.getAllByLabelText('tests.question_prompt_label');
            fireEvent.change(prompts[0], { target: { value: 'Edited first' } });
            fireEvent.click(screen.getAllByLabelText('tests.remove_question')[0]);
            expect(screen.queryByDisplayValue('Edited first')).not.toBeInTheDocument();
            fireEvent.click(screen.getByText('common.save'));
            expect(mockAddTest.mock.calls[0][0].questions).toHaveLength(1);
        });

        it('reorders a question inside its part and moves it between parts from the editor', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Order',
                    questions: [
                        { ...q1, sectionId: 's1' },
                        { ...q2, sectionId: 's1' },
                    ],
                    sections: [s1, s2],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');

            // The pane header reorders inside the question's own part; the ends of the part are no-ops.
            fireEvent.click(screen.getByLabelText('tests.move_question_up'));
            fireEvent.click(screen.getByLabelText('tests.move_question_down'));
            fireEvent.click(screen.getByText('common.save'));
            expect(mockUpdateTest).toHaveBeenCalledTimes(1);
            const reordered = mockUpdateTest.mock.calls[0][0].questions as TestQuestion[];
            expect(reordered.filter((q) => q.sectionId === 's1').map((q) => q.id)).toEqual(['qq2', 'qq1']);

            // Moving to another part is the editor's section field, not a drag.
            fireEvent.change(screen.getByLabelText('tests.question_section_label'), { target: { value: 's2' } });
            fireEvent.click(screen.getByText('common.save'));
            const moved = mockUpdateTest.mock.calls.at(-1)![0].questions as TestQuestion[];
            expect(moved.find((q) => q.id === 'qq1')?.sectionId).toBe('s2');
        });

        it('inserts a section bundle from the bank and saves it to the bank', () => {
            mockQuestionBank = [sectionItem];
            renderBuilder2();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Bundle' } });
            // insert a section bundle via the bank
            fireEvent.click(screen.getByText('questionBank.insert_button'));
            fireEvent.click(screen.getByText('questionBank.section_bundle_title:{"title":"Bank Passage"}'));
            // Selecting an item inserts it and closes the bank modal; the section title now shows in the test.
            expect(screen.getAllByText('Bank Passage').length).toBeGreaterThan(0);

            // open the bank again and close it via the X
            fireEvent.click(screen.getByText('questionBank.insert_button'));
            fireEvent.click(screen.getByLabelText('common.close'));

            // the section's own workspace is where it is saved back to the bank
            fireEvent.click(screen.getByRole('button', { name: 'Bank Passage' }));
            fireEvent.click(screen.getByText('questionBank.save_section_to_bank'));
            expect(mockAddSectionBankItem).toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith('questionBank.saved_toast', 'success');
        });

        it('expands a passage editor and sets its content and audio url', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Passage',
                    questions: [{ ...q1, sectionId: 's1' }],
                    sections: [{ ...s1, content: '<p>Orig</p>' }],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            // The section opens from the switcher and its passage is expanded by default.
            fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
            const passageEditor = screen.getByLabelText('tests.section_passage_placeholder');
            fireEvent.change(passageEditor, { target: { value: '<p>New body</p>' } });
            // set an audio url
            fireEvent.change(screen.getByLabelText(/tests.section_audio_label/), {
                target: { value: 'https://example.com/audio.mp3' },
            });
            expect(screen.getByLabelText('tests.question_audio_preview_alt')).toBeInTheDocument();
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            expect(payload.sections[0].content).toBe('<p>New body</p>');
            expect(payload.sections[0].audioUrl).toBe('https://example.com/audio.mp3');
        });

        it('adds a question to a section from its workspace', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Empty',
                    questions: [{ ...q1 }],
                    sections: [s1],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
            const workspace = screen.getByTestId('section-workspace-s1');
            expect(within(workspace).getByText('tests.section_question_count:{"count":0}')).toBeInTheDocument();
            // add a question from the section workspace, which opens holding it
            fireEvent.click(within(workspace).getByText(/tests.add_question/));
            pickNewQuestionType();
            fireEvent.click(screen.getByText('common.save'));
            expect(mockUpdateTest.mock.calls[0][0].questions[1].sectionId).toBe('s1');
        });

        it('detaches questions from a removed section and handles stale section ids', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Stale',
                    questions: [{ ...q1, sectionId: 'gone' }],
                    sections: [s1],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            // The stale-section question renders in the uncategorised pool.
            expect(screen.getByDisplayValue('Question one')).toBeInTheDocument();
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            expect(payload.questions[0].sectionId).toBe('gone');
        });

        it('prefills duration and due date from an existing test', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Prefill',
                    questions: [],
                    sections: [],
                    durationMinutes: 45,
                    dueDate: '2025-01-15T10:00:00.000Z',
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            openSettings('delivery');
            expect((screen.getByLabelText('tests.duration_label') as HTMLInputElement).value).toBe('45');
            expect((screen.getByLabelText('tests.due_date_label') as HTMLInputElement).value).not.toBe('');
        });

        it('seeds generator state from a saved test with a stale starter', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Gen',
                    mode: 'placement',
                    placementEngine: 'generator',
                    generatorConfig: {
                        minCefrLevel: 'C2',
                        maxCefrLevel: 'A1',
                        skills: ['reading'],
                        minQuestions: 2,
                        maxQuestions: 5,
                        starterBankItemId: 'ghost',
                    },
                    questions: [],
                    sections: [],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            // min > max → the pool computation bails out, so no warnings render
            expect(screen.queryByText(/tests.generator_pool_warning/)).not.toBeInTheDocument();
            // stale starter id (not in the bank) falls back to the raw id
            expect(screen.getByText('ghost')).toBeInTheDocument();
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            expect(payload.generatorConfig.skills).toEqual(['reading']);
        });

        it('inserts a question-kind bank item without creating a section', () => {
            mockQuestionBank = [questionItem];
            renderBuilder2();
            fireEvent.click(screen.getByText('questionBank.insert_button'));
            fireEvent.click(screen.getByText('Bank question prompt'));
            // no section was created — the sections panel still shows its none-hint
            expect(screen.getByText('tests.sections_none_hint')).toBeInTheDocument();
            // the question landed in the uncategorised pool
            expect(screen.getByDisplayValue('Bank question prompt')).toBeInTheDocument();
        });

        it('creates the new question with the type picked in the picker', () => {
            renderBuilder2();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Matching test' } });
            fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
            pickNewQuestionType('matching');
            // The matching editor only renders for a matching question, so this proves the pick was applied.
            expect(screen.getByText('tests.matching_pairs_label', { exact: false })).toBeInTheDocument();
            expect(screen.getAllByLabelText('tests.matching_left_placeholder').length).toBe(2);
            fireEvent.click(screen.getByText('common.save'));
            expect(mockAddTest.mock.calls[0][0].questions[0].type).toBe('matching');
        });

        it('shows one question at a time in the focus pane and switches from the rail', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Two questions',
                    questions: [
                        { ...q1, id: 'qa', prompt: 'Alpha question', points: 2 },
                        { ...q1, id: 'qb', prompt: 'Beta question', type: 'short-answer', points: 3 },
                    ],
                    sections: [],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            const originalWidth = window.innerWidth;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
            try {
                renderBuilder2('/tests/t1');
                const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
                const focus = () => within(screen.getByTestId('question-focus'));
                // The stacked list is gone: only the open question's editor is mounted.
                expect(screen.getAllByLabelText('tests.question_prompt_label')).toHaveLength(1);
                expect(focus().getByText('tests.question_type_multiple_choice')).toBeInTheDocument();

                fireEvent.click(within(rail).getByText('Beta question'));
                expect(screen.getAllByLabelText('tests.question_prompt_label')).toHaveLength(1);
                expect(focus().getByText('tests.question_type_short_answer')).toBeInTheDocument();
                expect(within(rail).getByText('Beta question').closest('button')).toHaveAttribute(
                    'aria-current',
                    'true'
                );
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
            }
        });

        describe('outline right-click menu', () => {
            const withWideRail = (run: () => void) => {
                const originalWidth = window.innerWidth;
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
                try {
                    run();
                } finally {
                    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
                }
            };
            const threeQuestions = () => {
                mockTests = [
                    {
                        id: 't1',
                        name: 'Outline menu',
                        questions: [
                            { ...q1, id: 'qa', prompt: 'Alpha question' },
                            { ...q1, id: 'qb', prompt: 'Beta question', sectionId: 's1' },
                            { ...q1, id: 'qc', prompt: 'Gamma question' },
                        ],
                        sections: [s1],
                        requireSEB: false,
                        shuffleQuestions: false,
                        createdAt: '2024-01-01T00:00:00Z',
                    },
                ];
            };
            const savedQuestions = () => mockUpdateTest.mock.calls.at(-1)![0].questions as TestQuestion[];

            it('inserts a bank item right after the clicked question, in its section', () => {
                threeQuestions();
                mockQuestionBank = [questionItem];
                withWideRail(() => {
                    renderBuilder2('/tests/t1');
                    const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
                    fireEvent.contextMenu(within(rail).getByText('Beta question'));
                    fireEvent.click(screen.getByRole('menuitem', { name: 'tests.menu_insert_from_bank' }));
                    fireEvent.click(screen.getByText('Bank question prompt'));
                    fireEvent.click(screen.getByText('common.save'));
                    const order = savedQuestions();
                    const prompts = order.map((q) => q.prompt);
                    // Saving lists each part's questions together, so "right after" is within Beta's part.
                    expect(prompts.indexOf('Bank question prompt')).toBe(prompts.indexOf('Beta question') + 1);
                    expect(order.find((q) => q.prompt === 'Bank question prompt')?.sectionId).toBe('s1');
                    expect(order.find((q) => q.prompt === 'Gamma question')?.sectionId).toBeUndefined();
                });
            });

            it('moves a question into another section and back out', () => {
                threeQuestions();
                withWideRail(() => {
                    renderBuilder2('/tests/t1');
                    const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
                    fireEvent.contextMenu(within(rail).getByText('Alpha question'));
                    fireEvent.click(
                        screen.getByRole('menuitem', { name: 'tests.menu_move_to_section:{"section":"Reading"}' })
                    );
                    fireEvent.click(screen.getByText('common.save'));
                    expect(savedQuestions().find((q) => q.id === 'qa')?.sectionId).toBe('s1');
                });
            });

            it('keeps the existing undo toast when deleting from the menu', () => {
                threeQuestions();
                withWideRail(() => {
                    renderBuilder2('/tests/t1');
                    const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
                    fireEvent.contextMenu(within(rail).getByText('Gamma question'));
                    fireEvent.click(screen.getByRole('menuitem', { name: 'tests.menu_delete_question' }));
                    expect(mockShowToast).toHaveBeenCalledWith(
                        'tests.question_removed:{"number":3}',
                        'info',
                        expect.objectContaining({ action: expect.objectContaining({ label: 'common.undo' }) })
                    );
                });
            });
        });

        it('reorders the open question with the focus pane move buttons', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Two questions',
                    questions: [
                        { ...q1, id: 'qa', prompt: 'Alpha question' },
                        { ...q1, id: 'qb', prompt: 'Beta question' },
                    ],
                    sections: [],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            const originalWidth = window.innerWidth;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
            try {
                renderBuilder2('/tests/t1');
                const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
                // Question rows only: the rail header also holds the expand button.
                const rowTexts = () =>
                    within(rail)
                        .getAllByTestId(/^outline-question-/)
                        .map((b) => b.textContent ?? '');
                expect(rowTexts()[0]).toContain('Alpha question');

                fireEvent.click(screen.getByLabelText('tests.move_question_down'));

                expect(rowTexts()[0]).toContain('Beta question');
                expect(rowTexts()[1]).toContain('Alpha question');
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
            }
        });

        it('adds a question from the rail and opens it in the focus pane', () => {
            const originalWidth = window.innerWidth;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
            try {
                renderBuilder2();
                const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
                fireEvent.click(within(rail).getByText('tests.add_question'));
                pickNewQuestionType('true-false');
                expect(
                    within(screen.getByTestId('question-focus')).getByText('tests.question_type_true_false')
                ).toBeInTheDocument();
                expect(screen.getAllByLabelText('tests.question_prompt_label')).toHaveLength(1);
                const railRow = within(rail).getByText('tests.question_type_true_false').closest('button');
                expect(railRow).toHaveAttribute('aria-current', 'true');
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
            }
        });

        it('shows the outline rail on a wide screen and jumps to a question from it', () => {
            const originalWidth = window.innerWidth;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
            try {
                renderBuilder2();
                fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
                pickNewQuestionType();
                expect(screen.getByText('tests.outline_title')).toBeInTheDocument();
                const rail = screen.getByText('tests.outline_title').closest('nav');
                const row = rail?.querySelector('button');
                expect(row).not.toBeNull();
                fireEvent.click(row as HTMLElement);
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
            }
        });

        it('resizes the side columns and gives either of them the whole pane', () => {
            const originalWidth = window.innerWidth;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
            try {
                renderBuilder2();
                fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
                pickNewQuestionType();

                const railResizer = screen.getByTestId('rail-resizer');
                const inspectorResizer = screen.getByTestId('inspector-resizer');
                const grid = document.querySelector('.page-content') as HTMLElement;
                expect(grid.style.gridTemplateColumns).toContain('240px');
                expect(grid.style.gridTemplateColumns).toContain('400px');

                // The rail sits left of its seam, the inspector right of its own.
                fireEvent.keyDown(railResizer, { key: 'ArrowRight' });
                expect(railResizer).toHaveAttribute('aria-valuenow', '256');
                expect(grid.style.gridTemplateColumns).toContain('256px');
                fireEvent.keyDown(inspectorResizer, { key: 'ArrowLeft', shiftKey: true });
                expect(inspectorResizer).toHaveAttribute('aria-valuenow', '448');
                expect(grid.style.gridTemplateColumns).toContain('448px');

                // Doubling back on the handle restores the layout's own width.
                fireEvent.doubleClick(inspectorResizer);
                expect(inspectorResizer).toHaveAttribute('aria-valuenow', '400');

                // Expanding one pane hides the other two and drops the seams.
                fireEvent.click(screen.getByTestId('inspector_expand'));
                expect(screen.getByTestId('inspector')).toBeInTheDocument();
                expect(screen.queryByText('tests.outline_title')).not.toBeInTheDocument();
                expect(screen.getByTestId('question-focus')).not.toBeVisible();
                expect(screen.queryByTestId('rail-resizer')).not.toBeInTheDocument();
                expect(grid.style.gridTemplateColumns).toBe('minmax(0px, 1fr)');

                fireEvent.click(screen.getByTestId('inspector_expand'));
                expect(screen.getByText('tests.outline_title')).toBeInTheDocument();
                expect(screen.getByTestId('rail-resizer')).toBeInTheDocument();
                expect(grid.style.gridTemplateColumns).toContain('256px');

                // The rail can take the pane too, and the inspector goes away while it does.
                fireEvent.click(screen.getByTestId('outline_expand'));
                expect(screen.queryByTestId('inspector')).not.toBeInTheDocument();
                expect(screen.getByTestId('question-focus')).not.toBeVisible();
                expect(screen.queryByTestId('inspector-resizer')).not.toBeInTheDocument();
                fireEvent.click(screen.getByTestId('outline_expand'));
                expect(screen.getByTestId('inspector')).toBeInTheDocument();
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
            }
        });

        it('adds a question from the empty state', () => {
            renderBuilder2();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Fresh' } });
            // empty state renders its own primary add button (header button + empty-state button)
            fireEvent.click(screen.getAllByText('tests.add_question')[1]);
            pickNewQuestionType();
            expect(screen.getAllByLabelText('tests.question_prompt_label').length).toBe(1);
            fireEvent.click(screen.getByText('common.save'));
            expect(mockAddTest.mock.calls[0][0].questions.length).toBe(1);
        });

        it('totals zero-point questions via the fallback', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Zero',
                    questions: [{ ...q1, points: 0 }],
                    sections: [],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            const summary = screen.getByText(/tests.questions_summary/);
            expect(summary).toBeInTheDocument();
            // The point half is pluralised through its own key, so a 0-point test reads "0 points"
            // and a 1-point test reads "1 point" rather than a bare number (#697).
            expect(summary.textContent).toContain('tests.points_total');
        });

        it('removing a referenced section cleans only its own routing edges', () => {
            const s3: TestSection = { id: 's3', title: 'Speaking' };
            const s4: TestSection = { id: 's4', title: 'Writing' };
            const s5: TestSection = { id: 's5', title: 'Grammar' };
            mockTests = [
                {
                    id: 't1',
                    name: 'RoutingMatrix',
                    mode: 'placement',
                    questions: [
                        { ...q1, sectionId: 's1' },
                        { ...q1, id: 'q2', prompt: 'Q2', sectionId: 's2' },
                        { ...q1, id: 'q3', prompt: 'Q3', sectionId: 's3' },
                    ],
                    sections: [
                        // both edges point at s2 → both cleaned
                        { ...s1, routing: { thresholdPct: 60, passSectionId: 's2', failSectionId: 's2' } },
                        s2,
                        // pass points elsewhere, fail at s2 → pass kept, fail cleaned
                        { ...s3, routing: { thresholdPct: 60, passSectionId: 's1', failSectionId: 's2' } },
                        // pass at s2, fail elsewhere → pass cleaned, fail kept
                        { ...s4, routing: { thresholdPct: 60, passSectionId: 's2', failSectionId: 's1' } },
                        // neither edge references s2 → untouched keep-path
                        { ...s5, routing: { thresholdPct: 60, passSectionId: 's1', failSectionId: 's1' } },
                    ],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            fireEvent.click(screen.getAllByLabelText('tests.remove_section')[1]);
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            const get = (id: string) => payload.sections.find((s: TestSection) => s.id === id);
            expect(get('s1').routing.passSectionId).toBe('');
            expect(get('s1').routing.failSectionId).toBe('');
            expect(get('s3').routing.passSectionId).toBe('s1');
            expect(get('s3').routing.failSectionId).toBe('');
            expect(get('s4').routing.passSectionId).toBe('');
            expect(get('s4').routing.failSectionId).toBe('s1');
            expect(get('s5').routing.passSectionId).toBe('s1');
            expect(get('s5').routing.failSectionId).toBe('s1');
            // the question that lived in s2 is detached
            expect(payload.questions.find((q: TestQuestion) => q.id === 'q2').sectionId).toBeUndefined();
        });

        it('enables routing on a lone section with an empty target', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Lone',
                    mode: 'placement',
                    questions: [{ ...q1, sectionId: 's1' }],
                    sections: [s1],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            fireEvent.click(screen.getByText('tests.section_routing_toggle'));
            // single section → the target falls back to ''
            expect((screen.getByLabelText(/tests.section_routing_pass_label/) as HTMLSelectElement).value).toBe('');
            expect((screen.getByLabelText(/tests.section_routing_fail_label/) as HTMLSelectElement).value).toBe('');
            // disable routing again → controls unmount
            fireEvent.click(screen.getByText('tests.section_routing_toggle'));
            expect(screen.queryByLabelText(/tests.section_routing_pass_label/)).not.toBeInTheDocument();
        });

        it('shows the routing cycle warning in mst mode', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Cycle',
                    mode: 'placement',
                    placementEngine: 'mst',
                    questions: [],
                    sections: [s1, s2],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            fireEvent.click(screen.getAllByText('tests.section_routing_toggle')[0]);
            fireEvent.click(screen.getAllByText('tests.section_routing_toggle')[1]);
            expect(screen.getByText('tests.section_routing_warning_cycle')).toBeInTheDocument();
        });

        it('clears a section CEFR level back to untagged', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Tag',
                    mode: 'placement',
                    placementEngine: 'staircase',
                    questions: [{ ...q1, sectionId: 's1' }],
                    sections: [s1],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            const cefrSelect = screen
                .getAllByRole('combobox')
                .find((s) => s.id.startsWith('section-cefr-')) as HTMLSelectElement;
            fireEvent.change(cefrSelect, { target: { value: 'A1' } });
            expect(screen.getByText(/tests.section_level_pool_count/)).toBeInTheDocument();
            fireEvent.change(cefrSelect, { target: { value: '' } });
            expect(screen.getByText(/tests.section_level_pool_untagged/)).toBeInTheDocument();
            fireEvent.click(screen.getByText('common.save'));
            expect(mockUpdateTest.mock.calls[0][0].sections[0].cefrLevel).toBeUndefined();
        });

        it('expands and collapses the passage editor and clears the audio url', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Passage',
                    questions: [{ ...q1, sectionId: 's1' }],
                    sections: [{ ...s1, content: '<p>Orig</p>' }, s2],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            // The workspace opens with the passage showing and can collapse it again.
            fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
            expect(screen.getAllByLabelText('tests.section_passage_placeholder').length).toBe(1);
            fireEvent.click(screen.getByText('tests.section_passage_label'));
            expect(screen.queryAllByLabelText('tests.section_passage_placeholder').length).toBe(0);
            fireEvent.click(screen.getByText('tests.section_passage_label'));
            expect(screen.getAllByLabelText('tests.section_passage_placeholder').length).toBe(1);
            // set then clear an audio url
            fireEvent.change(screen.getByLabelText(/tests.section_audio_label/), {
                target: { value: 'https://example.com/a.mp3' },
            });
            expect(screen.getByLabelText('tests.question_audio_preview_alt')).toBeInTheDocument();
            fireEvent.change(screen.getByLabelText(/tests.section_audio_label/), { target: { value: '' } });
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            expect(payload.sections[0].audioUrl).toBeUndefined();
        });

        it('clamps generator level ranges and question counts', () => {
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            // raise the min above the max → the max follows
            fireEvent.change(screen.getByLabelText('tests.generator_max_level_label'), { target: { value: 'B1' } });
            fireEvent.change(screen.getByLabelText('tests.generator_min_level_label'), { target: { value: 'C1' } });
            expect((screen.getByLabelText('tests.generator_max_level_label') as HTMLSelectElement).value).toBe('C1');
            // lower the max below the min → the min follows
            fireEvent.change(screen.getByLabelText('tests.generator_max_level_label'), { target: { value: 'A1' } });
            expect((screen.getByLabelText('tests.generator_min_level_label') as HTMLSelectElement).value).toBe('A1');
            // min questions clamps to at least 1
            fireEvent.change(screen.getByLabelText('tests.generator_min_questions_label'), { target: { value: '0' } });
            expect((screen.getByLabelText('tests.generator_min_questions_label') as HTMLInputElement).value).toBe('1');
            // clearing max questions falls back to the min
            fireEvent.change(screen.getByLabelText('tests.generator_max_questions_label'), { target: { value: '' } });
            expect((screen.getByLabelText('tests.generator_max_questions_label') as HTMLInputElement).value).toBe('1');
        });

        it('renders generator skill labels in Dutch', () => {
            mockLangState.value = 'nl';
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            expect(screen.getAllByText('Lezen').length).toBeGreaterThan(0);
            expect(screen.getAllByText('Schrijven').length).toBeGreaterThan(0);
        });

        it('ignores empty and non-Enter section titles', () => {
            renderBuilder2();
            const input = screen.getByPlaceholderText('tests.new_section_placeholder');
            fireEvent.keyDown(input, { key: 'Enter' });
            fireEvent.keyDown(input, { key: 'a' });
            expect(screen.queryByLabelText('tests.section_name_label')).not.toBeInTheDocument();
            fireEvent.change(input, { target: { value: 'New' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(screen.getByLabelText('tests.section_name_label')).toBeInTheDocument();
        });

        it('closes the starter modal without selecting', () => {
            mockQuestionBank = [questionItem];
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            fireEvent.click(screen.getByRole('button', { name: /tests.generator_pick_starter_button/ }));
            expect(screen.getByText('questionBank.insert_title')).toBeInTheDocument();
            fireEvent.click(screen.getByLabelText('common.close'));
            expect(screen.queryByText('questionBank.insert_title')).not.toBeInTheDocument();
        });

        it('saves a draft with incomplete questions but lists what is missing (#702)', () => {
            renderBuilder2();
            expect(screen.queryByText('tests.issues_title')).not.toBeInTheDocument();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Draft test' } });
            fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
            pickNewQuestionType();
            expect(screen.getByText('tests.issues_title')).toBeInTheDocument();
            fireEvent.click(screen.getByTestId('checks_review'));
            expect(screen.getByRole('button', { name: 'tests.issue_question:{"number":1}' })).toBeInTheDocument();
            fireEvent.click(screen.getByTestId('checks-save'));
            expect(mockAddTest).toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/^tests\.saved_with_issues/), 'warning');
        });

        it('lists what keeps a saved test from being assigned (#702)', () => {
            mockTests = [
                {
                    id: 'incomplete',
                    name: 'Incomplete',
                    createdAt: '2024-01-01T00:00:00Z',
                    updatedAt: '2024-01-01T00:00:00Z',
                    questions: [
                        { id: 'q1', type: 'open', prompt: 'Explain', points: 1 },
                        { id: 'q2', type: 'numeric', prompt: '2 + 2?', points: 1 },
                    ],
                } as RmTest,
            ];
            renderBuilder2('/tests/incomplete');
            fireEvent.click(screen.getByTestId('checks_review'));
            const panel = within(screen.getByTestId('checks-row-q2'));
            expect(panel.getByRole('button', { name: 'tests.issue_question:{"number":2}' })).toBeInTheDocument();
            expect(panel.getByText(/tests\.issue_no_numeric_answer/)).toBeInTheDocument();
        });

        it('fixes a missing numeric answer inline from the checks screen (#1215)', () => {
            mockTests = [
                {
                    id: 'incomplete',
                    name: 'Incomplete',
                    createdAt: '2024-01-01T00:00:00Z',
                    updatedAt: '2024-01-01T00:00:00Z',
                    questions: [
                        { id: 'q1', type: 'open', prompt: 'Explain', points: 1 },
                        { id: 'q2', type: 'numeric', prompt: '2 + 2?', points: 1 },
                    ],
                } as RmTest,
            ];
            renderBuilder2('/tests/incomplete');
            fireEvent.click(screen.getByTestId('checks_review'));
            const row = within(screen.getByTestId('checks-row-q2'));
            fireEvent.change(row.getByTestId('q2-fix-0-input'), { target: { value: '4' } });
            fireEvent.click(row.getByTestId('q2-fix-0-apply'));
            // The blocker is gone, so the fix reached the draft without opening the question.
            expect(screen.queryByTestId('checks-row-q2')).not.toBeInTheDocument();
            expect(screen.getByLabelText('tests.name_label')).toBeInTheDocument();
        });

        it('keeps two inline fixes made to the same question (#1215)', () => {
            mockTests = [
                {
                    id: 'incomplete',
                    name: 'Incomplete',
                    createdAt: '2024-01-01T00:00:00Z',
                    updatedAt: '2024-01-01T00:00:00Z',
                    questions: [
                        {
                            id: 'q1',
                            type: 'key-word-transformation',
                            prompt: 'Rewrite the sentence.',
                            keyWord: 'ALTHOUGH',
                            points: 0,
                        },
                    ],
                } as RmTest,
            ];
            renderBuilder2('/tests/incomplete');
            fireEvent.click(screen.getByTestId('checks_review'));
            const blocker = within(screen.getByTestId('checks-row-q1'));
            fireEvent.change(blocker.getByTestId('q1-fix-0-input'), { target: { value: 'Paris' } });
            const points = within(screen.getByTestId('quality-no_points-q1'));
            // Both handlers come from one render, so each fix must patch only its own field — a fix that
            // rebuilt the whole question here would drop the other one.
            act(() => {
                fireEvent.click(blocker.getByTestId('q1-fix-0-apply'));
                fireEvent.click(points.getByTestId('quality-no_points-q1-fix-0-apply'));
            });
            expect(screen.queryByTestId('checks-row-q1')).not.toBeInTheDocument();
            expect(screen.queryByTestId('quality-no_points-q1')).not.toBeInTheDocument();
        });

        it('compares the time limit against how long the sittings took (#1215)', () => {
            const sitting = (id: string, minutes: number): StudentTest => ({
                id,
                testId: 'timed',
                studentId: `s-${id}`,
                answers: [],
                status: 'submitted',
                startedAt: '2024-01-01T10:00:00Z',
                submittedAt: new Date(Date.parse('2024-01-01T10:00:00Z') + minutes * 60000).toISOString(),
            });
            mockTests = [
                {
                    id: 'timed',
                    name: 'Timed',
                    durationMinutes: 20,
                    createdAt: '2024-01-01T00:00:00Z',
                    updatedAt: '2024-01-01T00:00:00Z',
                    questions: [
                        {
                            id: 'q1',
                            type: 'key-word-transformation',
                            prompt: 'Rewrite the sentence.',
                            keyWord: 'ALTHOUGH',
                            points: 1,
                        },
                    ],
                } as RmTest,
            ];
            mockStudentTests = [sitting('a1', 31), sitting('a2', 33)];

            renderBuilder2('/tests/timed');
            fireEvent.click(screen.getByTestId('checks_review'));
            const hint = screen.getByTestId('quality-time_over-test');
            expect(hint).toHaveTextContent('"minutes":32');
            expect(screen.queryByTestId('quality-time_rough_over-test')).not.toBeInTheDocument();
        });

        it('hides the blocker banner while the checks screen is open', () => {
            renderBuilder2();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Draft test' } });
            fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
            pickNewQuestionType();
            expect(screen.getByTestId('checks-strip')).toBeInTheDocument();
            fireEvent.click(screen.getByTestId('checks_review'));
            expect(screen.getByTestId('checks-panel')).toBeInTheDocument();
            expect(screen.queryByTestId('checks-strip')).not.toBeInTheDocument();
        });

        it('stays on the page when Save and assign cannot save a draft yet', () => {
            renderBuilder2();
            fireEvent.click(screen.getAllByText(/tests.add_question/)[0]);
            pickNewQuestionType();
            fireEvent.click(screen.getByTestId('checks_review'));
            fireEvent.click(screen.getByTestId('checks-assign'));
            expect(screen.getByText('tests.name_required')).toBeInTheDocument();
            expect(mockAddTest).not.toHaveBeenCalled();
            // The draft is still here to fix, not lost behind a navigation to the list.
            expect(screen.getByLabelText('tests.name_label')).toBeInTheDocument();
        });

        it('blocks saving with an inline error for a zero or negative time limit (#702)', () => {
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'practice' } });
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Dur' } });
            for (const value of ['0', '-5']) {
                openSettings('delivery');
                fireEvent.change(screen.getByLabelText('tests.duration_label'), { target: { value } });
                fireEvent.click(screen.getByText('common.save'));
                expect(mockAddTest).not.toHaveBeenCalled();
                expect(screen.getByText('tests.duration_invalid')).toBeInTheDocument();
                openSettings('delivery');
                expect(screen.getByLabelText('tests.duration_label')).toHaveAttribute('aria-invalid', 'true');
            }
            openSettings('delivery');
            fireEvent.change(screen.getByLabelText('tests.duration_label'), { target: { value: '' } });
            expect(screen.queryByText('tests.duration_invalid')).not.toBeInTheDocument();
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockAddTest.mock.calls[0][0];
            expect(payload.durationMinutes).toBeUndefined();
            expect(payload.contentArea).toBeUndefined();
        });

        it('filters generator pools by selected skills', () => {
            mockQuestionBank = [
                sectionItem,
                { ...questionItem, id: 'reading-item', cefrLevel: 'A1', cefrSkill: 'reading' },
            ];
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            // pick the Reading skill — sectionItem has no skill facet, reading-item matches
            fireEvent.click(screen.getByLabelText('Reading'));
            expect(screen.getAllByText(/tests.generator_pool_warning/).length).toBeGreaterThan(0);
        });

        it('offers grammar as a generator skill and saves it into the config', () => {
            mockQuestionBank = [{ ...questionItem, id: 'grammar-item', cefrLevel: 'A1', cefrSkill: 'grammar' }];
            renderBuilder2();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Grammar Gen' } });
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            fireEvent.click(screen.getByLabelText('Grammar'));
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockAddTest.mock.calls[0][0];
            expect(payload.generatorConfig?.skills).toEqual(['grammar']);
        });

        it('saves the generator tag filter chosen from the bank tags', () => {
            mockQuestionBank = [
                { ...questionItem, id: 'travel-item', cefrLevel: 'A1', tags: ['travel'] },
                { ...questionItem, id: 'business-item', cefrLevel: 'A1', tags: ['business'] },
            ];
            renderBuilder2();
            fireEvent.change(screen.getByLabelText('tests.name_label'), { target: { value: 'Tagged Gen' } });
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            // Distinct bank tags render as toggle chips.
            fireEvent.click(screen.getByRole('button', { name: 'travel', pressed: false }));
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockAddTest.mock.calls[0][0];
            expect(payload.generatorConfig?.tags).toEqual(['travel']);
        });

        it('shows the empty-tags hint when the bank has no tags', () => {
            mockQuestionBank = [{ ...questionItem, id: 'untagged', cefrLevel: 'A1', tags: [] }];
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            expect(screen.getByText('tests.generator_tags_none')).toBeInTheDocument();
        });

        it('hides the pool warning for a well-stocked tagged section', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Stocked',
                    mode: 'placement',
                    placementEngine: 'staircase',
                    questions: [
                        { ...q1, sectionId: 's1' },
                        { ...q2, sectionId: 's1' },
                        { ...q1, id: 'qq3', prompt: 'Q3', sectionId: 's1' },
                    ],
                    sections: [{ ...s1, cefrLevel: 'A1' }],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            // tagged with >= 3 auto-scorable questions → the count line renders without the warning state
            expect(screen.getByText(/tests.section_level_pool_count/)).toBeInTheDocument();
        });

        it('falls back to the raw id for malformed starter items', () => {
            mockQuestionBank = [
                { id: 'mal-sec', kind: 'section', tags: [], createdAt: '2026-01-01T00:00:00.000Z' },
                { id: 'mal-q', kind: 'question', tags: [], createdAt: '2026-01-01T00:00:00.000Z' },
            ];
            renderBuilder2();
            openSettings('basics');
            fireEvent.change(screen.getByLabelText('tests.mode_label'), { target: { value: 'placement' } });
            openSettings('placement');
            fireEvent.change(screen.getByLabelText('tests.placement_engine_label'), { target: { value: 'generator' } });
            closeSettings();
            fireEvent.click(screen.getByRole('button', { name: /tests.generator_pick_starter_button/ }));
            // both malformed items render with the untitled-prompt fallback
            const untitled = screen.getAllByText('questionBank.untitled_prompt');
            fireEvent.click(untitled[0]);
            // section-kind item without a payload → label falls back to the raw id
            expect(screen.getByText('mal-sec')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: /tests.generator_pick_starter_button/ }));
            fireEvent.click(screen.getAllByText('questionBank.untitled_prompt')[1]);
            // question-kind item without a payload → label falls back to the raw id
            expect(screen.getByText('mal-q')).toBeInTheDocument();
        });

        it('edits and removes a question inside a section', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'SectionQ',
                    questions: [{ ...q1, sectionId: 's1' }],
                    sections: [s1],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            renderBuilder2('/tests/t1');
            fireEvent.change(screen.getByLabelText('tests.question_prompt_label'), {
                target: { value: 'Edited prompt' },
            });
            fireEvent.change(screen.getByLabelText('tests.question_points_label'), { target: { value: '0' } });
            expect(screen.getByDisplayValue('Edited prompt')).toBeInTheDocument();
            fireEvent.click(screen.getByText('common.save'));
            const payload = mockUpdateTest.mock.calls[0][0];
            expect(payload.questions[0].prompt).toBe('Edited prompt');
            expect(payload.questions[0].points).toBe(0);
            // remove the section question
            fireEvent.click(screen.getByLabelText('tests.remove_question'));
            expect(screen.queryByDisplayValue('Edited prompt')).not.toBeInTheDocument();
        });

        it('keeps the inspector beside the rail and previews the open question as a student sees it', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Inspector test',
                    questions: [{ ...q1, id: 'qa', prompt: 'Alpha question', type: 'short-answer' }],
                    sections: [],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            const originalWidth = window.innerWidth;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
            try {
                renderBuilder2('/tests/t1');
                const inspector = within(screen.getByTestId('inspector'));
                // The paper is part of the layout, so there is no preview to toggle on a wide screen.
                expect(screen.queryByText('tests.a4_preview_toggle')).not.toBeInTheDocument();
                expect(inspector.getByRole('tab', { name: /tests.inspector_paper/ })).toHaveAttribute(
                    'aria-selected',
                    'true'
                );
                expect(inspector.getByTestId('a4-pane')).toBeInTheDocument();

                fireEvent.click(inspector.getByRole('tab', { name: /tests.inspector_question/ }));
                const studentView = within(inspector.getByTestId('inspector-student-view'));
                expect(studentView.getByText('Alpha question')).toBeInTheDocument();
                const answer = studentView.getByPlaceholderText('tests.taking.short_answer_placeholder');
                expect(answer).toBeInTheDocument();

                // An answer typed into the preview stays in the preview, even across a save.
                fireEvent.change(answer, { target: { value: 'went' } });
                fireEvent.click(screen.getByText('common.save'));
                expect(JSON.stringify(mockUpdateTest.mock.calls[0][0])).not.toContain('went');
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
            }
        });
        it('gives a section the same workspace at rail widths', () => {
            mockTests = [
                {
                    id: 't1',
                    name: 'Sectioned',
                    questions: [{ ...q1, id: 'qa', sectionId: s1.id }],
                    sections: [{ ...s1, title: 'Part 1', content: '<p>Passage body</p>' }],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ];
            const originalWidth = window.innerWidth;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
            try {
                renderBuilder2('/tests/t1');
                fireEvent.click(screen.getByTestId(`outline-section-${s1.id}`));

                const workspace = within(screen.getByTestId(`section-workspace-${s1.id}`));
                expect(workspace.getByLabelText('tests.section_name_label')).toHaveValue('Part 1');
                expect(workspace.getByText('questionBank.save_section_to_bank')).toBeInTheDocument();
                expect(workspace.getByLabelText('tests.section_passage_placeholder')).toHaveValue(
                    '<p>Passage body</p>'
                );

                // The section title is editable here, not only in the Sections card below.
                fireEvent.change(workspace.getByLabelText('tests.section_name_label'), {
                    target: { value: 'Part 1b' },
                });
                fireEvent.click(screen.getByText('common.save'));
                expect(mockUpdateTest.mock.calls[0][0].sections[0].title).toBe('Part 1b');

                // Adding from the workspace opens the new question rather than leaving the section open.
                fireEvent.click(workspace.getByText('tests.add_question'));
                pickNewQuestionType();
                expect(screen.queryByTestId(`section-workspace-${s1.id}`)).not.toBeInTheDocument();
                expect(screen.getByTestId('question-focus')).toBeInTheDocument();

                // Choosing a question from the rail does the same.
                fireEvent.click(screen.getByTestId(`outline-section-${s1.id}`));
                fireEvent.click(screen.getByTestId('outline-question-qa'));
                expect(screen.queryByTestId(`section-workspace-${s1.id}`)).not.toBeInTheDocument();
                expect(screen.getByTestId('question-focus')).toBeInTheDocument();
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
            }
        });
    });

    describe('TestBuilderPage undo, redo and draft autosave', () => {
        beforeEach(async () => {
            localStorage.clear();
            mockTests = [];
            mockQuestionBank = [];
            mockAddTest.mockClear();
            mockUpdateTest.mockClear();
            mockShowToast.mockClear();
            const mod = await import('../TestBuilderPage');
            TestBuilderPageComp = mod.default;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
        });

        function twoQuestionTest(): RmTest {
            return {
                id: 't1',
                name: 'Two questions',
                questions: [
                    { ...q1, id: 'qa', prompt: 'Alpha question' },
                    { ...q2, id: 'qb', prompt: 'Beta question' },
                ],
                sections: [],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2024-01-01T00:00:00Z',
                updatedAt: '2024-01-01T00:00:00Z',
            };
        }

        function promptValue(): string {
            return (screen.getByLabelText('tests.question_prompt_label') as HTMLTextAreaElement).value;
        }

        function outlineRows(): string[] {
            const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
            return within(rail)
                .getAllByTestId(/^outline-question-/)
                .map((row) => row.textContent ?? '');
        }

        it('undoes a delete and reopens the question it brought back', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');
            expect(promptValue()).toBe('Alpha question');

            fireEvent.click(screen.getByLabelText('tests.remove_question'));
            expect(promptValue()).toBe('Beta question');

            // The shortcut works anywhere outside a field, and redo puts the delete back.
            fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
            expect(promptValue()).toBe('Alpha question');
            expect(outlineRows()).toHaveLength(2);
            expect(screen.getByTestId('builder_redo')).toBeEnabled();

            fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
            expect(promptValue()).toBe('Beta question');

            // The buttons do the same as the keys.
            fireEvent.click(screen.getByTestId('builder_undo'));
            expect(promptValue()).toBe('Alpha question');
        });

        it('undoes a type change and a reorder', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');

            // The conversion discards the multiple-choice options, so it asks before switching.
            const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
            fireEvent.click(document.getElementById('question-type-qa') as HTMLButtonElement);
            fireEvent.click(screen.getByRole('button', { name: questionTypeLabelKey('true-false') }));
            expect(screen.getByTestId('question-focus').textContent).toContain(questionTypeLabelKey('true-false'));

            fireEvent.click(screen.getByTestId('builder_undo'));
            expect(screen.getByTestId('question-focus').textContent).toContain(questionTypeLabelKey('multiple-choice'));

            fireEvent.click(screen.getByLabelText('tests.move_question_down'));
            expect(outlineRows()[0]).toContain('Beta question');
            fireEvent.click(screen.getByTestId('builder_undo'));
            confirmSpy.mockRestore();
            expect(outlineRows()[0]).toContain('Alpha question');
        });

        it('leaves the native undo of a text field alone', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');

            fireEvent.change(screen.getByLabelText('tests.question_prompt_label'), {
                target: { value: 'Alpha question, edited' },
            });
            const field = screen.getByLabelText('tests.question_prompt_label');
            fireEvent.keyDown(field, { key: 'z', ctrlKey: true });

            expect(promptValue()).toBe('Alpha question, edited');
        });

        it('autosaves a draft and offers it back on the next visit', async () => {
            mockTests = [twoQuestionTest()];
            const first = renderBuilder2('/tests/t1');

            fireEvent.change(screen.getByLabelText('tests.question_prompt_label'), {
                target: { value: 'Edited prompt' },
            });
            const key = builderDraftKey('t1');
            await waitFor(() => expect(loadBuilderDraft(key)).not.toBeNull());
            expect(loadBuilderDraft(key)?.form.questions[0].prompt).toBe('Edited prompt');
            first.unmount();

            renderBuilder2('/tests/t1');
            const banner = screen.getByTestId('draft-banner');
            expect(promptValue()).toBe('Alpha question');

            fireEvent.click(within(banner).getByText('tests.draft_restore'));
            expect(promptValue()).toBe('Edited prompt');
            expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument();
        });

        it('drops a draft when the stored test moved on', async () => {
            mockTests = [twoQuestionTest()];
            const first = renderBuilder2('/tests/t1');
            fireEvent.change(screen.getByLabelText('tests.question_prompt_label'), {
                target: { value: 'Edited prompt' },
            });
            const key = builderDraftKey('t1');
            await waitFor(() => expect(loadBuilderDraft(key)).not.toBeNull());
            first.unmount();

            // The test was changed somewhere else after the draft was written.
            mockTests = [{ ...twoQuestionTest(), updatedAt: '2024-02-01T00:00:00Z' }];
            renderBuilder2('/tests/t1');
            expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument();
            expect(loadBuilderDraft(key)).toBeNull();
        });

        it('keeps the "saved" claim back when the device refuses the draft', async () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');
            const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
                throw new Error('QuotaExceededError');
            });
            try {
                fireEvent.change(screen.getByLabelText('tests.question_prompt_label'), {
                    target: { value: 'A test too big for this browser' },
                });
                await waitFor(() => expect(screen.getByTestId('draft_status')).toHaveTextContent('tests.draft_failed'));
                expect(screen.getByTestId('draft_status').textContent).not.toContain('tests.draft_saved');
            } finally {
                setItem.mockRestore();
            }
        });

        it('never offers one new test the draft of another, while a reload keeps its own', async () => {
            const first = renderBuilder2('/tests/new');
            fireEvent.click(screen.getAllByText('tests.add_question')[0]);
            pickNewQuestionType();
            fireEvent.change(screen.getByLabelText('tests.question_prompt_label'), {
                target: { value: 'New test A' },
            });
            await waitFor(() => expect(screen.getByTestId('draft_status')).toHaveTextContent('tests.draft_saved'));
            const ownUrl = first.router.state.location.pathname + first.router.state.location.search;
            expect(ownUrl).toContain('draft=');
            first.unmount();

            // A different new test starts clean, even though the first one's draft is still on the device.
            const other = renderBuilder2('/tests/new');
            expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument();
            other.unmount();

            // Reopening the same URL (the reload case) finds its own draft again.
            renderBuilder2(ownUrl);
            expect(screen.getByTestId('draft-banner')).toBeInTheDocument();
        });

        it('clears the draft once the test is saved', async () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');
            fireEvent.change(screen.getByLabelText('tests.question_prompt_label'), {
                target: { value: 'Saved prompt' },
            });
            const key = builderDraftKey('t1');
            await waitFor(() => expect(loadBuilderDraft(key)).not.toBeNull());

            fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
            expect(mockUpdateTest).toHaveBeenCalled();
            expect(loadBuilderDraft(key)).toBeNull();
        });
    });

    describe('TestBuilderPage keyboard authoring', () => {
        beforeEach(async () => {
            localStorage.clear();
            mockTests = [];
            mockQuestionBank = [];
            mockAddTest.mockClear();
            mockUpdateTest.mockClear();
            mockShowToast.mockClear();
            const mod = await import('../TestBuilderPage');
            TestBuilderPageComp = mod.default;
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 });
        });

        function twoQuestionTest(): RmTest {
            return {
                id: 't1',
                name: 'Two questions',
                questions: [
                    { ...q1, id: 'qa', prompt: 'Alpha question' },
                    { ...q2, id: 'qb', prompt: 'Beta question' },
                ],
                sections: [],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2024-01-01T00:00:00Z',
                updatedAt: '2024-01-01T00:00:00Z',
            };
        }

        function promptValue(): string {
            return (screen.getByLabelText('tests.question_prompt_label') as HTMLTextAreaElement).value;
        }

        function outlineRows(): string[] {
            const rail = screen.getByText('tests.outline_title').closest('nav') as HTMLElement;
            return within(rail)
                .getAllByTestId(/^outline-question-/)
                .map((row) => row.textContent ?? '');
        }

        it('opens the next and previous question from the keyboard and lands on its heading', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');
            expect(promptValue()).toBe('Alpha question');

            fireEvent.keyDown(window, { key: 'ArrowDown', altKey: true });
            expect(promptValue()).toBe('Beta question');
            expect(document.activeElement).toBe(document.getElementById('question-heading-qb'));

            fireEvent.keyDown(window, { key: 'ArrowUp', altKey: true });
            expect(promptValue()).toBe('Alpha question');
            expect(document.activeElement).toBe(document.getElementById('question-heading-qa'));
        });

        it('adds, duplicates and removes a question from the keyboard', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');

            fireEvent.keyDown(window, { key: 'n' });
            pickNewQuestionType('open');
            expect(outlineRows()).toHaveLength(3);

            fireEvent.keyDown(window, { key: 'd' });
            expect(outlineRows()).toHaveLength(4);

            fireEvent.keyDown(window, { key: 'Delete' });
            expect(outlineRows()).toHaveLength(3);

            // Typing those letters into a field is typing, not a command.
            const prompt = screen.getByLabelText('tests.question_prompt_label');
            fireEvent.keyDown(prompt, { key: 'n' });
            fireEvent.keyDown(prompt, { key: 'd' });
            fireEvent.keyDown(prompt, { key: 'Delete' });
            expect(outlineRows()).toHaveLength(3);
        });

        it('ignores N, D and ? once single-key shortcuts are off, keeping Delete and the shortcuts button', () => {
            mockUseApp2.settings = { ...mockSettings, characterKeyShortcuts: false };
            try {
                mockTests = [twoQuestionTest()];
                renderBuilder2('/tests/t1');

                fireEvent.keyDown(window, { key: 'n' });
                fireEvent.keyDown(window, { key: 'd' });
                fireEvent.keyDown(window, { key: '?' });
                expect(outlineRows()).toHaveLength(2);
                expect(screen.queryByTestId('shortcuts-list')).not.toBeInTheDocument();

                fireEvent.keyDown(window, { key: 'Delete' });
                expect(outlineRows()).toHaveLength(1);

                fireEvent.click(screen.getByTestId('builder_shortcuts'));
                expect(screen.getByTestId('shortcuts-list')).toBeInTheDocument();
                expect(screen.getByTestId('character-shortcuts-toggle')).not.toBeChecked();
            } finally {
                mockUseApp2.settings = mockSettings;
            }
        });

        it('reorders the open question without dragging', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');
            expect(outlineRows()[0]).toContain('Alpha question');

            fireEvent.keyDown(window, { key: 'ArrowDown', altKey: true, shiftKey: true });
            expect(outlineRows()[0]).toContain('Beta question');

            fireEvent.keyDown(window, { key: 'ArrowUp', altKey: true, shiftKey: true });
            expect(outlineRows()[0]).toContain('Alpha question');
        });

        it('jumps to a question or a settings tab with Ctrl+K', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');

            fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
            const input = screen.getByTestId('quick-jump-input');
            expect(screen.getByTestId('question-qb')).toBeInTheDocument();
            fireEvent.change(input, { target: { value: '2' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(promptValue()).toBe('Beta question');
            expect(document.activeElement).toBe(document.getElementById('question-heading-qb'));

            fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
            const settingsInput = screen.getByTestId('quick-jump-input');
            fireEvent.change(settingsInput, { target: { value: 'tests.settings_tab_delivery' } });
            fireEvent.keyDown(settingsInput, { key: 'Enter' });
            expect(screen.getByRole('tab', { name: 'tests.settings_tab_delivery' })).toHaveAttribute(
                'aria-selected',
                'true'
            );
        });

        it('lists every shortcut with ? and closes the overlay with Escape', async () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');

            fireEvent.keyDown(window, { key: '?' });
            expect(screen.getByTestId('shortcuts-list')).toHaveTextContent('Alt+↓');
            expect(screen.getByTestId('shortcuts-list')).toHaveTextContent('tests.shortcut_quick_jump');

            fireEvent.keyDown(document.body, { key: 'Escape' });
            await waitFor(() => expect(screen.queryByTestId('shortcuts-list')).not.toBeInTheDocument());
        });

        it('returns focus to the opener when Escape closes the settings drawer', () => {
            mockTests = [twoQuestionTest()];
            renderBuilder2('/tests/t1');

            const opener = screen.getByTestId('outline_settings');
            opener.focus();
            fireEvent.click(opener);
            expect(screen.getByRole('tab', { name: 'tests.settings_tab_basics' })).toBeInTheDocument();

            fireEvent.keyDown(document.body, { key: 'Escape' });
            expect(screen.queryByRole('tab', { name: 'tests.settings_tab_basics' })).not.toBeInTheDocument();
            expect(screen.getByTestId('outline_settings')).toHaveFocus();
        });
    });
});
