import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import QuestionEditor from '../QuestionEditor';
import type {
    TestQuestion,
    TestSection,
    LinkedStandard,
    LinkedCefrDescriptor,
    LinkedFrameworkDescriptor,
} from '../../../types';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
    ...(await vi.importActual<object>('react-router-dom')),
    useNavigate: () => mockNavigate,
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            if (opts && typeof opts === 'object' && 'number' in opts) return `${key} ${opts.number}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

/** Open the type picker from the editor's field and choose the card for `type`. */
function chooseType(type: string) {
    fireEvent.click(screen.getByLabelText('tests.question_type_label'));
    fireEvent.click(document.querySelector(`[data-question-type="${type}"]`) as HTMLElement);
}
// A type change that discards authored content asks first; the default here is "yes".
let confirmSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
});

vi.mock('../../../context/AppContext', () => ({
    useApp: () => ({ settings: mockSettings, addQuestionBankItem: mockAddQuestionBankItem }),
    useRoster: () => ({}),
    useStudents: () => ({}),
    useClasses: () => ({}),
    useGrading: () => ({}),
    useAuthoring: () => ({
        addQuestionBankItem: mockAddQuestionBankItem,
        rubrics: [{ id: 'r1', name: 'Email rubric' }],
    }),
    useAssessment: () => mockAssessment,
    useEssays: () => ({}),
    useFlashcards: () => ({}),
    useSettings: () => ({ settings: mockSettings }),
    usePlatform: () => ({}),
}));

// Replace TipTap-heavy editors with plain textareas (same pattern as StudentEssayPage.test.tsx /
// TestBuilderPage.test.tsx) — this file tests QuestionEditor's wiring, not the editors themselves.
vi.mock('../../Editor/EssayEditor', () => ({
    default: ({
        content,
        onChange,
        ariaLabelledBy,
    }: {
        content: string;
        onChange: (html: string) => void;
        ariaLabelledBy?: string;
    }) => (
        <textarea
            {...(ariaLabelledBy?.startsWith('question-prompt')
                ? { 'aria-label': 'tests.question_prompt_label' }
                : { 'aria-labelledby': ariaLabelledBy })}
            value={content}
            onChange={(e) => onChange(e.target.value)}
        />
    ),
}));
vi.mock('../ClozeGapEditor', () => ({
    default: ({
        value,
        onChange,
        allowDropdown,
        insertGapLabel,
        insertDropdownGapLabel,
    }: {
        value: string;
        onChange: (prompt: string) => void;
        allowDropdown: boolean;
        insertGapLabel: string;
        insertDropdownGapLabel: string;
    }) => (
        <div>
            <span>{insertGapLabel}</span>
            {allowDropdown && <span>{insertDropdownGapLabel}</span>}
            <textarea
                aria-label="tests.question_prompt_label"
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
        </div>
    ),
}));

vi.mock('../HotTextEditor', () => ({
    default: ({
        passage,
        correctIndices,
        onChange,
        insertFragmentLabel,
    }: {
        passage: string;
        correctIndices: number[];
        onChange: (passage: string, correctIndices: number[]) => void;
        insertFragmentLabel: string;
    }) => (
        <div>
            <span>{insertFragmentLabel}</span>
            <textarea
                aria-label="tests.hot_text_passage_label"
                value={passage}
                onChange={(e) => onChange(e.target.value, correctIndices)}
            />
        </div>
    ),
}));

vi.mock('../../Standards/StandardsPickerModal', () => ({
    default: ({ onSelect, onClose }: { onSelect: (std: LinkedStandard) => void; onClose: () => void }) => (
        <div data-testid="std-picker">
            <button
                onClick={() =>
                    onSelect({
                        guid: 'std-9',
                        description: 'New standard',
                        statementNotation: 'CC.9',
                        standardSetTitle: 'CCSS',
                        jurisdictionTitle: 'US',
                    })
                }
            >
                Pick std
            </button>
            <button onClick={onClose}>Close std</button>
        </div>
    ),
}));
vi.mock('../../CEFR/CefrPickerModal', () => ({
    default: ({
        onAdd,
        onRemove,
        onClose,
        onAddFramework,
        onRemoveFramework,
    }: {
        onAdd: (d: LinkedCefrDescriptor) => void;
        onRemove: (descriptorId: string) => void;
        onClose: () => void;
        onAddFramework: (d: LinkedFrameworkDescriptor) => void;
        onRemoveFramework: (descriptorId: string) => void;
    }) => (
        <div data-testid="cefr-picker">
            <button
                onClick={() =>
                    onAdd({
                        descriptorId: 'd9',
                        level: 'A2',
                        skill: 'reading',
                        descriptionEn: 'Can do things',
                        descriptionNl: '',
                    })
                }
            >
                Add CEFR
            </button>
            <button
                onClick={() =>
                    onAddFramework({
                        descriptorId: 'fd1',
                        framework: 'grammar',
                        categoryId: 'present-simple',
                        categoryLabelEn: 'Present Simple',
                        categoryLabelNl: 'Tegenwoordige tijd',
                        categoryColor: '#3b82f6',
                        descriptionEn: 'Framework item',
                        descriptionNl: '',
                        level: 'B1',
                    })
                }
            >
                Add framework
            </button>
            <button onClick={() => onRemoveFramework('fd1')}>Remove framework</button>
            <button onClick={() => onRemove('d9')}>Remove CEFR</button>
            <button onClick={onClose}>Close CEFR</button>
        </div>
    ),
}));
vi.mock('../HelpPopover', () => ({
    default: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

const { mockSettings, mockAddQuestionBankItem, mockShowToast, mockAssessment } = vi.hoisted(() => ({
    mockAssessment: {} as { studentTests?: { answers: { questionId: string; response: string }[] }[] },
    mockSettings: {} as Record<string, unknown>,
    mockAddQuestionBankItem: vi.fn(),
    mockShowToast: vi.fn(),
}));

vi.mock('../../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

const sections: TestSection[] = [];

function makeQuestion(overrides: Partial<TestQuestion> = {}): TestQuestion {
    return {
        id: 'q1',
        prompt: 'Sample question',
        type: 'multiple-choice',
        points: 1,
        options: [
            { id: 'a', text: 'Option A', isCorrect: true },
            { id: 'b', text: 'Option B', isCorrect: false },
        ],
        ...overrides,
    };
}

describe('QuestionEditor', () => {
    it('renders prompt field and type selector', () => {
        // Non-cloze prompts render as a TipTap rich-text editor (Phase 23.2); cloze/cloze-dropdown
        // keep the plain textarea since {{gap}} syntax lives directly in the prompt string.
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'cloze' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByDisplayValue('Sample question')).toBeInTheDocument();
        // select displays the translated key for the selected option
        expect(screen.getByText('tests.question_type_cloze')).toBeInTheDocument();
    });

    it('calls onRemove when remove button clicked', () => {
        const onRemove = vi.fn();
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={onRemove}
            />
        );
        fireEvent.click(screen.getByLabelText('tests.remove_question'));
        expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it('calls onChange when prompt text is updated', () => {
        const onChange = vi.fn();
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'cloze' })}
                index={0}
                sections={sections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        fireEvent.change(screen.getByDisplayValue('Sample question'), { target: { value: 'New prompt' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'New prompt' }));
    });

    it('renders multiple-choice options and add-option button', () => {
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByDisplayValue('Option A')).toBeInTheDocument();
        expect(screen.getByDisplayValue('Option B')).toBeInTheDocument();
        expect(screen.getByText('tests.add_option')).toBeInTheDocument();
    });

    it('renders true-false correct-answer buttons', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'true-false', correctBoolean: true })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByText('tests.true_false_correct_label')).toBeInTheDocument();
    });

    it('renders short-answer expected-answer field', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'short-answer', expectedAnswer: 'Paris' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByDisplayValue('Paris')).toBeInTheDocument();
    });

    it('renders matching pairs', () => {
        render(
            <QuestionEditor
                question={makeQuestion({
                    type: 'matching',
                    matchingPairs: [
                        { id: 'p1', left: 'Left 1', right: 'Right 1' },
                        { id: 'p2', left: 'Left 2', right: 'Right 2' },
                    ],
                })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByDisplayValue('Left 1')).toBeInTheDocument();
        expect(screen.getByDisplayValue('Right 1')).toBeInTheDocument();
    });

    it('renders ordering items', () => {
        render(
            <QuestionEditor
                question={makeQuestion({
                    type: 'ordering',
                    orderItems: [
                        { id: 'i1', text: 'Step one' },
                        { id: 'i2', text: 'Step two' },
                    ],
                })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByDisplayValue('Step one')).toBeInTheDocument();
        expect(screen.getByDisplayValue('Step two')).toBeInTheDocument();
    });

    it('renders categorize items', () => {
        const categories = [{ id: 'cat1', label: 'Animals' }];
        render(
            <QuestionEditor
                question={makeQuestion({
                    type: 'categorize',
                    categories,
                    categorizeItems: [{ id: 'ci1', text: 'Dog', categoryId: 'cat1' }],
                })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getAllByDisplayValue('Animals').length).toBeGreaterThan(0);
        expect(screen.getByDisplayValue('Dog')).toBeInTheDocument();
    });

    it('renders cloze prompt field', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'cloze', prompt: 'Fill in {{blank}}' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByDisplayValue('Fill in {{blank}}')).toBeInTheDocument();
    });

    it('renders open question type without options', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'open' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        // Open type has no option-specific elements
        expect(screen.queryByText('tests.add_option')).not.toBeInTheDocument();
    });

    it('renders section selector when sections are provided', () => {
        const withSections: TestSection[] = [{ id: 's1', title: 'Section One' }];
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={withSections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByText('Section One')).toBeInTheDocument();
    });

    it('changes question type through the type picker', () => {
        const onChange = vi.fn();
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        chooseType('true-false');
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ type: 'true-false' }));
    });

    it('keeps the question unchanged when discarding content is cancelled', () => {
        const onChange = vi.fn();
        confirmSpy.mockReturnValueOnce(false);
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        chooseType('true-false');
        expect(confirmSpy).toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('clears a stale linkedGrammarItemId when switching to a type without the grammar picker', () => {
        const onChange = vi.fn();
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'matching', linkedGrammarItemId: 'gr-past-simple-irregular' })}
                index={0}
                sections={sections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        chooseType('true-false');
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'true-false', linkedGrammarItemId: undefined })
        );
    });

    it('preserves linkedGrammarItemId when switching between two grammar-picker-supported types', () => {
        const onChange = vi.fn();
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'matching', linkedGrammarItemId: 'gr-past-simple-irregular' })}
                index={0}
                sections={sections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        chooseType('hot-text');
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'hot-text', linkedGrammarItemId: 'gr-past-simple-irregular' })
        );
    });

    it('opens CEFR picker modal when link-cefr button clicked', () => {
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        fireEvent.click(screen.getByText('tests.link_cefr'));
        expect(screen.getByTestId('cefr-picker')).toBeInTheDocument();
    });

    it('closes CEFR picker when onClose is called', () => {
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        fireEvent.click(screen.getByText('tests.link_cefr'));
        fireEvent.click(screen.getByText('Close CEFR'));
        expect(screen.queryByTestId('cefr-picker')).not.toBeInTheDocument();
    });

    it('removes a linked CEFR descriptor when remove button clicked', () => {
        const onChange = vi.fn();
        render(
            <QuestionEditor
                question={makeQuestion({
                    linkedCefrDescriptors: [
                        {
                            descriptorId: 'd1',
                            level: 'B1',
                            skill: 'reading',
                            descriptionEn: 'Can read texts',
                            descriptionNl: '',
                        },
                    ],
                })}
                index={0}
                sections={sections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        fireEvent.click(screen.getByLabelText('rubricBuilder.action_remove_descriptor'));
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ linkedCefrDescriptors: [] }));
    });

    it('closes the no-api-key standards dialog', () => {
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        fireEvent.click(screen.getByText('tests.link_standard'));
        // Dialog is shown
        expect(screen.getByText('tests.standards_api_key_required')).toBeInTheDocument();
        // Close via the close button
        fireEvent.click(screen.getByText('rubricBuilder.action_close'));
        expect(screen.queryByText('tests.standards_api_key_required')).not.toBeInTheDocument();
    });

    it('renders multiple-response with partial credit checkbox', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'multiple-response', partialCredit: true })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByText('tests.partial_credit_label')).toBeInTheDocument();
    });

    it('renders hot-text question with passage field', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'hot-text', hotTextPassage: '', hotTextCorrectIndices: [] })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByText('tests.hot_text_passage_label')).toBeInTheDocument();
        expect(screen.getByText('tests.hot_text_insert_fragment')).toBeInTheDocument();
        expect(screen.getByLabelText('tests.hot_text_passage_label')).toHaveValue('');
    });

    it('passes the hot-text passage and correct indices through to the editor and reports changes', () => {
        const onChange = vi.fn();
        render(
            <QuestionEditor
                question={makeQuestion({
                    type: 'hot-text',
                    hotTextPassage: 'Click [[this]] word',
                    hotTextCorrectIndices: [0],
                })}
                index={0}
                sections={sections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByLabelText('tests.hot_text_passage_label')).toHaveValue('Click [[this]] word');
        fireEvent.change(screen.getByLabelText('tests.hot_text_passage_label'), {
            target: { value: 'Click [[this]] [[word]]' },
        });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ hotTextPassage: 'Click [[this]] [[word]]', hotTextCorrectIndices: [0] })
        );
    });

    it('renders cloze-dropdown with insert-dropdown-gap button', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'cloze-dropdown', prompt: '' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByText('tests.cloze_insert_dropdown_gap')).toBeInTheDocument();
    });

    it('hides the "Generate gaps" toolbar for cloze-dropdown (generated gaps carry no distractors)', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'cloze-dropdown', prompt: '' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.queryByText('tests.cloze_generate_button')).not.toBeInTheDocument();
    });

    it('shows the "Generate gaps" toolbar for plain cloze', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'cloze', prompt: '' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        expect(screen.getByText('tests.cloze_generate_button')).toBeInTheDocument();
    });

    it('renders cloze with parsed gaps preview', () => {
        render(
            <QuestionEditor
                question={makeQuestion({ type: 'cloze', prompt: 'The {{sun}} is {{hot}}' })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        // gap preview should list alternatives
        expect(screen.getByText(/cloze_gap_preview/)).toBeInTheDocument();
    });

    it('renders link-standard and link-cefr buttons', () => {
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        expect(screen.getByText('tests.link_standard')).toBeInTheDocument();
        expect(screen.getByText('tests.link_cefr')).toBeInTheDocument();
    });

    it('shows no-api-key notice when standards button clicked without api key', () => {
        render(
            <QuestionEditor
                question={makeQuestion()}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        fireEvent.click(screen.getByText('tests.link_standard'));
        expect(screen.getByText('tests.standards_api_key_required')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.action_open_settings'));
        expect(mockNavigate).toHaveBeenCalledWith('/settings?tab=teaching#settings-standards');
    });

    it('renders linked standard badge', () => {
        render(
            <QuestionEditor
                question={makeQuestion({
                    linkedStandards: [
                        {
                            guid: 'std-1',
                            description: 'Standard one',
                            statementNotation: 'CC.1',
                            standardSetTitle: 'CCSS',
                            jurisdictionTitle: 'US',
                        },
                    ],
                })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        expect(screen.getByText('CC.1')).toBeInTheDocument();
        expect(screen.getByText('Standard one')).toBeInTheDocument();
    });

    it('renders linked CEFR descriptor badge', () => {
        render(
            <QuestionEditor
                question={makeQuestion({
                    linkedCefrDescriptors: [
                        {
                            descriptorId: 'd1',
                            level: 'B1',
                            skill: 'reading',
                            descriptionEn: 'Can read texts',
                            descriptionNl: '',
                        },
                    ],
                })}
                index={0}
                sections={sections}
                onChange={vi.fn()}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('tests.more_tags'));
        expect(screen.getByText('B1')).toBeInTheDocument();
        expect(screen.getByText('Can read texts')).toBeInTheDocument();
    });
});

/** Open one of the question's "More options" panels. */
function openMore(panel: 'media' | 'hint' | 'tags' | 'scoring' | 'tuning') {
    fireEvent.click(screen.getByText(`tests.more_${panel}`));
}

const noSections: TestSection[] = [];

function renderEditor(
    question: TestQuestion = makeQuestion(),
    onChange = vi.fn(),
    opts: { sections?: TestSection[] } = {}
) {
    render(
        <QuestionEditor
            question={question}
            index={0}
            sections={opts.sections ?? noSections}
            onChange={onChange}
            onRemove={vi.fn()}
        />
    );
    return onChange;
}

describe('QuestionEditor anonymous questionnaire', () => {
    const questionnaire = (anonymous: boolean) =>
        makeQuestion({
            id: 'rs',
            type: 'rating-scale',
            points: 0,
            ratingScale: {
                points: 5,
                anchors: { low: 'No', high: 'Yes' },
                statements: [{ id: 's', text: 'I enjoy it.' }],
                anonymous,
            },
        });

    it('keeps its type once a student has answered, and only then', () => {
        mockAssessment.studentTests = [{ answers: [{ questionId: 'rs', response: '{"ratings":{"s":4}}' }] }];
        renderEditor(questionnaire(true));
        expect(screen.getByLabelText('tests.question_type_label')).toBeDisabled();
        expect(screen.getByText('tests.rating_type_locked')).toBeInTheDocument();
        cleanup();
        renderEditor(questionnaire(false));
        expect(screen.getByLabelText('tests.question_type_label')).not.toBeDisabled();
        mockAssessment.studentTests = undefined;
    });
});

describe('QuestionEditor', () => {
    beforeEach(() => {
        // A type change that discards authored content asks first; these cases confirm it.
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        delete mockSettings.standardsApiKey;
        mockAddQuestionBankItem.mockClear();
        mockShowToast.mockClear();
    });

    it('falls through to the plain update for unhandled types when switching', () => {
        const onChange = renderEditor();
        chooseType('short-answer');
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ type: 'short-answer' }));
    });

    it('initializes default options when switching into a choice type from a bare type', () => {
        const onChange = renderEditor(makeQuestion({ type: 'open', options: undefined }));
        chooseType('multiple-choice');
        const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
        expect(updated.options).toHaveLength(2);
        expect(updated.options![0]).toMatchObject({ isCorrect: true });
    });

    it('preserves existing collections when re-selecting the same specialized type', () => {
        const cases: Array<[TestQuestion, (q: TestQuestion) => unknown]> = [
            [
                makeQuestion({
                    type: 'matching',
                    matchingPairs: [
                        { id: 'p1', left: 'L', right: 'R' },
                        { id: 'p2', left: 'L2', right: 'R2' },
                    ],
                }),
                (q) => q.matchingPairs?.length,
            ],
            [
                makeQuestion({
                    type: 'ordering',
                    orderItems: [
                        { id: 'i1', text: 'One' },
                        { id: 'i2', text: 'Two' },
                    ],
                }),
                (q) => q.orderItems?.length,
            ],
            [
                makeQuestion({
                    type: 'categorize',
                    categories: [
                        { id: 'c1', label: 'Cat A' },
                        { id: 'c2', label: 'Cat B' },
                    ],
                    categorizeItems: [{ id: 'ci1', text: 'Item', categoryId: 'c1' }],
                }),
                (q) => (q.categories?.length ?? 0) + (q.categorizeItems?.length ?? 0),
            ],
        ];
        for (const [question, pick] of cases) {
            const onChange = renderEditor(question);
            chooseType(question.type);
            const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
            expect(pick(updated)).toBeGreaterThan(0);
            cleanup();
        }
    });

    it('defaults the audio-response recording cap and clamps the input', () => {
        const onChange = renderEditor(makeQuestion({ type: 'audio-response' }));
        const input = screen.getByLabelText(/tests\.max_recording_seconds_label/);
        expect(input).toHaveValue(60);
        fireEvent.change(input, { target: { value: '120' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ maxRecordingSeconds: 120 }));
        fireEvent.change(input, { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ maxRecordingSeconds: 5 }));
    });

    it('renders the hot-text passage editor and reports edits and partial-credit toggling', () => {
        const onChange = renderEditor(makeQuestion({ type: 'hot-text', hotTextPassage: '[[first]] word' }));
        expect(screen.getByText('tests.hot_text_insert_fragment')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('tests.hot_text_passage_label'), {
            target: { value: 'A [[word]] here' },
        });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ hotTextPassage: 'A [[word]] here' }));
    });

    it('adds and removes ordering items', () => {
        const onChange = renderEditor(
            makeQuestion({
                type: 'ordering',
                orderItems: [
                    { id: 'i1', text: 'One' },
                    { id: 'i2', text: 'Two' },
                ],
            })
        );
        fireEvent.click(screen.getByText('tests.add_ordering_item'));
        expect((onChange.mock.calls.at(-1)![0] as TestQuestion).orderItems).toHaveLength(3);
        fireEvent.click(screen.getAllByLabelText('tests.remove_option')[1]);
        expect((onChange.mock.calls.at(-1)![0] as TestQuestion).orderItems).toHaveLength(1);
    });

    it('adds ordering items when none exist yet', () => {
        const onChange = renderEditor(makeQuestion({ type: 'ordering' }));
        fireEvent.click(screen.getByText('tests.add_ordering_item'));
        expect((onChange.mock.calls.at(-1)![0] as TestQuestion).orderItems).toHaveLength(1);
    });

    it('adds categories and reassigns items when a category is removed', () => {
        const onChange = renderEditor(
            makeQuestion({
                type: 'categorize',
                categories: [
                    { id: 'c1', label: 'Animals' },
                    { id: 'c2', label: 'Food' },
                ],
                categorizeItems: [
                    { id: 'ci1', text: 'Dog', categoryId: 'c1' },
                    { id: 'ci2', text: 'Bread', categoryId: 'c2' },
                ],
            })
        );
        fireEvent.click(screen.getByText('tests.add_category'));
        expect((onChange.mock.calls.at(-1)![0] as TestQuestion).categories).toHaveLength(3);
        fireEvent.click(screen.getAllByLabelText('tests.remove_option')[0]);
        const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
        expect(updated.categories).toHaveLength(1);
        expect(updated.categorizeItems![0].categoryId).toBe('c2');
        expect(updated.categorizeItems![1].categoryId).toBe('c2');
    });

    it('adds categorize items with an empty category list and falls back to empty category id', () => {
        const onChange = renderEditor(makeQuestion({ type: 'categorize', categories: [], categorizeItems: undefined }));
        fireEvent.click(screen.getByText('tests.add_categorize_item'));
        const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
        expect(updated.categorizeItems).toHaveLength(1);
        expect(updated.categorizeItems![0].categoryId).toBe('');
    });

    it('edits and removes categorize items and disables removal for a single item', () => {
        const onChange = renderEditor(
            makeQuestion({
                type: 'categorize',
                categories: [
                    { id: 'c1', label: 'Animals' },
                    { id: 'c2', label: 'Food' },
                ],
                categorizeItems: [
                    { id: 'ci1', text: 'Dog', categoryId: 'c1' },
                    { id: 'ci2', text: 'Bread', categoryId: 'c2' },
                ],
            })
        );
        fireEvent.change(screen.getAllByLabelText('tests.categorize_item_placeholder')[0], {
            target: { value: 'Cat' },
        });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                categorizeItems: [
                    expect.objectContaining({ id: 'ci1', text: 'Cat' }),
                    expect.objectContaining({ id: 'ci2' }),
                ],
            })
        );
        fireEvent.change(screen.getAllByLabelText('tests.categorize_item_category_label')[1], {
            target: { value: 'c1' },
        });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                categorizeItems: [
                    expect.objectContaining({ id: 'ci1' }),
                    expect.objectContaining({ id: 'ci2', categoryId: 'c1' }),
                ],
            })
        );
        fireEvent.click(screen.getAllByLabelText('tests.remove_option')[2]);
        expect((onChange.mock.calls.at(-1)![0] as TestQuestion).categorizeItems).toHaveLength(1);
    });

    it('disables categorize-item removal when only one item exists', () => {
        renderEditor(
            makeQuestion({
                type: 'categorize',
                categories: [{ id: 'c1', label: 'Animals' }],
                categorizeItems: [{ id: 'ci1', text: 'Dog', categoryId: 'c1' }],
            })
        );
        const removeBtns = screen.getAllByLabelText('tests.remove_option');
        expect(removeBtns[0]).toBeDisabled();
        expect(removeBtns[1]).toBeDisabled();
    });

    it('renders a dash for empty category labels', () => {
        renderEditor(
            makeQuestion({
                type: 'categorize',
                categories: [{ id: 'c1', label: '' }],
                categorizeItems: [{ id: 'ci1', text: 'Dog', categoryId: 'c1' }],
            })
        );
        expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    });

    it('renders categorize without collections and adds categories from scratch', () => {
        const onChange = renderEditor(makeQuestion({ type: 'categorize' }));
        expect(screen.getByText('tests.categorize_categories_label')).toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.add_category'));
        expect((onChange.mock.calls.at(-1)![0] as TestQuestion).categories).toHaveLength(1);
    });

    it('renders the item category select when no categories exist yet', () => {
        renderEditor(
            makeQuestion({
                type: 'categorize',
                categorizeItems: [{ id: 'ci1', text: 'Dog', categoryId: 'ghost' }],
            })
        );
        expect(screen.getByLabelText('tests.categorize_item_category_label')).toBeInTheDocument();
    });

    it('toggles partial credit for matching questions', () => {
        const onChange = renderEditor(
            makeQuestion({
                type: 'matching',
                matchingPairs: [
                    { id: 'p1', left: '', right: '' },
                    { id: 'p2', left: '', right: '' },
                ],
            })
        );
        fireEvent.click(screen.getByText('tests.partial_credit_label'));
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ partialCredit: false }));
    });

    it('toggles partial credit for cloze questions', () => {
        const onChange = renderEditor(makeQuestion({ type: 'cloze', prompt: 'x {{a}}' }));
        fireEvent.click(screen.getByText('tests.partial_credit_label'));
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ partialCredit: false }));
    });

    it('links a standard through the picker and closes it', () => {
        mockSettings.standardsApiKey = 'api-key';
        const onChange = renderEditor();
        openMore('tags');
        fireEvent.click(screen.getByText('tests.link_standard'));
        expect(screen.getByTestId('std-picker')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Pick std'));
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ linkedStandards: [expect.objectContaining({ guid: 'std-9' })] })
        );
        expect(screen.queryByTestId('std-picker')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('tests.link_standard'));
        fireEvent.click(screen.getByText('Close std'));
        expect(screen.queryByTestId('std-picker')).not.toBeInTheDocument();
    });

    it('closes the no-api-key dialog via Escape and the header close button', () => {
        renderEditor();
        openMore('tags');
        fireEvent.click(screen.getByText('tests.link_standard'));
        expect(screen.getByText('tests.standards_api_key_required')).toBeInTheDocument();
        // The dialog is the shared Radix-backed Modal, so Escape closes it.
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText('tests.standards_api_key_required')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('tests.link_standard'));
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByText('tests.standards_api_key_required')).not.toBeInTheDocument();
    });

    it('adds a CEFR descriptor through the picker', () => {
        const onChange = renderEditor();
        openMore('tags');
        fireEvent.click(screen.getByText('tests.link_cefr'));
        expect(screen.getByTestId('cefr-picker')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Add CEFR'));
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ linkedCefrDescriptors: [expect.objectContaining({ descriptorId: 'd9' })] })
        );
    });

    it('adds and removes a framework descriptor through the picker, deriving linkedGrammarItemId for grammar links', () => {
        let question = makeQuestion();
        const onChange = vi.fn((next: TestQuestion) => {
            question = next;
        });
        const { rerender } = render(
            <QuestionEditor
                question={question}
                index={0}
                sections={noSections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        openMore('tags');
        fireEvent.click(screen.getByText('tests.link_cefr'));
        fireEvent.click(screen.getByText('Add framework'));
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                frameworkDescriptors: [expect.objectContaining({ descriptorId: 'fd1' })],
                linkedGrammarItemId: 'fd1',
            })
        );

        rerender(
            <QuestionEditor
                question={question}
                index={0}
                sections={noSections}
                onChange={onChange}
                onRemove={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('Remove framework'));
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ frameworkDescriptors: [], linkedGrammarItemId: undefined })
        );
    });

    it('renders a framework descriptor chip and removes it inline', () => {
        const onChange = renderEditor(
            makeQuestion({
                frameworkDescriptors: [
                    {
                        descriptorId: 'fd1',
                        framework: 'grammar',
                        categoryId: 'present-simple',
                        categoryLabelEn: 'Present Simple',
                        categoryLabelNl: 'Tegenwoordige tijd',
                        categoryColor: '#3b82f6',
                        descriptionEn: 'Framework item',
                        descriptionNl: '',
                        level: 'B1',
                    },
                ],
            })
        );
        openMore('tags');
        expect(screen.getByText('Framework item')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('rubricBuilder.action_remove_descriptor'));
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ frameworkDescriptors: [], linkedGrammarItemId: undefined })
        );
    });

    it('derives a legacy linkedGrammarItemId into a displayed chip without writing on mount', () => {
        const onChange = renderEditor(
            makeQuestion({ type: 'matching', linkedGrammarItemId: 'gr-past-simple-irregular' })
        );
        // Merely viewing a legacy question must not call onChange — that would spuriously flag the
        // test builder's unsaved-changes guard on a load that made no real edit.
        expect(onChange).not.toHaveBeenCalled();
        openMore('tags');
        expect(screen.getByText('Irregular verbs')).toBeInTheDocument();
    });

    it('persists the migrated grammar chip once the user actually removes it', () => {
        const onChange = renderEditor(
            makeQuestion({ type: 'matching', linkedGrammarItemId: 'gr-past-simple-irregular' })
        );
        openMore('tags');
        fireEvent.click(screen.getByLabelText('rubricBuilder.action_remove_descriptor'));
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ frameworkDescriptors: [], linkedGrammarItemId: undefined })
        );
    });

    it('opens one more-options panel at a time and closes it again', () => {
        renderEditor();
        expect(screen.queryByLabelText(/tests\.question_image_label/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.more_media'));
        expect(screen.getByLabelText(/tests\.question_image_label/)).toBeInTheDocument();

        // Opening another chip replaces the panel rather than stacking a second one.
        fireEvent.click(screen.getByText('tests.more_hint'));
        expect(screen.getByLabelText(/tests\.question_hint_label/)).toBeInTheDocument();
        expect(screen.queryByLabelText(/tests\.question_image_label/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('tests.more_hint'));
        expect(screen.queryByLabelText(/tests\.question_hint_label/)).not.toBeInTheDocument();
    });

    it('removes an attachment via its inline chip button', () => {
        const onChange = renderEditor(makeQuestion({ imageUrl: 'https://img.example/x.png' }));
        fireEvent.click(screen.getByLabelText('tests.remove_attachment'));
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: undefined }));
    });

    it('updates the prompt through the rich editor for non-cloze types', () => {
        const onChange = renderEditor();
        fireEvent.change(screen.getByDisplayValue('Sample question'), { target: { value: 'New prompt' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'New prompt' }));
    });

    it('handles question image error and load events', () => {
        renderEditor(makeQuestion({ imageUrl: 'https://img.example/x.png' }));
        openMore('media');
        const img = screen.getByAltText('tests.question_image_preview_alt');
        fireEvent.error(img);
        expect(img.style.display).toBe('none');
        fireEvent.load(img);
        expect(img.style.display).toBe('');
    });

    it('expands, fills, and collapses option image fields', () => {
        const onChange = renderEditor();
        openMore('media');
        fireEvent.click(screen.getAllByLabelText('tests.option_image_label')[0]);
        const urlInputs = document.querySelectorAll('input[type="url"]');
        expect(urlInputs.length).toBe(3); // expanded option image + question image + question audio
        const optionImageInput = document.querySelector(
            'input[type="url"][aria-label="tests.option_image_label"]'
        ) as HTMLInputElement;
        fireEvent.change(optionImageInput, { target: { value: 'https://img.example/opt.png' } });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                options: [
                    expect.objectContaining({ id: 'a', imageUrl: 'https://img.example/opt.png' }),
                    expect.objectContaining({ id: 'b' }),
                ],
            })
        );
        fireEvent.click(screen.getAllByLabelText('tests.option_image_label')[0]);
        expect(document.querySelectorAll('input[type="url"]').length).toBe(2);
    });

    it('clears an option image url back to undefined', () => {
        const onChange = renderEditor(
            makeQuestion({
                options: [
                    { id: 'a', text: 'A', isCorrect: true, imageUrl: 'https://img.example/opt.png' },
                    { id: 'b', text: 'B', isCorrect: false },
                ],
            })
        );
        openMore('media');
        const optionImageInput = document.querySelector(
            'input[type="url"][aria-label="tests.option_image_label"]'
        ) as HTMLInputElement;
        fireEvent.change(optionImageInput, { target: { value: '' } });
        const cleared = onChange.mock.calls.at(-1)![0] as TestQuestion;
        expect(cleared.options![0].imageUrl).toBeUndefined();
    });

    it('renders the option image preview and handles its error/load events', () => {
        renderEditor(
            makeQuestion({
                options: [
                    { id: 'a', text: 'A', isCorrect: true, imageUrl: 'https://img.example/opt.png' },
                    { id: 'b', text: 'B', isCorrect: false },
                ],
            })
        );
        const preview = screen.getByAltText('tests.question_image_preview_alt');
        fireEvent.error(preview);
        expect(preview.style.display).toBe('none');
        fireEvent.load(preview);
        expect(preview.style.display).toBe('');
    });

    it('clears common fields back to undefined and coerces empty points to zero', () => {
        const withSections: TestSection[] = [{ id: 's1', title: 'Section One' }];
        const onChange = renderEditor(
            makeQuestion({
                imageUrl: 'https://img.example/x.png',
                audioUrl: 'https://audio.example/x.mp3',
                hint: 'A hint',
                explanation: 'Why',
                sectionId: 's1',
            }),
            vi.fn(),
            { sections: withSections }
        );
        openMore('media');
        fireEvent.change(screen.getByLabelText(/tests\.question_image_label/), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: undefined }));
        fireEvent.change(screen.getByLabelText(/tests\.question_audio_label/), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ audioUrl: undefined }));
        openMore('hint');
        fireEvent.change(screen.getByLabelText(/tests\.question_hint_label/), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ hint: undefined }));
        fireEvent.change(screen.getByLabelText(/tests\.question_explanation_label/), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ explanation: undefined }));
        fireEvent.change(screen.getByLabelText('tests.question_section_label'), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ sectionId: undefined }));
        fireEvent.change(screen.getByLabelText('tests.question_points_label'), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ points: 0 }));
    });

    it('renders the question image and audio previews', () => {
        renderEditor(makeQuestion({ imageUrl: 'https://img.example/x.png', audioUrl: 'https://audio.example/x.mp3' }));
        openMore('media');
        expect(screen.getByAltText('tests.question_image_preview_alt')).toBeInTheDocument();
        expect(screen.getByLabelText('tests.question_audio_preview_alt')).toBeInTheDocument();
    });

    it('renders the cloze gap preview with alternatives', () => {
        renderEditor(makeQuestion({ type: 'cloze', prompt: 'X {{a|b}}' }));
        expect(screen.getByText(/cloze_gap_preview/)).toBeInTheDocument();
    });

    it('sets the true-false boolean to true and renders both styles', () => {
        const onChange = renderEditor(makeQuestion({ type: 'true-false', correctBoolean: false }));
        fireEvent.click(screen.getByText('tests.true_false_true'));
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ correctBoolean: true }));
    });

    it('edits the matching right column', () => {
        const onChange = renderEditor(
            makeQuestion({
                type: 'matching',
                matchingPairs: [
                    { id: 'p1', left: 'L1', right: 'R1' },
                    { id: 'p2', left: 'L2', right: 'R2' },
                ],
            })
        );
        fireEvent.change(screen.getAllByLabelText('tests.matching_right_placeholder')[1], {
            target: { value: 'Updated' },
        });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                matchingPairs: [
                    expect.objectContaining({ id: 'p1' }),
                    expect.objectContaining({ id: 'p2', right: 'Updated' }),
                ],
            })
        );
    });

    it('disables matching-pair removal when only one pair exists', () => {
        renderEditor(
            makeQuestion({
                type: 'matching',
                matchingPairs: [{ id: 'p1', left: 'L', right: 'R' }],
            })
        );
        expect(screen.getByLabelText('tests.remove_option')).toBeDisabled();
    });

    it('renders ordering and matching with missing collections without crashing', () => {
        renderEditor(makeQuestion({ type: 'ordering' }));
        expect(screen.getByText('tests.ordering_items_label')).toBeInTheDocument();
        renderEditor(makeQuestion({ type: 'matching' }));
        expect(screen.getByText('tests.matching_pairs_label')).toBeInTheDocument();
    });

    it('adds matching pairs when none exist yet', () => {
        const onChange = renderEditor(makeQuestion({ type: 'matching' }));
        fireEvent.click(screen.getByText('tests.add_matching_pair'));
        expect((onChange.mock.calls.at(-1)![0] as TestQuestion).matchingPairs).toHaveLength(1);
    });

    it('renders multiple-response without options and falls back to the partial-credit default', () => {
        const onChange = renderEditor(makeQuestion({ type: 'multiple-response', options: undefined }));
        fireEvent.click(screen.getByText('tests.add_option'));
        const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
        expect(updated.options).toHaveLength(1);
        expect(updated.options![0]).toMatchObject({ isCorrect: false });
    });

    it('disables option removal when only one option remains', () => {
        renderEditor(
            makeQuestion({
                options: [{ id: 'a', text: 'Only', isCorrect: true }],
            })
        );
        expect(screen.getByLabelText('tests.remove_option')).toBeDisabled();
    });

    it('clears the short-answer expected answers back to undefined', () => {
        const onChange = renderEditor(makeQuestion({ type: 'short-answer', expectedAnswers: ['Paris', 'Roma'] }));
        expect(screen.getByDisplayValue('Paris | Roma')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText(/tests\.expected_answer_label/), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ expectedAnswers: undefined, expectedAnswer: undefined })
        );
    });

    it('clears numeric value and tolerance back to undefined', () => {
        const onChange = renderEditor(makeQuestion({ type: 'numeric', expectedNumericValue: 42, numericTolerance: 1 }));
        fireEvent.change(screen.getByLabelText('tests.numeric_expected_value_label'), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ expectedNumericValue: undefined }));
        fireEvent.change(screen.getByLabelText(/tests\.numeric_tolerance_label/), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ numericTolerance: undefined }));
    });

    it('updates and clears the elo rating input', () => {
        const withLevel: TestSection[] = [{ id: 's1', title: 'Section', cefrLevel: 'B1' }];
        const onChange = renderEditor(makeQuestion({ sectionId: 's1', eloRating: 900 }), vi.fn(), {
            sections: withLevel,
        });
        openMore('scoring');
        fireEvent.change(screen.getByLabelText(/tests\.elo_rating_label/), { target: { value: '950' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ eloRating: 950 }));
        fireEvent.change(screen.getByLabelText(/tests\.elo_rating_label/), { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ eloRating: undefined }));
    });

    it('falls back to the guid when a standard has no statement notation', () => {
        renderEditor(
            makeQuestion({
                linkedStandards: [
                    {
                        guid: 'std-raw',
                        description: 'Raw standard',
                        standardSetTitle: 'CCSS',
                        jurisdictionTitle: 'US',
                    },
                ],
            })
        );
        openMore('tags');
        expect(screen.getByText('std-raw')).toBeInTheDocument();
    });

    it('removes a non-correct option without reassigning correctness', () => {
        const onChange = renderEditor();
        fireEvent.click(screen.getAllByLabelText('tests.remove_option')[1]);
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                options: [expect.objectContaining({ id: 'a', isCorrect: true })],
            })
        );
    });
});

describe('QuestionEditor', () => {
    function renderEditor(question: TestQuestion = makeQuestion(), onChange = vi.fn(), onRemove = vi.fn()) {
        const view = render(
            <QuestionEditor question={question} index={0} sections={sections} onChange={onChange} onRemove={onRemove} />
        );
        return { onChange, view };
    }

    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('multiple-choice options', () => {
        it('marks a different option as the single correct one', () => {
            const { onChange } = renderEditor();
            const markButtons = screen.getAllByLabelText(/tests.mark_correct_option/);
            fireEvent.click(markButtons[1]);
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({
                    options: [
                        expect.objectContaining({ id: 'a', isCorrect: false }),
                        expect.objectContaining({ id: 'b', isCorrect: true }),
                    ],
                })
            );
        });

        it('edits an option text and adds a new option', () => {
            const { onChange } = renderEditor();
            fireEvent.change(screen.getAllByLabelText('tests.option_text_label')[1], {
                target: { value: 'Renamed B' },
            });
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({
                    options: [
                        expect.objectContaining({ id: 'a', text: 'Option A' }),
                        expect.objectContaining({ id: 'b', text: 'Renamed B' }),
                    ],
                })
            );

            fireEvent.click(screen.getByText('tests.add_option'));
            const lastCall = onChange.mock.calls.at(-1)![0] as TestQuestion;
            expect(lastCall.options!).toHaveLength(3);
            expect(lastCall.options![2]).toEqual(expect.objectContaining({ text: '', isCorrect: false }));
        });

        it('reassigns the first remaining option as correct when the correct one is removed', () => {
            const { onChange } = renderEditor();
            fireEvent.click(screen.getAllByLabelText('tests.remove_option')[0]);
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({
                    options: [expect.objectContaining({ id: 'b', isCorrect: true })],
                })
            );
        });

        it('disables removal when only one option remains', () => {
            renderEditor(makeQuestion({ options: [{ id: 'a', text: 'Only', isCorrect: true }] }));
            expect(screen.getByLabelText('tests.remove_option')).toBeDisabled();
        });
    });

    describe('multiple-response', () => {
        it('toggles each option independently and the partial-credit flag', () => {
            const { onChange } = renderEditor(makeQuestion({ type: 'multiple-response', partialCredit: true }));
            fireEvent.click(screen.getAllByLabelText(/tests.mark_correct_option/)[1]);
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({
                    options: [
                        expect.objectContaining({ id: 'a', isCorrect: true }),
                        expect.objectContaining({ id: 'b', isCorrect: true }),
                    ],
                })
            );

            const partialCredit = screen
                .getByText('tests.partial_credit_label')
                .closest('label')!
                .querySelector('input')!;
            fireEvent.click(partialCredit);
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ partialCredit: false }));
        });
    });

    describe('type switching', () => {
        it('initializes defaults when switching to each specialized type', () => {
            // hot-text defaults to '' and numeric sets no default — only types that
            // initialize real defaults belong here.
            const cases: Array<[TestQuestion['type'], (q: TestQuestion) => unknown]> = [
                ['true-false', (q) => q.correctBoolean],
                ['matching', (q) => (q.matchingPairs ?? []).length],
                ['ordering', (q) => (q.orderItems ?? []).length],
                ['categorize', (q) => (q.categories ?? []).length],
                ['matrix', (q) => (q.matrixRows ?? []).length && (q.matrixColumns ?? []).length],
                ['audio-response', (q) => q.maxRecordingSeconds],
            ];
            for (const [type, pick] of cases) {
                const { onChange, view } = renderEditor(makeQuestion({ type: 'open' }));
                chooseType(type);
                const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
                expect(pick(updated)).toBeTruthy();
                view.unmount();
            }
        });

        it('preserves existing options when switching between choice types', () => {
            const { onChange } = renderEditor();
            chooseType('multiple-response');
            const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
            expect(updated.options).toHaveLength(2);
            expect(updated.type).toBe('multiple-response');
        });

        it('keeps one correct option when a multiple-response question becomes multiple-choice', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    type: 'multiple-response',
                    options: [
                        { id: 'a', text: 'Option A', isCorrect: false },
                        { id: 'b', text: 'Option B', isCorrect: true },
                        { id: 'c', text: 'Option C', isCorrect: true },
                    ],
                })
            );
            chooseType('multiple-choice');
            const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
            expect(updated.options?.map((option) => option.isCorrect)).toEqual([false, true, false]);
        });

        it('leaves every correct option marked when switching to multiple-response', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    options: [
                        { id: 'a', text: 'Option A', isCorrect: true },
                        { id: 'b', text: 'Option B', isCorrect: false },
                    ],
                })
            );
            chooseType('multiple-response');
            const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
            expect(updated.options?.map((option) => option.isCorrect)).toEqual([true, false]);
        });
    });

    describe('key word transformation and word formation', () => {
        it('edits the key word and parses accepted answers with // chunks', () => {
            const { onChange } = renderEditor(makeQuestion({ type: 'key-word-transformation' }));
            fireEvent.change(screen.getByLabelText(/tests\.kwt_key_word_label/), { target: { value: 'for' } });
            expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ keyWord: 'for' }));
            fireEvent.click(screen.getByRole('button', { name: 'tests.edit_as_text' }));
            fireEvent.change(screen.getByLabelText('tests.kwt_answers_label'), {
                target: { value: 'have worked // for years | have been // for years' },
            });
            expect(onChange).toHaveBeenLastCalledWith(
                expect.objectContaining({ expectedAnswers: ['have worked // for years', 'have been // for years'] })
            );
        });

        it('keeps max at or above min when min is raised, and keeps a typed | separator', () => {
            const { onChange } = renderEditor(
                makeQuestion({ type: 'key-word-transformation', answerWordLimit: { min: 2, max: 5 } })
            );
            fireEvent.change(screen.getByLabelText('tests.kwt_word_limit_min'), { target: { value: '7' } });
            expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ answerWordLimit: { min: 7, max: 7 } }));
            fireEvent.click(screen.getByRole('button', { name: 'tests.edit_as_text' }));
            const answers = screen.getByLabelText('tests.kwt_answers_label') as HTMLInputElement;
            fireEvent.change(answers, { target: { value: 'a // b | ' } });
            expect(answers.value).toBe('a // b | ');
        });

        it('suggests derived forms for a gap stem and adds the pick as the gap answer', () => {
            const { onChange } = renderEditor(
                makeQuestion({ type: 'cloze', prompt: 'Her {{}}(HAPPY) showed.', wordFormation: true })
            );
            fireEvent.click(screen.getByText('tests.derived_forms_button'));
            fireEvent.click(screen.getByRole('button', { name: 'happiness' }));
            expect(onChange).toHaveBeenLastCalledWith(
                expect.objectContaining({ prompt: 'Her {{happiness}}(HAPPY) showed.' })
            );
        });
    });

    describe('option feedback field', () => {
        it('lets the toggle close a populated field without losing its text, then reopen it', () => {
            const question = makeQuestion({
                options: [
                    { id: 'a', text: 'Option A', isCorrect: true, feedback: 'Because.' },
                    { id: 'b', text: 'Option B', isCorrect: false },
                ],
            });
            const { onChange } = renderEditor(question);
            expect(screen.getAllByRole('textbox', { name: 'tests.option_feedback_label' })).toHaveLength(1);
            const [firstToggle] = screen.getAllByRole('button', { name: 'tests.option_feedback_label' });
            fireEvent.click(firstToggle);
            expect(screen.queryByRole('textbox', { name: 'tests.option_feedback_label' })).toBeNull();
            expect(onChange).not.toHaveBeenCalled();
            fireEvent.click(firstToggle);
            expect(screen.getByRole('textbox', { name: 'tests.option_feedback_label' })).toHaveValue('Because.');
        });
    });

    describe('cloze points line', () => {
        const pointsLine = () => screen.getByTestId('cloze-points-per-gap').textContent;

        it('says each gap is worth the same, lists unequal weights, and explains all-or-nothing', () => {
            const equal = renderEditor(makeQuestion({ type: 'cloze', prompt: 'A {{one}} and {{two}}.', points: 4 }));
            expect(pointsLine()).toBe('tests.cloze_points_per_gap');
            equal.view.unmount();

            const weighted = renderEditor(
                makeQuestion({ type: 'cloze', prompt: 'A {{one}} and {{two}}.', points: 4, gapWeights: [3, 1] })
            );
            expect(pointsLine()).toBe('tests.cloze_points_by_weight');
            weighted.view.unmount();

            renderEditor(
                makeQuestion({
                    type: 'cloze',
                    prompt: 'A {{one}} and {{two}}.',
                    points: 4,
                    gapWeights: [3, 1],
                    partialCredit: false,
                })
            );
            expect(pointsLine()).toBe('tests.cloze_points_all_or_nothing');
        });
    });

    describe('cloze gap weights', () => {
        it('drops the weights when an edit changes the gap count and keeps them otherwise', () => {
            const { onChange } = renderEditor(
                makeQuestion({ type: 'cloze', prompt: 'A {{one}} and {{two}}.', gapWeights: [3, 1] })
            );
            const prompt = screen.getAllByLabelText('tests.question_prompt_label')[0];
            fireEvent.change(prompt, { target: { value: 'A {{one}} and {{two}} and {{three}}.' } });
            expect(onChange.mock.calls.at(-1)?.[0]).not.toHaveProperty('gapWeights');
            fireEvent.change(prompt, { target: { value: 'An {{one}} and {{two}}.' } });
            expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ gapWeights: [3, 1] }));
        });
    });

    describe('rubric-scored tasks', () => {
        it('offers a rubric on open and audio-response questions only', () => {
            const { onChange, view } = renderEditor(makeQuestion({ type: 'open' }));
            fireEvent.change(screen.getByLabelText('tests.question_rubric_label'), { target: { value: 'r1' } });
            expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ rubricId: 'r1' }));
            fireEvent.change(screen.getByLabelText('tests.question_rubric_label'), { target: { value: '' } });
            expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ rubricId: undefined }));
            view.unmount();

            renderEditor(makeQuestion({ type: 'short-answer' }));
            expect(screen.queryByLabelText('tests.question_rubric_label')).toBeNull();
        });
    });

    describe('true-false', () => {
        it('sets the correct boolean via the True/False buttons', () => {
            const { onChange } = renderEditor(makeQuestion({ type: 'true-false', correctBoolean: true }));
            fireEvent.click(screen.getByText('tests.true_false_false'));
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ correctBoolean: false }));
        });
    });

    describe('pasting a list', () => {
        const paste = (el: HTMLElement, text: string) =>
            fireEvent.paste(el, { clipboardData: { getData: () => text } });

        it('turns a pasted multi-line list into one option per line', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    type: 'multiple-choice',
                    options: [
                        { id: 'o1', text: '', isCorrect: true },
                        { id: 'o2', text: '', isCorrect: false },
                    ],
                })
            );
            paste(screen.getAllByLabelText('tests.option_text_label')[0], 'A. went\nB. goes\nC. has gone');
            const { options } = onChange.mock.calls.at(-1)![0] as TestQuestion;
            expect(options!.map((o) => [o.text, o.isCorrect])).toEqual([
                ['went', true],
                ['goes', false],
                ['has gone', false],
            ]);
        });

        it('leaves a single-line paste to the browser and spreads ordering items', () => {
            const { onChange } = renderEditor(
                makeQuestion({ type: 'ordering', orderItems: [{ id: 'i1', text: 'first' }] })
            );
            const [input] = screen.getAllByLabelText('tests.ordering_item_placeholder');
            paste(input, 'just one line');
            expect(onChange).not.toHaveBeenCalled();
            paste(input, '1) second\n2) third');
            expect((onChange.mock.calls.at(-1)![0] as TestQuestion).orderItems!.map((i) => i.text)).toEqual([
                'first',
                'second',
                'third',
            ]);
        });

        it('turns pasted "word – definition" lines into matching pairs', () => {
            const { onChange } = renderEditor(
                makeQuestion({ type: 'matching', matchingPairs: [{ id: 'p1', left: '', right: '' }] })
            );
            paste(screen.getAllByLabelText('tests.matching_right_placeholder')[0], 'big – large\nfast\tquick');
            expect(
                (onChange.mock.calls.at(-1)![0] as TestQuestion).matchingPairs!.map((p) => [p.left, p.right])
            ).toEqual([
                ['big', 'large'],
                ['fast', 'quick'],
            ]);
        });

        it('collapses to a one-line summary and flags an incomplete question', () => {
            const onToggleCollapsed = vi.fn();
            render(
                <QuestionEditor
                    question={makeQuestion({ type: 'short-answer', prompt: '<p>Capital of France?</p>', points: 2 })}
                    index={0}
                    sections={sections}
                    onChange={vi.fn()}
                    onRemove={vi.fn()}
                    collapsed
                    onToggleCollapsed={onToggleCollapsed}
                    issues={['no_model_answer']}
                />
            );
            expect(screen.queryByLabelText('tests.question_type_label')).toBeNull();
            expect(screen.getByText(/Capital of France\?/)).toBeInTheDocument();
            expect(screen.getByText('tests.question_incomplete')).toBeInTheDocument();
            const toggle = screen.getByRole('button', { name: /tests.expand_question/ });
            expect(toggle).toHaveAttribute('aria-expanded', 'false');
            fireEvent.click(toggle);
            expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
        });

        it('shows a duplicate button only when the builder offers one', () => {
            const onDuplicate = vi.fn();
            const { view } = renderEditor();
            expect(screen.queryByRole('button', { name: 'tests.duplicate_question' })).toBeNull();
            view.rerender(
                <QuestionEditor
                    question={makeQuestion()}
                    index={0}
                    sections={sections}
                    onChange={vi.fn()}
                    onRemove={vi.fn()}
                    onDuplicate={onDuplicate}
                />
            );
            fireEvent.click(screen.getByRole('button', { name: 'tests.duplicate_question' }));
            expect(onDuplicate).toHaveBeenCalledTimes(1);
        });
    });

    describe('short-answer and numeric', () => {
        it('parses pipe-separated expected answers', () => {
            const { onChange } = renderEditor(makeQuestion({ type: 'short-answer' }));
            fireEvent.change(screen.getByLabelText(/tests\.expected_answer_label/), {
                target: { value: 'Paris |  paris ' },
            });
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({ expectedAnswers: ['Paris', 'paris'], expectedAnswer: undefined })
            );
        });

        it('keeps spaces while typing a sentence as the expected answer', () => {
            const { onChange } = renderEditor(makeQuestion({ type: 'short-answer' }));
            const input = screen.getByLabelText(/tests\.expected_answer_label/) as HTMLInputElement;
            fireEvent.change(input, { target: { value: 'She has ' } });
            expect(input.value).toBe('She has ');
            fireEvent.change(input, { target: { value: 'She has lived here' } });
            expect(onChange).toHaveBeenLastCalledWith(
                expect.objectContaining({ expectedAnswers: ['She has lived here'] })
            );
        });

        it('updates the numeric value and tolerance', () => {
            const { onChange } = renderEditor(makeQuestion({ type: 'numeric' }));
            fireEvent.change(screen.getByLabelText(/tests\.numeric_expected_value_label/), {
                target: { value: '3.14' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ expectedNumericValue: 3.14 }));

            fireEvent.change(screen.getByLabelText(/tests\.numeric_tolerance_label/), {
                target: { value: '0.5' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ numericTolerance: 0.5 }));
        });

        it('clamps the audio-response recording limit to at least 5 seconds', () => {
            const { onChange } = renderEditor(makeQuestion({ type: 'audio-response', maxRecordingSeconds: 60 }));
            fireEvent.change(screen.getByLabelText('tests.max_recording_seconds_label'), {
                target: { value: '2' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ maxRecordingSeconds: 5 }));
        });
    });

    describe('matching, ordering, categorize', () => {
        it('edits, adds, and removes matching pairs', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    type: 'matching',
                    matchingPairs: [
                        { id: 'p1', left: '', right: '' },
                        { id: 'p2', left: '', right: '' },
                    ],
                })
            );
            fireEvent.change(screen.getAllByLabelText('tests.matching_left_placeholder')[0], {
                target: { value: 'Term' },
            });
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({
                    matchingPairs: [
                        expect.objectContaining({ id: 'p1', left: 'Term' }),
                        expect.objectContaining({ id: 'p2' }),
                    ],
                })
            );

            fireEvent.click(screen.getByText('tests.add_matching_pair'));
            expect((onChange.mock.calls.at(-1)![0] as TestQuestion).matchingPairs).toHaveLength(3);

            fireEvent.click(screen.getAllByLabelText('tests.remove_option')[0]);
            // Handlers recompute from the immutable question prop, so removing p1 leaves [p2].
            expect((onChange.mock.calls.at(-1)![0] as TestQuestion).matchingPairs).toHaveLength(1);
        });

        it('moves ordering items up and down and removes them', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    type: 'ordering',
                    orderItems: [
                        { id: 'i1', text: 'First' },
                        { id: 'i2', text: 'Second' },
                    ],
                })
            );
            // Move the second item up
            fireEvent.click(screen.getAllByLabelText('tests.move_question_up')[1]);
            expect((onChange.mock.calls.at(-1)![0] as TestQuestion).orderItems).toEqual([
                expect.objectContaining({ id: 'i2' }),
                expect.objectContaining({ id: 'i1' }),
            ]);

            // The question prop is immutable, so both productive moves recompute from
            // [i1, i2] — the down click on the first item yields the same order.
            fireEvent.click(screen.getAllByLabelText('tests.move_question_down')[0]);
            expect((onChange.mock.calls.at(-1)![0] as TestQuestion).orderItems).toEqual([
                expect.objectContaining({ id: 'i2' }),
                expect.objectContaining({ id: 'i1' }),
            ]);

            fireEvent.change(screen.getAllByLabelText('tests.ordering_item_placeholder')[1], {
                target: { value: 'Updated' },
            });
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderItems: [
                        expect.objectContaining({ id: 'i1', text: 'First' }),
                        expect.objectContaining({ id: 'i2', text: 'Updated' }),
                    ],
                })
            );

            fireEvent.click(screen.getAllByLabelText('tests.remove_option')[1]);
            expect((onChange.mock.calls.at(-1)![0] as TestQuestion).orderItems).toEqual([
                expect.objectContaining({ id: 'i1' }),
            ]);
        });

        it('reassigns categorize items when their category is removed', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    type: 'categorize',
                    categories: [
                        { id: 'cat1', label: 'Animals' },
                        { id: 'cat2', label: 'Food' },
                    ],
                    categorizeItems: [{ id: 'ci1', text: 'Dog', categoryId: 'cat1' }],
                })
            );
            fireEvent.change(screen.getAllByLabelText('tests.categorize_category_placeholder')[0], {
                target: { value: 'Pets' },
            });
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({
                    categories: [
                        expect.objectContaining({ id: 'cat1', label: 'Pets' }),
                        expect.objectContaining({ id: 'cat2', label: 'Food' }),
                    ],
                })
            );

            fireEvent.click(screen.getAllByLabelText('tests.remove_option')[0]);
            const updated = onChange.mock.calls.at(-1)![0] as TestQuestion;
            expect(updated.categories).toHaveLength(1);
            expect(updated.categorizeItems![0].categoryId).toBe('cat2');
        });

        it('adds categorize items and updates their category via the select', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    type: 'categorize',
                    categories: [{ id: 'cat1', label: 'Animals' }],
                    categorizeItems: [{ id: 'ci1', text: 'Dog', categoryId: 'cat1' }],
                })
            );
            fireEvent.click(screen.getByText('tests.add_categorize_item'));
            expect((onChange.mock.calls.at(-1)![0] as TestQuestion).categorizeItems).toHaveLength(2);
        });
    });

    describe('hot-text', () => {
        it('renders the passage and reports edits through the editor', () => {
            const { onChange } = renderEditor(
                makeQuestion({ type: 'hot-text', hotTextPassage: 'Click [[here]] now', hotTextCorrectIndices: [0] })
            );
            expect(screen.getByLabelText('tests.hot_text_passage_label')).toHaveValue('Click [[here]] now');
            fireEvent.change(screen.getByLabelText('tests.hot_text_passage_label'), {
                target: { value: 'Click [[here]] [[now]]' },
            });
            expect(onChange).toHaveBeenCalledWith(
                expect.objectContaining({ hotTextPassage: 'Click [[here]] [[now]]', hotTextCorrectIndices: [0] })
            );
        });
    });

    describe('common fields', () => {
        it('updates points, image, audio, hint, explanation, and section', () => {
            const withSections: TestSection[] = [{ id: 's1', title: 'Section One' }];
            const onChange = vi.fn();
            render(
                <QuestionEditor
                    question={makeQuestion()}
                    index={0}
                    sections={withSections}
                    onChange={onChange}
                    onRemove={vi.fn()}
                />
            );

            fireEvent.change(screen.getByLabelText('tests.question_points_label'), { target: { value: '5' } });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ points: 5 }));

            fireEvent.click(screen.getByText('tests.more_media'));
            fireEvent.change(screen.getByLabelText(/tests\.question_image_label/), {
                target: { value: 'https://img.example/x.png' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: 'https://img.example/x.png' }));

            fireEvent.change(screen.getByLabelText(/tests\.question_audio_label/), {
                target: { value: 'https://audio.example/x.mp3' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ audioUrl: 'https://audio.example/x.mp3' }));

            fireEvent.click(screen.getByText('tests.more_hint'));
            fireEvent.change(screen.getByLabelText(/tests\.question_hint_label/), {
                target: { value: 'A hint' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ hint: 'A hint' }));

            fireEvent.change(screen.getByLabelText(/tests\.question_explanation_label/), {
                target: { value: 'Why' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ explanation: 'Why' }));

            fireEvent.change(screen.getByLabelText('tests.question_section_label'), {
                target: { value: 's1' },
            });
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ sectionId: 's1' }));
        });
    });

    describe('linking and saving', () => {
        it('unlinks a linked standard', () => {
            const { onChange } = renderEditor(
                makeQuestion({
                    linkedStandards: [
                        {
                            guid: 'std-1',
                            description: 'Standard one',
                            statementNotation: 'CC.1',
                            standardSetTitle: 'CCSS',
                            jurisdictionTitle: 'US',
                        },
                    ],
                })
            );
            fireEvent.click(screen.getByText('tests.more_tags'));
            fireEvent.click(screen.getByLabelText('rubricBuilder.action_unlink_standard'));
            expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ linkedStandards: [] }));
        });

        it('saves the question to the bank with a toast', () => {
            renderEditor();
            fireEvent.click(screen.getByLabelText('questionBank.save_to_bank'));
            expect(mockAddQuestionBankItem).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'q1', prompt: 'Sample question' }),
                []
            );
            expect(mockShowToast).toHaveBeenCalledWith('questionBank.saved_toast', 'success');
        });
    });

    describe('elo rating', () => {
        it('shows the no-level hint when the section has no CEFR level', () => {
            renderEditor();
            fireEvent.click(screen.getByText('tests.more_scoring'));
            expect(screen.getByText('tests.elo_rating_no_level')).toBeInTheDocument();
        });

        it('renders the elo input when the section has a CEFR level', () => {
            const withLevel: TestSection[] = [{ id: 's1', title: 'Section', cefrLevel: 'B1' }];
            render(
                <QuestionEditor
                    question={makeQuestion({ sectionId: 's1' })}
                    index={0}
                    sections={withLevel}
                    onChange={vi.fn()}
                    onRemove={vi.fn()}
                />
            );
            fireEvent.click(screen.getByText('tests.more_scoring'));
            expect(screen.getByLabelText(/tests\.elo_rating_label/)).toBeInTheDocument();
        });
    });
});
