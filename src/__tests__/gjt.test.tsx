import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import type { Test, TestQuestion, TimeAccommodation } from '../types';
import GjtAnswer from '../components/Tests/GjtAnswer';
import GjtFields from '../components/Tests/GjtFields';
import GjtResult from '../components/Tests/GjtResult';
import {
    autoGradeVerdict,
    autoScoreResponse,
    gjtItemMarks,
    parseGjtResponse,
    scoreGjt,
} from '../../supabase/functions/_shared/testScoring';
import { gridAnswerModel } from '../utils/examGridAnswers';
import {
    DEFAULT_EXAM_EXPORT_OPTIONS,
    answerSpaceFor,
    paperInstructions,
    partialCreditLadder,
} from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { formatCorrectAnswer, formatGivenAnswer } from '../utils/testAnswerText';
import { importGjtItems } from '../utils/gjtImport';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { convertQuestionType } from '../utils/questionTypeConvert';
import { cellState } from '../utils/responseCells';

const gjt: TestQuestion = {
    id: 'g',
    type: 'grammaticality-judgement',
    prompt: 'Judge.',
    points: 4,
    gjtSecondsPerItem: 5,
    gjtItems: [
        { id: 'a', sentence: 'She has lived here.', grammatical: true },
        { id: 'b', sentence: 'He go home.', grammatical: false, corrections: ['He goes home.', 'He went home.'] },
    ],
};
const withRewrite: TestQuestion = { ...gjt, gjtCorrect: true };
const resp = (judgements: Record<string, boolean | null>, corrections: Record<string, string> = {}) =>
    JSON.stringify({ judgements, corrections });

describe('grammaticality judgement scoring', () => {
    it('scores each judgement and counts a timeout or a missing answer as wrong', () => {
        expect(autoScoreResponse(gjt, resp({ a: true, b: false }))).toBe(4);
        expect(autoScoreResponse(gjt, resp({ a: true, b: true }))).toBe(2);
        expect(autoScoreResponse(gjt, resp({ a: true, b: null }))).toBe(2);
        expect(autoScoreResponse(gjt, resp({ a: true }))).toBe(2);
        expect(autoScoreResponse(gjt, '')).toBe(0);
        expect(autoScoreResponse(gjt, 'not json')).toBe(0);
    });

    it('without partial credit needs every sentence right', () => {
        expect(autoScoreResponse({ ...gjt, partialCredit: false }, resp({ a: true, b: true }))).toBe(0);
        expect(autoScoreResponse({ ...gjt, partialCredit: false }, resp({ a: true, b: false }))).toBe(4);
    });

    it('adds a share for a right rewrite of an incorrect sentence, only when it was judged incorrect', () => {
        expect(autoScoreResponse(withRewrite, resp({ a: true, b: false }, { b: 'He goes home.' }))).toBe(4);
        expect(autoScoreResponse(withRewrite, resp({ a: true, b: false }, { b: 'He go home.' }))).toBeCloseTo(8 / 3);
        expect(autoScoreResponse(withRewrite, resp({ a: true, b: true }, { b: 'He goes home.' }))).toBeCloseTo(4 / 3);
        expect(autoScoreResponse(withRewrite, resp({ a: true, b: false }, { b: ' he WENT home. ' }))).toBe(4);
    });

    it('is confident for judgements and queues a close rewrite as a near miss', () => {
        expect(autoGradeVerdict(gjt, resp({ a: true, b: true }))).toMatchObject({ confident: true });
        expect(autoGradeVerdict(withRewrite, resp({ a: true, b: false }, { b: 'He goes home.' }))).toMatchObject({
            confident: true,
        });
        expect(autoGradeVerdict(withRewrite, resp({ a: true, b: false }, { b: 'He goe home' }))).toMatchObject({
            confident: false,
            reason: 'near-miss',
        });
        expect(
            autoGradeVerdict(withRewrite, resp({ a: true, b: false }, { b: 'Something else entirely' }))
        ).toMatchObject({
            confident: true,
        });
        expect(autoGradeVerdict({ ...gjt, gjtItems: [] }, resp({}))).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
    });

    it('reports per-item marks', () => {
        expect(gjtItemMarks(withRewrite, resp({ a: null, b: false }, { b: 'He goes home.' }))).toEqual([
            { itemId: 'a', judged: false, timedOut: true, corrected: null, nearMiss: false },
            { itemId: 'b', judged: true, timedOut: false, corrected: true, nearMiss: false },
        ]);
        expect(parseGjtResponse(JSON.stringify({ judgements: { a: 'yes', b: false } })).judgements).toEqual({
            b: false,
        });
    });
});

