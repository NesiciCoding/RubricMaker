import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import QuestionBankSectionEditor from '../QuestionBankSectionEditor';
import type { QuestionBankItem } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
    }),
}));

const makeAppContextMock = () => ({ settings: {}, addQuestionBankItem: vi.fn() });
vi.mock('../../../context/AppContext', () => ({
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

vi.mock('../../Editor/EssayEditor', () => ({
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
            value={content}
            onChange={(e) => onChange(e.target.value)}
        />
    ),
}));

vi.mock('../../Standards/StandardsPickerModal', () => ({ default: () => null }));
vi.mock('../../CEFR/CefrPickerModal', () => ({ default: () => null }));

type BankSection = NonNullable<QuestionBankItem['section']>;

function makeSection(): BankSection {
    return {
        title: 'Reading passage',
        content: '<p>Once upon a time</p>',
        questions: [
            { id: 'sq1', prompt: 'Question one', type: 'short-answer', points: 1 },
            { id: 'sq2', prompt: 'Question two', type: 'short-answer', points: 1 },
        ],
    };
}

describe('QuestionBankSectionEditor', () => {
    it('edits the title', () => {
        const onChange = vi.fn();
        render(<QuestionBankSectionEditor section={makeSection()} onChange={onChange} />);
        fireEvent.change(screen.getByLabelText('tests.section_name_label'), { target: { value: 'New title' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ title: 'New title' }));
    });

    it('edits passage content', () => {
        const onChange = vi.fn();
        render(<QuestionBankSectionEditor section={makeSection()} onChange={onChange} />);
        fireEvent.change(screen.getByLabelText('tests.section_passage_placeholder'), {
            target: { value: '<p>New passage</p>' },
        });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ content: '<p>New passage</p>' }));
    });

    it('sets an audio URL and shows a preview', () => {
        const onChange = vi.fn();
        const { rerender } = render(<QuestionBankSectionEditor section={makeSection()} onChange={onChange} />);
        const audioInput = document.getElementById('bank-section-audio') as HTMLInputElement;
        fireEvent.change(audioInput, { target: { value: 'https://example.com/audio.mp3' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ audioUrl: 'https://example.com/audio.mp3' }));

        rerender(
            <QuestionBankSectionEditor
                section={{ ...makeSection(), audioUrl: 'https://example.com/audio.mp3' }}
                onChange={onChange}
            />
        );
        expect(screen.getByLabelText('tests.question_audio_preview_alt')).toBeInTheDocument();
    });

    it('adds a new question', () => {
        const onChange = vi.fn();
        render(<QuestionBankSectionEditor section={makeSection()} onChange={onChange} />);
        fireEvent.click(screen.getByText('tests.add_question'));
        const updated = onChange.mock.calls[0][0] as BankSection;
        expect(updated.questions).toHaveLength(3);
    });

    it('removes a question via the nested QuestionEditor remove button', () => {
        const onChange = vi.fn();
        render(<QuestionBankSectionEditor section={makeSection()} onChange={onChange} />);
        fireEvent.click(screen.getAllByLabelText('tests.remove_question')[0]);
        const updated = onChange.mock.calls[0][0] as BankSection;
        expect(updated.questions).toHaveLength(1);
        expect(updated.questions[0].id).toBe('sq2');
    });

    it('reorders questions with move up/down', () => {
        const onChange = vi.fn();
        render(<QuestionBankSectionEditor section={makeSection()} onChange={onChange} />);
        fireEvent.click(screen.getAllByLabelText('questionBank.move_question_down')[0]);
        const updated = onChange.mock.calls[0][0] as BankSection;
        expect(updated.questions.map((q) => q.id)).toEqual(['sq2', 'sq1']);
    });

    it('disables move-up on the first question and move-down on the last', () => {
        render(<QuestionBankSectionEditor section={makeSection()} onChange={vi.fn()} />);
        const upButtons = screen.getAllByLabelText('questionBank.move_question_up');
        const downButtons = screen.getAllByLabelText('questionBank.move_question_down');
        expect(upButtons[0]).toBeDisabled();
        expect(downButtons[downButtons.length - 1]).toBeDisabled();
    });
});

const section = (overrides: Partial<Record<string, unknown>> = {}) => ({
    title: 'Passage',
    content: '<p>Stimulus</p>',
    questions: [
        { id: 'q1', prompt: 'First question', type: 'open', points: 2 },
        { id: 'q2', prompt: 'Second question', type: 'open', points: 2 },
    ],
    ...overrides,
});

describe('QuestionBankSectionEditor', () => {
    it('updates a question via the nested editor and moves it up', () => {
        const onChange = vi.fn();
        render(<QuestionBankSectionEditor section={section() as never} onChange={onChange} />);

        // edit the second question's prompt through QuestionEditor
        const prompts = screen.getAllByLabelText('tests.question_prompt_label');
        fireEvent.change(prompts[1], { target: { value: 'Rewritten prompt' } });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                questions: [
                    expect.objectContaining({ id: 'q1' }),
                    expect.objectContaining({ id: 'q2', prompt: 'Rewritten prompt' }),
                ],
            })
        );
        onChange.mockClear();

        // move the second question up
        const upButtons = screen.getAllByRole('button', { name: 'questionBank.move_question_up' });
        fireEvent.click(upButtons[1]);
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                questions: [expect.objectContaining({ id: 'q2' }), expect.objectContaining({ id: 'q1' })],
            })
        );
    });

    it('clears the audio URL to undefined and shows the empty hint without questions', () => {
        const onChange = vi.fn();
        const r1 = render(
            <QuestionBankSectionEditor
                section={section({ content: undefined, audioUrl: 'https://audio.example/x.mp3' }) as never}
                onChange={onChange}
            />
        );
        // content fallback renders without crashing; clearing the URL hits the `|| undefined` arm
        const audioInput = screen.getByLabelText(/tests.section_audio_label/) as HTMLInputElement;
        expect(audioInput.value).toBe('https://audio.example/x.mp3');
        fireEvent.change(audioInput, { target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ audioUrl: undefined, content: undefined }));
        r1.unmount();

        const r2 = render(
            <QuestionBankSectionEditor section={section({ questions: [] }) as never} onChange={vi.fn()} />
        );
        expect(screen.getByText('tests.section_empty_hint')).toBeInTheDocument();
        r2.unmount();
    });
});
