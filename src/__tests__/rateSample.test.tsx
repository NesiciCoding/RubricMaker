import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import type { Rubric, TestQuestion } from '../types';
import RateSampleAnswer from '../components/Tests/RateSampleAnswer';
import RateSampleResult from '../components/Tests/RateSampleResult';
import { parseRateSampleResponse } from '../../supabase/functions/_shared/testScoring';
import { gridAnswerModel } from '../utils/examGridAnswers';
import { answerSpaceFor, partialCreditLadder } from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { DEFAULT_EXAM_EXPORT_OPTIONS } from '../utils/testExamContent';
import { formatCorrectAnswer, formatGivenAnswer } from '../utils/testAnswerText';
import { importRateSample, rateSampleForRubric, sampleHtmlToText, sampleTextToHtml } from '../utils/rateSample';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { convertQuestionType } from '../utils/questionTypeConvert';
import { cellState } from '../utils/responseCells';
import type { Test } from '../types';

const rubric = {
    id: 'rub',
    name: 'Writing',
    criteria: [
        {
            id: 'c1',
            title: 'Grammar',
            levels: [
                { id: 'hi', label: 'Strong', minPoints: 3, maxPoints: 4, description: 'Few errors', subItems: [] },
                { id: 'lo', label: 'Weak', minPoints: 0, maxPoints: 1, description: '', subItems: [] },
                { id: 'mid', label: 'Fair', minPoints: 2, maxPoints: 2, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Range',
            levels: [
                { id: 'a', label: 'Narrow', minPoints: 0, maxPoints: 1, description: '', subItems: [] },
                { id: 'b', label: 'Wide', minPoints: 2, maxPoints: 3, description: '', subItems: [] },
            ],
        },
    ],
} as unknown as Rubric;

const frozen = rateSampleForRubric(rubric);
const question: TestQuestion = {
    id: 'rs',
    type: 'rate-sample',
    prompt: 'Score it.',
    points: 4,
    rateSample: {
        ...frozen,
        sampleHtml: sampleTextToHtml('We goed to the beach.'),
        reference: [
            { criterionId: 'c1', levelId: 'mid' },
            { criterionId: 'c2', levelId: 'a' },
        ],
    },
};

describe('rateSampleForRubric', () => {
    it('orders levels weakest to strongest and keeps only still-valid reference scores', () => {
        expect(frozen.criteria[0].levels.map((l) => l.id)).toEqual(['lo', 'mid', 'hi']);
        const refreshed = rateSampleForRubric(rubric, {
            ...question.rateSample!,
            reference: [...question.rateSample!.reference!, { criterionId: 'gone', levelId: 'x' }],
        });
        expect(refreshed.reference).toHaveLength(2);
    });

    it('round-trips plain paragraphs', () => {
        expect(sampleHtmlToText(sampleTextToHtml('One <b>\nTwo & three'))).toBe('One <b>\nTwo & three');
    });
});

describe('RateSampleAnswer', () => {
    function Harness() {
        const [value, setValue] = useState('');
        return (
            <>
                <RateSampleAnswer question={question} value={value} onChange={setValue} />
                <output data-testid="value">{value}</output>
            </>
        );
    }

    it('shows the sample and the rubric but never the reference, and records the picks', () => {
        render(<Harness />);
        expect(screen.getByText('We goed to the beach.')).toBeTruthy();
        fireEvent.click(screen.getAllByRole('radio')[1]);
        expect(parseRateSampleResponse(screen.getByTestId('value').textContent ?? '').ratings).toEqual({ c1: 'mid' });
    });

    it('asks for an explanation only when one is set', () => {
        const withExplain: TestQuestion = {
            ...question,
            rateSample: { ...question.rateSample!, explainCriterionId: 'c1' },
        };
        const { rerender } = render(<RateSampleAnswer question={question} value="" onChange={() => {}} />);
        expect(screen.queryByRole('textbox')).toBeNull();
        rerender(<RateSampleAnswer question={withExplain} value="" onChange={() => {}} />);
        expect(screen.getByRole('textbox')).toBeTruthy();
    });
});

describe('RateSampleResult', () => {
    it('names the direction of a miss', () => {
        render(
            <RateSampleResult
                question={question}
                response={JSON.stringify({ ratings: { c1: 'hi', c2: 'a' }, explanation: '' })}
            />
        );
        expect(screen.getByText(/too lenient/i)).toBeTruthy();
    });
});

describe('rate-sample text, import, issues and conversion', () => {
    const response = JSON.stringify({ ratings: { c1: 'mid', c2: 'b' }, explanation: 'Because.' });

    it('formats the given and the right answer', () => {
        expect(formatGivenAnswer(question, { questionId: 'rs', response })).toBe(
            'Grammar: Fair; Range: Wide — Because.'
        );
        expect(formatCorrectAnswer(question)).toBe('Grammar: Fair; Range: Narrow');
        expect(formatGivenAnswer(question, { questionId: 'rs', response: '' })).not.toContain('Grammar');
    });

    it('imports a spec and drops reference scores that do not fit the rubric', () => {
        const spec = importRateSample({
            criteria: question.rateSample!.criteria,
            reference: [
                { criterionId: 'c1', levelId: 'mid' },
                { criterionId: 'c1', levelId: 'nope' },
            ],
            tolerance: 1,
            explainCriterionId: 'zzz',
        });
        expect(spec?.reference).toEqual([{ criterionId: 'c1', levelId: 'mid' }]);
        expect(spec?.tolerance).toBe(1);
        expect(spec?.explainCriterionId).toBeUndefined();
        expect(importRateSample({ criteria: [] })).toBeUndefined();
        expect(importRateSample('x')).toBeUndefined();
    });

    it('flags a question with no rubric, no reference or no sample', () => {
        expect(testQuestionIssues({ ...question, rateSample: { criteria: [], reference: [] } })).toContain(
            'rate_sample_no_rubric'
        );
        expect(testQuestionIssues({ ...question, rateSample: { ...question.rateSample!, reference: [] } })).toContain(
            'rate_sample_no_reference'
        );
        expect(testQuestionIssues({ ...question, rateSample: { ...question.rateSample!, sampleHtml: '' } })).toContain(
            'rate_sample_no_sample'
        );
        expect(testQuestionIssues(question)).toEqual([]);
    });

    it('keeps its spec only while it stays a rate-sample', () => {
        expect(convertQuestionType(question, 'short-answer').question.rateSample).toBeUndefined();
        expect(
            convertQuestionType({ ...question, type: 'short-answer', rateSample: undefined }, 'rate-sample').question
                .rateSample
        ).toEqual({
            criteria: [],
            reference: [],
        });
    });

    it('marks a read-back of a rating as correct, incorrect or empty', () => {
        expect(cellState(question, { questionId: 'rs', response: '' })).toBe('empty');
        expect(
            cellState(question, { questionId: 'rs', response: JSON.stringify({ ratings: { c1: 'mid', c2: 'a' } }) })
        ).toBe('correct');
        expect(
            cellState(question, { questionId: 'rs', response: JSON.stringify({ ratings: { c1: 'lo', c2: 'b' } }) })
        ).toBe('incorrect');
    });
});

describe('rate-sample on paper', () => {
    it('grids a letter per criterion, with each criterion keeping its own number of levels', () => {
        expect(answerSpaceFor(question)).toEqual({
            kind: 'grid',
            gridRows: 2,
            optionLetters: ['A', 'B', 'C'],
            rowLetters: [
                ['A', 'B', 'C'],
                ['A', 'B'],
            ],
        });
    });

    it('reads a scanned grid back into ratings and never prints the reference', () => {
        const model = gridAnswerModel(question)!;
        const response = model.toResponse(['mid', 'b']);
        expect(parseRateSampleResponse(response).ratings).toEqual({ c1: 'mid', c2: 'b' });
        expect(model.fromResponse(response)).toEqual(['mid', 'b']);
        expect(model.toResponse([null, null])).toBe('');
        const test = {
            id: 't',
            name: 'T',
            questions: [question],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2026-01-01',
        } as unknown as Test;
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('We goed to the beach.');
        expect(html).toContain('Grammar');
        expect(html).toContain('A Weak; B Fair; C Strong – Few errors');
        expect(partialCreditLadder(question)).toBeNull();
    });
});

describe('rate-sample review fixes', () => {
    it('keeps the sample and tolerance when another rubric is chosen, and drops references that no longer fit', () => {
        const next = {
            ...rubric,
            id: 'other',
            criteria: [{ ...rubric.criteria[0], id: 'x1' }],
        } as Rubric;
        const spec = { ...question.rateSample!, tolerance: 2, explainCriterionId: 'c1' };
        const moved = rateSampleForRubric(next, spec);
        expect(moved.sampleHtml).toBe(spec.sampleHtml);
        expect(moved.tolerance).toBe(2);
        expect(moved.reference).toEqual([]);
        expect(moved.explainCriterionId).toBeUndefined();
        expect(moved.rubricId).toBe('other');
    });

    it('keeps text that sits outside any paragraph, and the break between paragraphs', () => {
        expect(sampleHtmlToText('We <b>went</b> home')).toBe('We went home');
        expect(sampleHtmlToText('Intro<p>One</p>tail<p>Two</p>')).toBe('Intro\nOne\ntail\nTwo');
    });

    it('keeps only the first of a repeated criterion or level id on import', () => {
        const spec = importRateSample({
            criteria: [
                {
                    id: 'c',
                    title: 'One',
                    levels: [
                        { id: 'l', label: 'A' },
                        { id: 'l', label: 'B' },
                    ],
                },
                { id: 'c', title: 'Two', levels: [{ id: 'l', label: 'C' }] },
            ],
        });
        expect(spec!.criteria).toHaveLength(1);
        expect(spec!.criteria[0].levels.map((l) => l.label)).toEqual(['A']);
    });

    it('reads a rating for a criterion called __proto__', () => {
        const parsed = parseRateSampleResponse('{"ratings":{"__proto__":"hi"}}');
        expect(parsed.ratings['__proto__']).toBe('hi');
    });

    it('counts a written explanation without a rating as an answer', () => {
        const response = JSON.stringify({ ratings: {}, explanation: 'No evidence.' });
        const asked = { ...question, rateSample: { ...question.rateSample!, explainCriterionId: 'c1' } };
        expect(cellState(asked, { questionId: 'rs', response })).not.toBe('empty');
        expect(cellState(question, { questionId: 'rs', response })).toBe('empty');
        expect(formatGivenAnswer(asked, { questionId: 'rs', response })).toContain('No evidence.');
        expect(formatGivenAnswer(question, { questionId: 'rs', response })).not.toContain('No evidence.');
    });

    it('marks a criterion a scale does not have as unavailable in the printed grid', () => {
        const test = {
            id: 't',
            name: 'T',
            questions: [question],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2026-01-01',
        } as unknown as Test;
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('color:#64748b">–</td>');
    });

    it('says in words how much credit a rating earned', () => {
        render(<RateSampleResult question={question} response={JSON.stringify({ ratings: { c1: 'mid', c2: 'b' } })} />);
        expect(screen.getAllByText(/Full credit|No credit|Half credit/).length).toBeGreaterThan(0);
    });
});