function Harness({ question, timeAccommodation }: { question: TestQuestion; timeAccommodation?: TimeAccommodation }) {
    const [value, setValue] = useState('');
    return (
        <GjtAnswer
            question={question}
            value={value}
            onChange={setValue}
            lang="en"
            timeAccommodation={timeAccommodation}
        />
    );
}

describe('GjtAnswer', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('shows a timed test one sentence at a time after Start, announced in words', () => {
        const { container } = render(<Harness question={gjt} />);
        expect(container.querySelector('[data-gjt-phase="start"]')).not.toBeNull();
        expect(container.querySelector('[data-gjt-sentence]')).toBeNull();
        fireEvent.click(screen.getByRole('button'));
        expect(container.querySelector('[data-gjt-sentence]')?.textContent).toBe('She has lived here.');
        expect(screen.getByRole('timer').textContent).toMatch(/5/);
        expect(screen.getByRole('status').textContent).toMatch(/1/);
        fireEvent.click(screen.getAllByRole('button')[0]);
        expect(container.querySelector('[data-gjt-sentence]')?.textContent).toBe('He go home.');
    });

    it('records a click after the deadline as a timeout, not as the verdict', () => {
        const onChange = vi.fn();
        render(<GjtAnswer question={gjt} value="" onChange={onChange} lang="en" />);
        fireEvent.click(screen.getByRole('button'));
        vi.setSystemTime(Date.now() + 6000);
        fireEvent.click(screen.getAllByRole('button')[0]);
        expect(parseGjtResponse(onChange.mock.calls.at(-1)![0]).judgements).toEqual({ a: null });
    });

    it('skips a blank sentence, which scoring ignores as well', () => {
        const blank = {
            ...gjt,
            gjtSecondsPerItem: undefined,
            gjtItems: [...gjt.gjtItems!, { id: 'z', sentence: '  ' }],
        };
        const { container } = render(<Harness question={blank} />);
        fireEvent.click(screen.getAllByRole('button')[0]);
        fireEvent.click(screen.getAllByRole('button')[0]);
        expect(container.querySelector('[data-gjt-phase="done"]')).not.toBeNull();
    });

    it('records a timeout as null and moves on', () => {
        const { container } = render(<Harness question={gjt} />);
        fireEvent.click(screen.getByRole('button'));
        act(() => {
            vi.advanceTimersByTime(5500);
        });
        expect(container.querySelector('[data-gjt-sentence]')?.textContent).toBe('He go home.');
        act(() => {
            vi.advanceTimersByTime(5500);
        });
        expect(container.querySelector('[data-gjt-phase="done"]')).not.toBeNull();
    });

    it('gives a student with extra time half as long again per sentence', () => {
        const { container } = render(<Harness question={gjt} timeAccommodation="extra" />);
        fireEvent.click(screen.getByRole('button'));
        expect(screen.getByRole('timer').textContent).toMatch(/8/);
        act(() => {
            vi.advanceTimersByTime(5500);
        });
        expect(container.querySelector('[data-gjt-sentence]')?.textContent).toBe('She has lived here.');
        act(() => {
            vi.advanceTimersByTime(3000);
        });
        expect(container.querySelector('[data-gjt-sentence]')?.textContent).toBe('He go home.');
    });

    it('lets an untimed student judge without Start or a timer', () => {
        const { container } = render(<Harness question={gjt} timeAccommodation="untimed" />);
        expect(container.querySelector('[data-gjt-phase="judge"]')).not.toBeNull();
        expect(screen.queryByRole('timer')).toBeNull();
        act(() => {
            vi.advanceTimersByTime(60000);
        });
        expect(container.querySelector('[data-gjt-sentence]')?.textContent).toBe('She has lived here.');
        fireEvent.click(screen.getAllByRole('button')[0]);
        expect(container.querySelector('[data-gjt-sentence]')?.textContent).toBe('He go home.');
    });

    it('an untimed test needs no Start and offers rewrites only for sentences judged incorrect', () => {
        const { container } = render(<Harness question={{ ...withRewrite, gjtSecondsPerItem: undefined }} />);
        expect(container.querySelector('[data-gjt-phase="judge"]')).not.toBeNull();
        fireEvent.click(screen.getAllByRole('button')[0]);
        fireEvent.click(screen.getAllByRole('button')[1]);
        expect(container.querySelector('[data-gjt-phase="done"]')).not.toBeNull();
        const box = screen.getByLabelText('He go home.') as HTMLTextAreaElement;
        fireEvent.change(box, { target: { value: 'He goes home.' } });
        expect(box.value).toBe('He goes home.');
        expect(screen.queryByLabelText('She has lived here.')).toBeNull();
    });
});

