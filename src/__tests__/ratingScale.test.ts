import { describe, expect, it } from 'vitest';
import '../i18n';
import type { StudentTest, Test, TestQuestion } from '../types';
import {
    RATING_MIN_COHORT,
    importRatingScale,
    isAnonymousQuestion,
    keyedRating,
    parseRatingScaleResponse,
    questionHasResponses,
    ratingAnchor,
    ratingScaleSummary,
    ratingScaleTrend,
    serializeRatingScaleResponse,
} from '../utils/ratingScale';
import { autoGradeVerdict, autoScoreResponse, isScoredType } from '../../supabase/functions/_shared/testScoring';
import { answerSpaceFor, paperInstructions, ratingScaleBookletData } from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { DEFAULT_EXAM_EXPORT_OPTIONS } from '../utils/testExamContent';
import { buildAnswerRows, formatGivenAnswer } from '../utils/testAnswerText';
import { parseTestJson } from '../utils/testImport';
import { parseQuestionBankJson } from '../utils/questionBankImport';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { convertQuestionType } from '../utils/questionTypeConvert';

const survey: TestQuestion = {
    id: 'q',
    type: 'rating-scale',
    prompt: 'Speaking in class',
    points: 0,
    ratingScale: {
        points: 5,
        anchors: { low: 'Disagree', high: 'Agree', mid: 'Not sure' },
        statements: [
            { id: 'enjoy', text: 'I enjoy speaking.' },
            { id: 'nervous', text: 'I get nervous.', reverse: true },
        ],
        allowComment: true,
    },
};
const anonymous: TestQuestion = { ...survey, ratingScale: { ...survey.ratingScale!, anonymous: true } };

const attempt = (response: string, submittedAt = '2026-11-02T10:00:00Z'): StudentTest =>
    ({
        id: `st-${Math.random()}`,
        testId: 't',
        studentId: 's',
        status: 'submitted',
        startedAt: submittedAt,
        submittedAt,
        answers: [{ questionId: 'q', response }],
    }) as StudentTest;

const rated = (enjoy: number, nervous: number, comment?: string) =>
    serializeRatingScaleResponse({
        ratings: { enjoy, nervous },
        comments: comment ? { enjoy: comment } : {},
    });

describe('rating-scale responses', () => {
    it('reads the nested and the bare shape and drops anything else', () => {
        expect(parseRatingScaleResponse('{"ratings":{"a":3},"comments":{"a":"ok","b":" "}}')).toEqual({
            ratings: { a: 3 },
            comments: { a: 'ok' },
        });
        expect(parseRatingScaleResponse('{"a":2,"b":"x","c":0}')).toEqual({ ratings: { a: 2 }, comments: {} });
        expect(parseRatingScaleResponse('nope')).toEqual({ ratings: {}, comments: {} });
        expect(parseRatingScaleResponse('[1]')).toEqual({ ratings: {}, comments: {} });
        expect(
            parseRatingScaleResponse(`{"ratings":{},"comments":{"a":"${'x'.repeat(900)}"}}`).comments.a
        ).toHaveLength(500);
    });

    it('writes comments only when there are any', () => {
        expect(serializeRatingScaleResponse({ ratings: { a: 1 }, comments: { a: '  ' } })).toBe('{"ratings":{"a":1}}');
        expect(serializeRatingScaleResponse({ ratings: {}, comments: { a: 'hi' } })).toBe(
            '{"ratings":{},"comments":{"a":"hi"}}'
        );
    });

    it('flips reverse-keyed ratings and names the anchors', () => {
        expect(keyedRating({ reverse: true }, 5, 5)).toBe(1);
        expect(keyedRating({}, 5, 5)).toBe(5);
        const spec = survey.ratingScale!;
        expect([1, 2, 3, 4, 5].map((v) => ratingAnchor(spec, v))).toEqual(['Disagree', '', 'Not sure', '', 'Agree']);
        expect(ratingAnchor({ ...spec, points: 4 }, 2)).toBe('');
    });

    it('is never scored, never queued and needs no key', () => {
        expect(isScoredType(survey)).toBe(false);
        expect(autoScoreResponse(survey, rated(5, 1))).toBe(0);
        expect(autoGradeVerdict(survey, rated(5, 1))).toEqual({ score: 0, confident: true });
    });
});

