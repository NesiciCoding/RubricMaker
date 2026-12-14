import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ResponsesGrid, { type ResponsesGridStudentRow } from '../ResponsesGrid';
import type { Test, TestQuestion } from '../../../types';
import { encodeAudioResponse } from '../../../utils/audioResponseCode';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
    }),
}));

const mcQ: TestQuestion = {
    id: 'q1',
    prompt: 'Pick the number four',
    type: 'multiple-choice',
    points: 2,
    options: [
        { id: 'o1', text: 'Three', isCorrect: false },
        { id: 'o2', text: 'Four', isCorrect: true },
    ],
};
const shortQ: TestQuestion = {
    id: 'q2',
    prompt: 'Capital of France?',
    type: 'short-answer',
    points: 2,
    expectedAnswer: 'Paris',
};
const numericQ: TestQuestion = {
    id: 'q3',
    prompt: 'Answer 42',
    type: 'numeric',
    points: 3,
    expectedNumericValue: 42,
};
const clozeQ: TestQuestion = {
    id: 'q4',
    prompt: 'The {{capital}} of France is Paris',
    type: 'cloze',
    points: 2,
};
const mrQ: TestQuestion = {
    id: 'q5',
    prompt: 'Pick both correct',
    type: 'multiple-response',
    points: 2,
    options: [
        { id: 'oa', text: 'A', isCorrect: true },
        { id: 'ob', text: 'B', isCorrect: true },
        { id: 'oc', text: 'C', isCorrect: false },
    ],
};
const tfQ: TestQuestion = {
    id: 'q6',
    prompt: 'True or false?',
    type: 'true-false',
    points: 1,
    correctBoolean: true,
};
const audioQ: TestQuestion = {
    id: 'q7',
    prompt: 'Say your name',
    type: 'audio-response',
    points: 2,
};
const hotTextQ: TestQuestion = {
    id: 'q8',
    prompt: 'Select fragments',
    type: 'hot-text',
    points: 2,
    hotTextPassage: 'The [[quick]] brown [[fox]]',
};

const test: Test = {
    id: 't1',
    name: 'Monitor Test',
    questions: [mcQ, shortQ, numericQ, clozeQ, mrQ, tfQ, audioQ, hotTextQ],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-01T00:00:00Z',
};

const alice: ResponsesGridStudentRow = {
    studentId: 's1',
    displayName: 'Alice',
    answers: [
        { questionId: 'q1', response: 'o2' },
        { questionId: 'q2', response: 'Paris' },
        { questionId: 'q3', response: '42' },
        { questionId: 'q4', response: JSON.stringify({ 0: 'capital' }) },
        { questionId: 'q5', response: JSON.stringify(['oa', 'ob']) },
        { questionId: 'q6', response: 'true' },
        {
            questionId: 'q7',
            response: encodeAudioResponse({
                dataUri: 'data:audio/webm;base64,xxx',
                mimeType: 'audio/webm',
                durationSec: 12,
            }),
        },
        { questionId: 'q8', response: JSON.stringify([1]) },
    ],
};

const bob: ResponsesGridStudentRow = {
    studentId: 's2',
    displayName: 'Bob',
    answers: [
        { questionId: 'q1', response: 'o1' },
        { questionId: 'q2', response: 'Rome' },
        { questionId: 'q3', response: 'x' },
        { questionId: 'q4', response: JSON.stringify({}) },
        { questionId: 'q5', response: JSON.stringify(['oc']) },
        { questionId: 'q6', response: 'false' },
    ],
};