describe('grammaticality judgement around the test', () => {
    it('edits sentences, verdicts and the settings', () => {
        const update = vi.fn();
        render(<GjtFields question={withRewrite} update={update} />);
        fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'no' } });
        expect(update).toHaveBeenLastCalledWith({
            gjtItems: [{ ...gjt.gjtItems![0], grammatical: false }, gjt.gjtItems![1]],
        });
        const seconds = screen.getByRole('spinbutton');
        fireEvent.change(seconds, { target: { value: '1' } });
        expect(seconds).toHaveValue(1);
        fireEvent.change(seconds, { target: { value: '8' } });
        fireEvent.blur(seconds);
        expect(update).toHaveBeenLastCalledWith({ gjtSecondsPerItem: 8 });
        fireEvent.change(seconds, { target: { value: '1' } });
        fireEvent.blur(seconds);
        expect(update).toHaveBeenLastCalledWith({ gjtSecondsPerItem: 2 });
        fireEvent.click(screen.getAllByRole('checkbox')[0]);
        expect(update).toHaveBeenLastCalledWith({ gjtCorrect: undefined });
    });

    it('shows judged against right, with timeouts in words', () => {
        render(<GjtResult question={withRewrite} response={resp({ a: null, b: false }, { b: 'He goes home.' })} />);
        expect(screen.getAllByRole('row')).toHaveLength(3);
        expect(screen.getByText('timed out', { exact: false })).toBeTruthy();
        expect(screen.getByText(/He goes home\./)).toBeTruthy();
    });

    it('reads as text for exports and as a cell state', () => {
        expect(formatGivenAnswer(gjt, { questionId: 'g', response: resp({ a: true, b: null }) })).toBe(
            '1: correct; 2: timed out'
        );
        expect(formatCorrectAnswer(withRewrite)).toBe('1: correct; 2: incorrect → He goes home. | He went home.');
        expect(cellState(gjt, { questionId: 'g', response: '' })).toBe('empty');
        expect(cellState(gjt, { questionId: 'g', response: resp({ a: true, b: false }) })).toBe('correct');
        expect(cellState(gjt, { questionId: 'g', response: resp({ a: true, b: true }) })).toBe('incorrect');
    });

    it('builder checks need two sentences with verdicts, and rewrites when the step is on', () => {
        expect(testQuestionIssues(gjt)).toEqual([]);
        expect(testQuestionIssues({ ...gjt, gjtItems: [gjt.gjtItems![0]] })).toContain('gjt_too_few_items');
        expect(
            testQuestionIssues({
                ...gjt,
                gjtItems: [
                    { id: 'a', sentence: 'x' },
                    { id: 'b', sentence: 'y', grammatical: true },
                ],
            })
        ).toContain('gjt_no_verdict');
        expect(
            testQuestionIssues({
                ...withRewrite,
                gjtItems: [gjt.gjtItems![0], { id: 'b', sentence: 'z', grammatical: false }],
            })
        ).toContain('gjt_no_correction');
    });

    it('imports sentences with fresh ids where they clash, and drops what is not a sentence', () => {
        const items = importGjtItems([
            { id: 'a', sentence: 'One.', grammatical: true },
            { id: 'a', sentence: 'Two.', grammatical: false, corrections: ['Two!', ''] },
            { sentence: 3 },
            'x',
        ]);
        expect(items).toHaveLength(2);
        expect(new Set(items!.map((i) => i.id)).size).toBe(2);
        expect(items![1].corrections).toEqual(['Two!']);
        expect(importGjtItems([])).toBeUndefined();
    });

    it('converting away drops the sentences, converting in keeps a first blank one', () => {
        expect(convertQuestionType(gjt, 'short-answer').question.gjtItems).toBeUndefined();
        expect(
            convertQuestionType({ ...gjt, type: 'short-answer', gjtItems: undefined }, 'grammaticality-judgement')
                .question.gjtItems
        ).toHaveLength(1);
    });

    it('prints a grid of A and B per sentence on paper, with the booklet table and instruction', () => {
        expect(answerSpaceFor(gjt)).toEqual({ kind: 'grid', gridRows: 2, optionLetters: ['A', 'B'] });
        expect(paperInstructions(gjt)).toEqual([{ key: 'paper_gjt' }]);
        const html = buildExamBookletHtml(
            {
                id: 't',
                name: 'T',
                questions: [gjt],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2026-01-01',
            } as Test,
            DEFAULT_EXAM_EXPORT_OPTIONS
        );
        expect(html).toContain('She has lived here.');
        expect(html).toContain('He go home.');
    });

    it('reads a scanned grid back into judgements', () => {
        const model = gridAnswerModel(gjt)!;
        expect(model.rows).toHaveLength(2);
        const response = model.toResponse(['yes', 'no']);
        expect(parseGjtResponse(response).judgements).toEqual({ a: true, b: false });
        expect(model.fromResponse(response)).toEqual(['yes', 'no']);
        expect(model.toResponse([null, null])).toBe('');
        expect(autoScoreResponse(gjt, response)).toBe(4);
    });
});