describe('rating-scale class totals', () => {
    it('counts each point, averages the keyed ratings and sorts comments', () => {
        const summary = ratingScaleSummary(survey, [
            attempt(rated(5, 1, 'zebra')),
            attempt(rated(4, 2, 'apple')),
            attempt(rated(3, 5)),
            attempt(''),
        ]);
        expect(summary.respondents).toBe(3);
        expect(summary.suppressed).toBe(false);
        expect(summary.statements[0]).toMatchObject({ counts: [0, 0, 1, 1, 1], respondents: 3, mean: 4 });
        // nervous 1, 2, 5 keyed to 5, 4, 1.
        expect(summary.statements[1].mean).toBeCloseTo(10 / 3);
        expect(summary.comments.map((c) => c.text)).toEqual(['apple', 'zebra']);
    });

    it('suppresses an anonymous questionnaire below the minimum cohort', () => {
        const few = Array.from({ length: RATING_MIN_COHORT - 1 }, () => attempt(rated(5, 1, 'me')));
        expect(ratingScaleSummary(anonymous, few)).toEqual({
            respondents: RATING_MIN_COHORT - 1,
            suppressed: true,
            statements: [],
            comments: [],
        });
        const enough = [...few, attempt(rated(1, 1))];
        expect(ratingScaleSummary(anonymous, enough).suppressed).toBe(false);
        expect(ratingScaleSummary(survey, few).suppressed).toBe(false);
    });

    it('trends per submission week and hides an anonymous trend when one week is small', () => {
        const week1 = Array.from({ length: 5 }, () => attempt(rated(2, 4), '2026-11-03T09:00:00Z'));
        const week2 = Array.from({ length: 5 }, () => attempt(rated(4, 2), '2026-11-12T09:00:00Z'));
        const trend = ratingScaleTrend(survey, [...week2, ...week1]);
        expect(trend.map((p) => p.week)).toEqual(['2026-11-02', '2026-11-09']);
        expect(trend.map((p) => p.means.enjoy)).toEqual([2, 4]);
        expect(ratingScaleTrend(anonymous, [...week1, ...week2])).toHaveLength(2);
        const lone = attempt(rated(5, 5), '2026-11-20T09:00:00Z');
        expect(ratingScaleTrend(anonymous, [...week1, ...week2, lone])).toEqual([]);
        expect(ratingScaleTrend(survey, [...week1, ...week2, lone])).toHaveLength(3);
    });

    it('knows when a question has been answered', () => {
        expect(questionHasResponses('q', [attempt('')])).toBe(false);
        expect(questionHasResponses('q', [attempt(rated(1, 1))])).toBe(true);
        expect(questionHasResponses('other', [attempt(rated(1, 1))])).toBe(false);
        expect(isAnonymousQuestion(anonymous)).toBe(true);
        expect(isAnonymousQuestion({ ...anonymous, type: 'open' })).toBe(false);
    });
});

describe('anonymous answers in results', () => {
    it('shows a named attempt in full and an anonymous one never', () => {
        const answer = { questionId: 'q', response: rated(4, 2, 'fine') };
        expect(formatGivenAnswer(survey, answer)).toBe('I enjoy speaking.: 4/5 — "fine"; I get nervous.: 2/5');
        const hidden = formatGivenAnswer(anonymous, answer);
        expect(hidden).not.toContain('4/5');
        expect(hidden).not.toContain('fine');
        const test = { id: 't', name: 'T', questions: [anonymous] } as Test;
        expect(buildAnswerRows(test, attempt(answer.response), [anonymous])[0].given).toBe(hidden);
    });
});

describe('rating-scale builder, paper and import', () => {
    it('needs a statement and both end anchors, but no prompt', () => {
        expect(testQuestionIssues({ ...survey, prompt: '' })).toEqual([]);
        expect(
            testQuestionIssues({
                ...survey,
                ratingScale: {
                    ...survey.ratingScale!,
                    statements: [{ id: 'x', text: ' ' }],
                    anchors: { low: '', high: 'A' },
                },
            })
        ).toEqual(['no_rating_statements', 'rating_scale_no_anchors']);
    });

    it('prints the statements with numbers to circle and leaves the answer sheet blank', () => {
        expect(paperInstructions(survey)).toEqual([{ key: 'paper_rating_scale' }]);
        expect(answerSpaceFor(survey)).toEqual({ kind: 'none' });
        expect(ratingScaleBookletData(survey).points[0]).toEqual({ value: 1, anchor: 'Disagree' });
        const html = buildExamBookletHtml(
            {
                id: 't',
                name: 'T',
                questions: [survey],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '',
            } as Test,
            DEFAULT_EXAM_EXPORT_OPTIONS
        );
        expect(html).toContain('1. I enjoy speaking.');
        expect(html).toContain('Not sure');
    });

    it('imports a questionnaire at zero points from a test or bank file', () => {
        const raw = {
            type: 'rating-scale',
            prompt: 'How do you feel?',
            points: 3,
            ratingScale: {
                points: 6,
                anchors: { low: 'No', high: 'Yes' },
                statements: [{ id: 'a', text: 'One' }, { id: 'a', text: 'Two', reverse: true }, { text: '' }, 'x'],
                anonymous: true,
            },
        };
        const fromTest = parseTestJson(JSON.stringify({ name: 'T', questions: [raw] })).tests[0].questions[0];
        expect(fromTest.points).toBe(0);
        expect(fromTest.ratingScale).toMatchObject({ points: 5, anonymous: true, anchors: { low: 'No', high: 'Yes' } });
        const ids = fromTest.ratingScale!.statements.map((s) => s.id);
        expect(ids).toHaveLength(2);
        expect(new Set(ids).size).toBe(2);
        expect(fromTest.ratingScale!.statements[1].reverse).toBe(true);
        const fromBank = parseQuestionBankJson(JSON.stringify({ items: [{ question: raw }] })).items[0]?.question;
        expect(fromBank?.ratingScale?.statements).toHaveLength(2);
        expect(importRatingScale({ statements: [] })).toBeUndefined();
        expect(importRatingScale('x')).toBeUndefined();
    });

    it('converts to and from other types at zero points', () => {
        const made = convertQuestionType({ id: 'n', type: 'open', prompt: 'p', points: 4 }, 'rating-scale').question;
        expect(made.points).toBe(0);
        expect(made.ratingScale?.statements).toHaveLength(1);
        const back = convertQuestionType(survey, 'open');
        expect(back.question.ratingScale).toBeUndefined();
        expect(back.dropped).toEqual(['ratingScale']);
    });
});