describe('ResponsesGrid', () => {
    it('renders one column per question and one row per student', () => {
        render(<ResponsesGrid test={test} rows={[alice, bob]} />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('Bob')).toBeInTheDocument();
        // 8 question header buttons inside the table
        expect(within(screen.getByRole('table')).getAllByRole('button')).toHaveLength(8);
    });

    it('marks cells correct, incorrect, ungraded, and empty by question type', () => {
        render(<ResponsesGrid test={test} rows={[alice, bob]} />);
        const state = (name: string) => `tests.monitor.grid.state.${name}`;

        // Alice: q1-q6 correct, audio-response ungraded, hot-text [1] scored 1/2 → incorrect
        expect(screen.getAllByLabelText(state('correct'))).toHaveLength(6);
        expect(screen.getAllByLabelText(state('ungraded'))).toHaveLength(1);

        // Bob: q1-q3 wrong, q4 empty, q5 wrong, q6 wrong; q7/q8 unanswered → empty
        expect(screen.getAllByLabelText(state('incorrect'))).toHaveLength(6);
        expect(screen.getAllByLabelText(state('empty'))).toHaveLength(3);
    });

    it('respects pointsEarned overrides from manual grading', () => {
        const graded = {
            ...alice,
            answers: alice.answers.map((a) => (a.questionId === 'q3' ? { ...a, pointsEarned: 1 } : a)),
        };
        render(<ResponsesGrid test={test} rows={[graded]} />);
        // q3 answered with pointsEarned 1 < 3 → incorrect (hot-text [1] is also incorrect),
        // so correct drops from 6 to 5
        expect(screen.getAllByLabelText('tests.monitor.grid.state.incorrect')).toHaveLength(2);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.correct')).toHaveLength(5);
    });

    it('opens the gallery and shows per-student answer text', () => {
        render(<ResponsesGrid test={test} rows={[alice, bob]} />);
        fireEvent.click(screen.getByLabelText(/Pick the number four/));

        const dialog = screen.getByRole('dialog');
        expect(dialog).toBeInTheDocument();
        expect(within(dialog).getByText('Four')).toBeInTheDocument();
        expect(within(dialog).getByText('Three')).toBeInTheDocument();
    });

    it('formats cloze, hot-text, true-false and audio answers in the gallery', () => {
        render(<ResponsesGrid test={test} rows={[alice]} />);

        fireEvent.click(screen.getByLabelText(/The capital of France is Paris/));
        expect(screen.getByRole('dialog').textContent).toContain('capital');

        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/Select fragments/));
        // Alice selected fragment index 1 → "fox"
        expect(screen.getByRole('dialog').textContent).toContain('fox');

        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/True or false\?/));
        expect(screen.getByRole('dialog').textContent).toContain('tests.true_false_true');

        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/Say your name/));
        expect(screen.getByRole('dialog').textContent).toContain('tests.monitor.grid.audio_recorded:{"seconds":12}');
    });

    it('shows no_answer for unanswered gallery cells', () => {
        render(<ResponsesGrid test={test} rows={[bob]} />);
        fireEvent.click(screen.getByLabelText(/Say your name/));
        expect(screen.getByRole('dialog').textContent).toContain('tests.monitor.grid.no_answer');
    });

    it('closes the gallery on Escape', () => {
        render(<ResponsesGrid test={test} rows={[alice]} />);
        fireEvent.click(screen.getByLabelText(/Pick the number four/));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('ResponsesGrid', () => {
    const matchingQ: TestQuestion = {
        id: 'q1',
        prompt: 'Match the pairs',
        type: 'matching',
        points: 2,
        matchingPairs: [{ id: 'p1', left: 'Left', right: 'Right' }],
    };

    const categorizeQ: TestQuestion = {
        id: 'q2',
        prompt: 'Sort the items',
        type: 'categorize',
        points: 2,
        categorizeItems: [{ id: 'ci1', text: 'Dog', categoryId: 'c1' }],
    };

    const orderingQ: TestQuestion = {
        id: 'q3',
        prompt: 'Order the steps',
        type: 'ordering',
        points: 2,
        orderItems: [
            { id: 'i1', text: 'First' },
            { id: 'i2', text: 'Second' },
        ],
    };

    const shortNoAnsQ: TestQuestion = { id: 'q4', prompt: 'Say anything', type: 'short-answer', points: 1 };

    const numericNoAnsQ: TestQuestion = { id: 'q5', prompt: 'Type a number', type: 'numeric', points: 1 };

    const openQ: TestQuestion = { id: 'q6', prompt: 'Write freely', type: 'open', points: 2 };

    const cloze2Q: TestQuestion = {
        id: 'q7',
        prompt: 'X {{a}} Y {{b}}',
        type: 'cloze',
        points: 2,
    };

    const hotTextNoPassageQ: TestQuestion = {
        id: 'q8',
        prompt: 'Click the words',
        type: 'hot-text',
        points: 2,
    };

    const audioPlainQ: TestQuestion = { id: 'q9', prompt: 'Describe the picture', type: 'audio-response', points: 2 };

    const hotTextQ: TestQuestion = {
        id: 'q10',
        prompt: 'Select the quick word',
        type: 'hot-text',
        points: 2,
        hotTextPassage: 'The [[quick]] fox',
        hotTextCorrectIndices: [0],
    };

    const mcQ: TestQuestion = {
        id: 'q11',
        prompt: 'Pick one',
        type: 'multiple-choice',
        points: 1,
        options: [
            { id: 'o1', text: 'One', isCorrect: true },
            { id: 'o2', text: 'Two', isCorrect: false },
        ],
    };

    const test: Test = {
        id: 't1',
        name: 'Coverage Test',
        questions: [
            matchingQ,
            categorizeQ,
            orderingQ,
            shortNoAnsQ,
            numericNoAnsQ,
            openQ,
            cloze2Q,
            hotTextNoPassageQ,
            audioPlainQ,
            hotTextQ,
            mcQ,
        ],
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: '2024-01-01T00:00:00Z',
    };

    const alice: ResponsesGridStudentRow = {
        studentId: 's1',
        displayName: 'Alice',
        answers: [
            { questionId: 'q1', response: JSON.stringify({ p1: 'p1' }) },
            { questionId: 'q2', response: JSON.stringify({ ci1: 'c1' }) },
            { questionId: 'q3', response: JSON.stringify(['i1', 'i2']) },
            { questionId: 'q4', response: 'whatever' },
            { questionId: 'q5', response: '5' },
            { questionId: 'q6', response: 'My essay text' },
            { questionId: 'q7', response: JSON.stringify({ 0: 'a' }) },
            { questionId: 'q8', response: JSON.stringify([0]) },
            { questionId: 'q9', response: 'hello' },
            { questionId: 'q10', response: JSON.stringify([0]) },
        ],
    };

    const wrong: ResponsesGridStudentRow = {
        studentId: 's9',
        displayName: 'Wrong',
        answers: [
            { questionId: 'q1', response: JSON.stringify({ p1: 'nope' }) },
            { questionId: 'q3', response: JSON.stringify(['i2', 'i1']) },
            { questionId: 'q11', response: 'unknown-id' },
        ],
    };

    const bob: ResponsesGridStudentRow = {
        studentId: 's2',
        displayName: 'Bob',
        answers: [
            { questionId: 'q1', response: JSON.stringify({}) },
            { questionId: 'q2', response: JSON.stringify({}) },
            { questionId: 'q3', response: JSON.stringify([]) },
            { questionId: 'q4', response: '' },
            { questionId: 'q5', response: '' },
            { questionId: 'q6', response: '' },
            { questionId: 'q7', response: JSON.stringify({}) },
            { questionId: 'q8', response: JSON.stringify([]) },
            { questionId: 'q9', response: '' },
            { questionId: 'q10', response: JSON.stringify([]) },
        ],
    };

    const malformed: ResponsesGridStudentRow = {
        studentId: 's3',
        displayName: 'Mal',
        answers: [
            { questionId: 'q1', response: 'not-json' },
            { questionId: 'q2', response: 'not-json' },
            { questionId: 'q3', response: 'not-json' },
            { questionId: 'q7', response: 'not-json' },
            { questionId: 'q8', response: 'not-json' },
        ],
    };

    it('marks matching, categorize, ordering as scored and ungradeable types as ungraded', () => {
        render(<ResponsesGrid test={test} rows={[alice]} />);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.correct')).toHaveLength(4);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.ungraded')).toHaveLength(4);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.incorrect')).toHaveLength(2);
    });

    it('marks empty-object/array responses as empty across all multi-part types', () => {
        render(<ResponsesGrid test={test} rows={[bob]} />);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.empty')).toHaveLength(11);
    });

    it('marks malformed JSON responses as empty', () => {
        render(<ResponsesGrid test={test} rows={[malformed]} />);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.empty')).toHaveLength(11);
    });

    it('marks wrong matching and ordering responses as incorrect and falls back to the raw mc response', () => {
        render(<ResponsesGrid test={test} rows={[wrong]} />);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.incorrect')).toHaveLength(3);
        fireEvent.click(screen.getByLabelText(/Pick one/));
        expect(screen.getByRole('dialog').textContent).toContain('unknown-id');
    });

    it('treats pointsEarned at or above the point value as correct', () => {
        const graded = {
            ...alice,
            answers: alice.answers.map((a) => (a.questionId === 'q1' ? { ...a, pointsEarned: 2 } : a)),
        };
        render(<ResponsesGrid test={test} rows={[graded]} />);
        expect(screen.getAllByLabelText('tests.monitor.grid.state.correct')).toHaveLength(4);
    });

    it('shows raw responses in the gallery for matching, categorize, ordering, and open questions', () => {
        render(<ResponsesGrid test={test} rows={[alice]} />);

        fireEvent.click(screen.getByLabelText(/Match the pairs/));
        expect(screen.getByRole('dialog').textContent).toContain('{"p1":"p1"}');
        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/Sort the items/));
        expect(screen.getByRole('dialog').textContent).toContain('{"ci1":"c1"}');
        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/Order the steps/));
        expect(screen.getByRole('dialog').textContent).toContain('["i1","i2"]');
        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/Write freely/));
        expect(screen.getByRole('dialog').textContent).toContain('My essay text');
        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/Select the quick word/));
        expect(screen.getByRole('dialog').textContent).toContain('quick');
    });

    it('formats multiple-response answers and shows no_answer for empty selections', () => {
        const mrQ: TestQuestion = {
            id: 'm1',
            prompt: 'Pick all',
            type: 'multiple-response',
            points: 2,
            options: [
                { id: 'oa', text: 'Alpha', isCorrect: true },
                { id: 'ob', text: 'Beta', isCorrect: true },
            ],
        };
        const withMr: Test = { ...test, questions: [mrQ] };
        const rows: ResponsesGridStudentRow[] = [
            {
                studentId: 's1',
                displayName: 'Alice',
                answers: [{ questionId: 'm1', response: JSON.stringify(['oa', 'ob']) }],
            },
            { studentId: 's2', displayName: 'Bob', answers: [{ questionId: 'm1', response: JSON.stringify([]) }] },
            { studentId: 's3', displayName: 'Mal', answers: [{ questionId: 'm1', response: 'garbage' }] },
        ];
        render(<ResponsesGrid test={withMr} rows={rows} />);
        fireEvent.click(screen.getByLabelText(/Pick all/));
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText('Alpha, Beta')).toBeInTheDocument();
        expect(within(dialog).getAllByText('tests.monitor.grid.no_answer')).toHaveLength(2);
    });

    it('shows the cloze answer text and no_answer for empty or malformed cloze responses', () => {
        render(<ResponsesGrid test={test} rows={[alice, bob, malformed]} />);
        fireEvent.click(screen.getByLabelText(/X a Y b/));
        const dialog = screen.getByRole('dialog');
        // Alice answered gap 0; the missing gap 1 is filtered out.
        expect(within(dialog).getByText('a')).toBeInTheDocument();
        expect(within(dialog).getAllByText('tests.monitor.grid.no_answer')).toHaveLength(2);
    });

    it('shows no_answer for hot-text without a passage and for plain audio responses', () => {
        render(<ResponsesGrid test={test} rows={[alice, malformed]} />);

        fireEvent.click(screen.getByLabelText(/Click the words/));
        // Alice selected an index but there is no passage; Mal's response is malformed → catch
        expect(screen.getAllByText('tests.monitor.grid.no_answer')).toHaveLength(2);
        fireEvent.click(screen.getByLabelText('common.close'));

        fireEvent.click(screen.getByLabelText(/Describe the picture/));
        expect(screen.getAllByText('tests.monitor.grid.no_answer')).toHaveLength(2);
    });

    it('keeps column labels distinguishable when two cloze prompts flatten to the same text', () => {
        const clozeA: TestQuestion = { id: 'ca', prompt: 'Pick {{cat|dog}}', type: 'cloze', points: 1 };
        const clozeB: TestQuestion = { id: 'cb', prompt: 'Pick {{cat|fox}}', type: 'cloze', points: 1 };
        const withDupes: Test = { ...test, questions: [clozeA, clozeB] };
        render(<ResponsesGrid test={withDupes} rows={[]} />);
        // Both flatten to "Pick cat" — the accessible label must still include the question number.
        expect(
            screen.getByLabelText(/^tests\.monitor\.grid\.question_short:\{"index":1\}: Pick cat$/)
        ).toBeInTheDocument();
        expect(
            screen.getByLabelText(/^tests\.monitor\.grid\.question_short:\{"index":2\}: Pick cat$/)
        ).toBeInTheDocument();
    });
});