describe('review fixes', () => {
    it('keeps what a teacher types in the rewrites field until it loses focus', () => {
        const update = vi.fn();
        render(<GjtFields question={withRewrite} update={update} />);
        const rewrites = screen
            .getAllByPlaceholderText(/./)
            .find(
                (el) =>
                    (el as HTMLInputElement).type === 'text' && (el as HTMLInputElement).value.includes('He goes home.')
            )!;
        fireEvent.change(rewrites, { target: { value: 'He goes home. | ' } });
        expect(rewrites).toHaveValue('He goes home. | ');
        expect(update).not.toHaveBeenCalledWith(expect.objectContaining({ gjtItems: expect.anything() }));
        fireEvent.blur(rewrites);
        expect(update).toHaveBeenLastCalledWith({
            gjtItems: [gjt.gjtItems![0], { ...gjt.gjtItems![1], corrections: ['He goes home.'] }],
        });
    });

    it('reads sentence ids like constructor and __proto__ as ordinary answers', () => {
        const odd = {
            ...gjt,
            gjtItems: [
                { id: 'constructor', sentence: 'One.', grammatical: true },
                { id: '__proto__', sentence: 'Two.', grammatical: false },
            ],
        };
        const parsed = parseGjtResponse('{"judgements":{"__proto__":false},"corrections":{}}');
        expect('constructor' in parsed.judgements).toBe(false);
        expect(parsed.judgements['__proto__']).toBe(false);
        expect(() => scoreGjt({ ...odd, gjtCorrect: true }, '')).not.toThrow();
        expect(scoreGjt(odd, resp({ constructor: true, ['__proto__']: false }))).toBe(odd.points);
    });

    it('is not scannable from paper when students must also rewrite', () => {
        expect(gridAnswerModel(gjt)).not.toBeNull();
        expect(gridAnswerModel(withRewrite)).toBeNull();
    });

    it('prints a proportional marking ladder, and none when rewrites are required', () => {
        const four = {
            ...gjt,
            points: 2,
            gjtItems: ['a', 'b', 'c', 'd'].map((id) => ({ id, sentence: `Sentence ${id}.`, grammatical: true })),
        };
        expect(partialCreditLadder(four)).toEqual([
            { correct: 4, points: 2 },
            { correct: 3, points: 1.5 },
            { correct: 2, points: 1 },
        ]);
        expect(scoreGjt(four, resp({ a: true, b: true, c: true, d: false }))).toBe(1.5);
        expect(partialCreditLadder({ ...four, gjtCorrect: true })).toBeNull();
    });
});
