import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
    PROOF_TEXT_SYMBOLS,
    adoptProofMarks,
    autoGradeVerdict,
    proofreadNeedsReview,
    parseProofPassage,
    parseProofResponse,
    scoreProofread,
    stripProofKey,
    type ScorableQuestion,
} from '../../supabase/functions/_shared/testScoring';
import { PROOF_MARKS } from '../data/proofMarks';
import { withAdoptedAnswer } from '../utils/answerKey';
import { answerSpaceFor, paperInstructions, proofreadBookletText } from '../utils/testExamContent';
import { formatCorrectAnswer, formatGivenAnswer } from '../utils/testAnswerText';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { parseQuestionBankJson } from '../utils/questionBankImport';
import { convertQuestionType } from '../utils/questionTypeConvert';
import type { Test, TestQuestion } from '../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    }),
}));

import ProofreadAnswer from '../components/Tests/ProofreadAnswer';
import ProofreadFields from '../components/Tests/ProofreadFields';

const PASSAGE = 'I saw [[their|there]]{sp} cat. It was [[the the|the]]{del} biggest cat.';

const question: TestQuestion = { id: 'q', type: 'proofread', points: 4, prompt: '', proofPassage: PASSAGE };

describe('proofreading passage', () => {
    it('reads the shown text and each error with its range, corrections and symbols', () => {
        const { text, errors } = parseProofPassage(PASSAGE);
        expect(text).toBe('I saw their cat. It was the the biggest cat.');
        expect(errors).toEqual([
            { index: 0, from: 6, to: 11, fragment: 'their', corrections: ['there'], symbols: ['sp'] },
            { index: 1, from: 24, to: 31, fragment: 'the the', corrections: ['the'], symbols: ['del'] },
        ]);
        expect(text.slice(6, 11)).toBe('their');
    });

    it('sends students plain text that carries neither the errors nor the key', () => {
        const stripped = stripProofKey(PASSAGE);
        expect(stripped).toBe('I saw their cat. It was the the biggest cat.');
        expect(stripped).not.toMatch(/\[\[|\]\]|\{|there\b|sp\b/);
        expect(proofreadBookletText(question)).toBe(stripped);
    });

    it('is stripped on both edge functions', () => {
        for (const file of ['get-test-assignment', 'next-placement-question']) {
            const source = readFileSync(resolve(__dirname, `../../supabase/functions/${file}/index.ts`), 'utf8');
            expect(source).toMatch(/proofPassage,\s*\n/);
            expect(source).toContain('stripProofKey(proofPassage)');
        }
    });

    it('lists as text-taking exactly the registry symbols that need the author’s own text', () => {
        const needsText = Object.values(PROOF_MARKS)
            .filter((mark) => mark.derive?.kind === 'replace' || (mark.derive?.kind === 'insert' && !mark.derive.text))
            .map((mark) => mark.id);
        expect([...PROOF_TEXT_SYMBOLS].sort()).toEqual([...needsText].sort());
    });
});

describe('proofreading verdicts', () => {
    const scorable = question as ScorableQuestion;
    const good = '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"there"},{"from":24,"to":31,"symbolId":"del"}]}';

    it('is confident at full marks and when an error was not marked at all', () => {
        expect(autoGradeVerdict(scorable, good)).toEqual({ score: 4, confident: true });
        expect(autoGradeVerdict(scorable, '{"marks":[{"from":24,"to":31,"symbolId":"del"}]}')).toEqual({
            score: 2,
            confident: true,
        });
        expect(autoGradeVerdict(scorable, '')).toEqual({ score: 0, confident: true });
    });

    it('is confident when the place is right and the symbol is wrong', () => {
        const verdict = autoGradeVerdict(
            scorable,
            '{"marks":[{"from":6,"to":11,"symbolId":"caps"},{"from":24,"to":31,"symbolId":"del"}]}'
        );
        expect(verdict).toEqual({ score: 3, confident: true });
    });

    it('queues a mark that only partly covers an error', () => {
        const verdict = autoGradeVerdict(scorable, '{"marks":[{"from":24,"to":27,"symbolId":"del"}]}');
        expect(verdict).toMatchObject({ confident: false, reason: 'near-miss' });
    });

    it('queues a correction that is a near miss', () => {
        const verdict = autoGradeVerdict(
            scorable,
            '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"thier"},{"from":24,"to":31,"symbolId":"del"}]}'
        );
        expect(verdict).toMatchObject({ confident: false, reason: 'near-miss' });
    });

    it('queues a task with no errors in the key as having no answer model', () => {
        expect(autoGradeVerdict({ ...scorable, proofPassage: 'Nothing marked.' }, good)).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
        expect(scoreProofread({ ...scorable, proofPassage: 'Nothing marked.' }, good)).toBe(0);
    });
});

describe('proofreading edge cases', () => {
    const make = (proofPassage: string): ScorableQuestion =>
        ({ id: 'q', type: 'proofread', points: 2, prompt: '', proofPassage }) as ScorableQuestion;

    it('keeps an apostrophe inside a correction, so the error itself is not its own correction', () => {
        const q = make("[[dont|don't]]{sp}");
        const wrong = '{"marks":[{"from":0,"to":4,"symbolId":"sp","text":"dont"}]}';
        const right = '{"marks":[{"from":0,"to":4,"symbolId":"sp","text":"Don\'t."}]}';
        expect(scoreProofread(q, wrong)).toBe(1);
        expect(scoreProofread(q, right)).toBe(2);
    });

    it('strips a key whose error spans a newline', () => {
        expect(stripProofKey('[[bad\nword|good]]{sp} and')).toBe('bad\nword and');
    });

    it('keeps the whitespace a student types in a correction', () => {
        const input = '{"marks":[{"from":0,"to":4,"symbolId":"sp","text":"in "}]}';
        expect(parseProofResponse(input)[0].text).toBe('in ');
    });

    it('queues a response whose later mark is a near miss, whatever the mark order', () => {
        const q = make('[[their|there]]{sp}');
        const near =
            '{"marks":[{"from":0,"to":5,"symbolId":"sp","text":"xyz"},{"from":0,"to":5,"symbolId":"sp","text":"thier"}]}';
        expect(proofreadNeedsReview(q, near)).toBe(true);
    });

    it('matches adoption to the marker, not to the kept errors, when one marker is empty', () => {
        const q = make('[[]]{sp} [[bad|good]]{sp}');
        const response = '{"marks":[{"from":0,"to":3,"symbolId":"sp","text":"better"}]}';
        expect(adoptProofMarks(q, response)).toBe('[[]]{sp} [[bad|good|better]]{sp}');
    });

    it('never lets a correction rewrite the key when adopted', () => {
        const q = make('[[bad|good]]{sp}');
        const response = '{"marks":[{"from":0,"to":3,"symbolId":"sp","text":"x]]{del} [[cat|dog"}]}';
        expect(adoptProofMarks(q, response)).toBe('[[bad|good]]{sp}');
    });

    it('sends an answer given against another passage to the teacher instead of scoring it', () => {
        const q = make('Yesterday I saw [[their|there]]{sp} cat.');
        const old = '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"there"}],"text":"I saw their cat."}';
        expect(scoreProofread(q, old)).toBe(0);
        expect(proofreadNeedsReview(q, old)).toBe(true);
        expect(formatGivenAnswer(q as TestQuestion, { questionId: 'q', response: old })).toContain('their → sp');
    });
});

describe('adopting a proofreading mark', () => {
    const response =
        '{"marks":[{"from":6,"to":11,"symbolId":"ins","text":"there"},{"from":24,"to":31,"symbolId":"del"}]}';

    it('adds the symbol the student used to the error they located', () => {
        expect(adoptProofMarks(question as ScorableQuestion, response)).toBe(
            'I saw [[their|there]]{sp,ins} cat. It was [[the the|the]]{del} biggest cat.'
        );
    });

    it('adds a typed correction to the error’s accepted corrections', () => {
        const adopted = adoptProofMarks(
            question as ScorableQuestion,
            '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"they\'re"}]}'
        );
        expect(adopted).toContain("[[their|there|they're]]{sp}");
    });

    it('leaves the key alone when nothing was located', () => {
        expect(adoptProofMarks(question as ScorableQuestion, '{"marks":[{"from":0,"to":1,"symbolId":"del"}]}')).toBe(
            PASSAGE
        );
    });

    it('updates the question in the test, and scores the adopted mark afterwards', () => {
        const test = { id: 't', questions: [question], updatedAt: '' } as unknown as Test;
        const next = withAdoptedAnswer(test, 'q', response);
        const adopted = next.questions[0];
        expect(adopted.proofPassage).toContain('{sp,ins}');
        expect(scoreProofread(adopted as ScorableQuestion, response)).toBe(4);
    });
});

describe('proofreading across the app', () => {
    it('describes the answer, the key and the paper', () => {
        const given = '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"there"}]}';
        expect(
            formatGivenAnswer(question, { questionId: 'q', response: given } as Parameters<typeof formatGivenAnswer>[1])
        ).toBe('their → sp (there)');
        expect(formatCorrectAnswer(question)).toBe('their → sp (there); the the → del (the)');
        expect(answerSpaceFor(question)).toEqual({ kind: 'long' });
        expect(paperInstructions(question)).toEqual([{ key: 'paper_proofread' }]);
    });

    it('asks for errors in the passage, and for the symbols that mark them', () => {
        expect(testQuestionIssues({ ...question, proofPassage: 'plain' })).toEqual(['no_proofread_errors']);
        expect(testQuestionIssues({ ...question, proofPassage: 'a [[b|c]] d' })).toEqual(['proofread_no_symbols']);
        expect(testQuestionIssues(question)).toEqual([]);
    });

    it('survives a bank import and keeps its passage through a type change away and back', () => {
        const imported = parseQuestionBankJson(
            JSON.stringify({
                items: [
                    {
                        tags: [],
                        question: { type: 'proofread', points: 2, prompt: 'Mark the errors.', proofPassage: PASSAGE },
                    },
                ],
            })
        );
        expect(imported.items[0].question?.proofPassage).toBe(PASSAGE);
        const away = convertQuestionType(question, 'open').question;
        expect(away.proofPassage).toBeUndefined();
    });
});

function Harness({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial);
    return (
        <>
            <ProofreadAnswer
                question={{ ...question, proofPassage: stripProofKey(PASSAGE) }}
                value={value}
                onChange={setValue}
            />
            <output data-testid="value">{value}</output>
        </>
    );
}

describe('ProofreadAnswer', () => {
    it('keeps the palette inert until words are selected, then places a mark on them', () => {
        render(<Harness />);
        const sp = screen.getByRole('button', { name: PROOF_MARKS.sp.labelKey });
        expect(sp).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'their' }));
        expect(sp).toBeEnabled();
        fireEvent.click(sp);

        const stored = JSON.parse(screen.getByTestId('value').textContent ?? '{}');
        expect(stored.marks).toEqual([{ from: 6, to: 11, symbolId: 'sp' }]);
        expect(screen.getByRole('button', { name: 'their' })).toHaveAttribute('data-marked');
    });

    it('extends a selection over several words with shift-click', () => {
        render(<Harness />);
        const buttons = screen.getAllByRole('button', { name: 'the' });
        fireEvent.click(buttons[0]);
        fireEvent.click(buttons[1], { shiftKey: true });
        fireEvent.click(screen.getByRole('button', { name: PROOF_MARKS.del.labelKey }));
        const stored = JSON.parse(screen.getByTestId('value').textContent ?? '{}');
        expect(stored.marks).toEqual([{ from: 24, to: 31, symbolId: 'del' }]);
    });

    it('selects a stretch without a keyboard through the range toggle', () => {
        render(<Harness />);
        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.proofread_range_mode' }));
        const buttons = screen.getAllByRole('button', { name: 'the' });
        fireEvent.click(buttons[0]);
        fireEvent.click(buttons[1]);
        fireEvent.click(screen.getByRole('button', { name: PROOF_MARKS.del.labelKey }));
        const stored = JSON.parse(screen.getByTestId('value').textContent ?? '{}');
        expect(stored.marks).toEqual([{ from: 24, to: 31, symbolId: 'del' }]);
    });

    it('asks for a correction on a replace mark and removes a mark again', () => {
        render(<Harness initial='{"marks":[{"from":6,"to":11,"symbolId":"sp"}]}' />);
        const field = screen.getByPlaceholderText('tests.taking.proofread_correction_placeholder');
        fireEvent.change(field, { target: { value: 'there' } });
        expect(JSON.parse(screen.getByTestId('value').textContent ?? '{}').marks[0].text).toBe('there');

        fireEvent.click(screen.getByText('tests.taking.proofread_remove_short'));
        expect(screen.getByTestId('value').textContent).toBe('');
    });
});

describe('ProofreadFields', () => {
    it('counts the errors it finds and edits the passage', () => {
        const update = vi.fn();
        render(<ProofreadFields question={question} update={update} />);
        expect(screen.getByText(/tests.proofread_count \{"count":2\}/)).toBeInTheDocument();
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
        expect(update).toHaveBeenCalledWith({ proofPassage: 'x' });
        fireEvent.click(screen.getByRole('checkbox'));
        expect(update).toHaveBeenCalledWith({ penaliseFalsePicks: true });
    });
});
