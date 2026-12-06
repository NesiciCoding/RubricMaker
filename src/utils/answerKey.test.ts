import { describe, expect, it } from 'vitest';
import type { StudentTest, Test, TestAnswer, TestQuestion } from '../types';
import {
    acceptedAnswersOf,
    canAdoptAnswer,
    markAdoptedAnswersCorrect,
    markMatchingAnswersCorrect,
    normaliseAnswer,
    withAcceptedAnswer,
    withAdoptedAnswer,
    markClozeGapAnswers,
    pointsWithGapCredits,
    withAdoptedMarks,
    withClozeGapCredits,
} from './answerKey';
import { clozeGapCredits, scoreCloze } from '../../supabase/functions/_shared/testScoring';
import { autoGradeVerdict, autoScoreResponse } from '../../supabase/functions/_shared/testScoring';

const shortAnswer: TestQuestion = {
    id: 'q1',
    type: 'short-answer',
    prompt: 'Capital of France?',
    points: 2,
    expectedAnswers: ['Paris'],
};

const open: TestQuestion = { id: 'q2', type: 'open', prompt: 'Explain why.', points: 5 };

const test: Test = {
    id: 'test',
    name: 'Capitals',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    questions: [shortAnswer, open],
};

function attempt(id: string, studentId: string, answers: TestAnswer[]): StudentTest {
    return {
        id,
        testId: 'test',
        studentId,
        answers,
        status: 'submitted',
        startedAt: '2026-01-01T09:00:00.000Z',
    };
}

describe('canAdoptAnswer', () => {
    it('only offers free-text question types', () => {
        expect(canAdoptAnswer(shortAnswer)).toBe(true);
        expect(canAdoptAnswer(open)).toBe(true);
        expect(canAdoptAnswer({ ...shortAnswer, type: 'key-word-transformation' })).toBe(true);
        expect(canAdoptAnswer({ ...shortAnswer, type: 'multiple-choice' })).toBe(false);
        expect(canAdoptAnswer({ ...shortAnswer, type: 'cloze' })).toBe(true);
        expect(canAdoptAnswer({ ...shortAnswer, type: 'cloze-dropdown' })).toBe(true);
    });
});

describe('normaliseAnswer', () => {
    it('ignores case and runs of whitespace', () => {
        expect(normaliseAnswer('  The   CAT sat ')).toBe('the cat sat');
    });
});

describe('acceptedAnswersOf', () => {
    it('falls back to the single expected answer', () => {
        expect(acceptedAnswersOf({ ...shortAnswer, expectedAnswers: undefined, expectedAnswer: 'Paris' })).toEqual([
            'Paris',
        ]);
        expect(acceptedAnswersOf(open)).toEqual([]);
    });
});

describe('withAcceptedAnswer', () => {
    it('appends the trimmed answer and stamps the test as edited', () => {
        const next = withAcceptedAnswer(test, 'q1', '  Lyon ');
        expect(next).not.toBe(test);
        expect(next.questions[0].expectedAnswers).toEqual(['Paris', 'Lyon']);
        expect(next.questions[1]).toBe(open);
        expect(next.updatedAt).toBeTruthy();
    });

    it('treats a differently cased or spaced copy as already present', () => {
        expect(withAcceptedAnswer(test, 'q1', ' paris ')).toBe(test);
    });

    it('is a no-op for an empty answer or an unknown question', () => {
        expect(withAcceptedAnswer(test, 'q1', '   ')).toBe(test);
        expect(withAcceptedAnswer(test, 'missing', 'Lyon')).toBe(test);
    });

    it('keeps an open question answer in the same list', () => {
        const next = withAcceptedAnswer(test, 'q2', 'Because it rained.');
        expect(next.questions[1].expectedAnswers).toEqual(['Because it rained.']);
    });
});

describe('markMatchingAnswersCorrect', () => {
    it('awards full points to an exact match, ignoring case and spacing', () => {
        const other = attempt('st2', 's2', [{ questionId: 'q1', response: '  paris ' }]);
        const result = markMatchingAnswersCorrect(test, 'q1', 'Paris', [other]);
        expect(result.matched).toBe(1);
        expect(result.attempts[0].answers[0].pointsEarned).toBe(2);
        expect(result.attempts[0].status).toBe('graded');
        expect(result.attempts[0].rawTotalPoints).toBe(2);
    });

    it('leaves a different answer, a decided answer and the source submission alone', () => {
        const wrong = attempt('st2', 's2', [{ questionId: 'q1', response: 'London' }]);
        const decided = attempt('st3', 's3', [{ questionId: 'q1', response: 'Paris', pointsEarned: 0 }]);
        const source = attempt('st4', 's4', [{ questionId: 'q1', response: 'Paris' }]);
        const result = markMatchingAnswersCorrect(test, 'q1', 'Paris', [wrong, decided, source], 'st4');
        expect(result.matched).toBe(0);
        expect(result.attempts).toEqual([]);
    });

    it('only rewrites the latest answer for the question in an attempt', () => {
        const retried = attempt('st2', 's2', [
            { questionId: 'q1', response: 'London' },
            { questionId: 'q1', response: 'Paris' },
        ]);
        const result = markMatchingAnswersCorrect(test, 'q1', 'Paris', [retried]);
        expect(result.attempts[0].answers[0].pointsEarned).toBeUndefined();
        expect(result.attempts[0].answers[1].pointsEarned).toBe(2);
    });

    it('does nothing without a usable question or points', () => {
        expect(markMatchingAnswersCorrect(test, 'missing', 'Paris', [])).toEqual({ attempts: [], matched: 0 });
        expect(markMatchingAnswersCorrect(test, 'q1', '   ', [])).toEqual({ attempts: [], matched: 0 });
        const noPoints: Test = { ...test, questions: [{ ...shortAnswer, points: 0 }] };
        expect(markMatchingAnswersCorrect(noPoints, 'q1', 'Paris', [])).toEqual({ attempts: [], matched: 0 });
    });
});

describe('cloze answer-key adoption', () => {
    const cloze: TestQuestion = {
        id: 'c1',
        type: 'cloze',
        prompt: 'She {{has}} a {{cat|kitten}}.',
        points: 2,
    };
    const clozeBank: TestQuestion = { ...cloze, id: 'c2', type: 'cloze-bank' };
    const clozeTest: Test = { ...test, questions: [cloze, clozeBank] };

    it('offers adoption for every gap type, dropdown included', () => {
        expect(canAdoptAnswer(cloze)).toBe(true);
        expect(canAdoptAnswer(clozeBank)).toBe(true);
        expect(canAdoptAnswer({ ...cloze, type: 'cloze-dropdown' })).toBe(true);
    });

    it('adds each typed gap answer as an extra alternative', () => {
        const next = withAdoptedAnswer(clozeTest, 'c1', JSON.stringify({ 0: 'had', 1: 'kitty' }));
        expect(next.questions[0].prompt).toBe('She {{has|had}} a {{cat|kitten|kitty}}.');
        expect(next.questions[1]).toBe(clozeBank);
    });

    it('leaves an answer already accepted alone, ignoring case and spacing', () => {
        expect(withAdoptedAnswer(clozeTest, 'c1', JSON.stringify({ 0: ' HAS ', 1: 'Cat' }))).toBe(clozeTest);
    });

    it('skips gaps the student left blank', () => {
        const next = withAdoptedAnswer(clozeTest, 'c1', JSON.stringify({ 0: '', 1: 'kitty' }));
        expect(next.questions[0].prompt).toBe('She {{has}} a {{cat|kitten|kitty}}.');
    });

    it('routes a short answer to the accepted-answer list', () => {
        expect(withAdoptedAnswer(test, 'q1', 'Lyon').questions[0].expectedAnswers).toEqual(['Paris', 'Lyon']);
    });

    it('marks other students whose gaps all match exactly', () => {
        const next = withAdoptedAnswer(clozeTest, 'c1', JSON.stringify({ 0: 'had', 1: 'kitty' }));
        const other = attempt('st2', 's2', [{ questionId: 'c1', response: JSON.stringify({ 0: 'had', 1: 'kitty' }) }]);
        const result = markAdoptedAnswersCorrect(next, 'c1', JSON.stringify({ 0: 'had', 1: 'kitty' }), [other]);
        expect(result.matched).toBe(1);
        expect(result.attempts[0].answers[0].pointsEarned).toBe(2);
        expect(result.attempts[0].rawTotalPoints).toBe(2);
    });

    it('does not mark a response where only some gaps match', () => {
        const other = attempt('st2', 's2', [{ questionId: 'c1', response: JSON.stringify({ 0: 'had', 1: 'cat' }) }]);
        expect(
            markAdoptedAnswersCorrect(clozeTest, 'c1', JSON.stringify({ 0: 'had', 1: 'kitty' }), [other]).matched
        ).toBe(0);
    });

    it('routes matching by question type and ignores an answerless response', () => {
        const other = attempt('st2', 's2', [{ questionId: 'q1', response: 'Paris' }]);
        expect(markAdoptedAnswersCorrect(test, 'q1', 'Paris', [other]).matched).toBe(1);
        expect(markAdoptedAnswersCorrect(clozeTest, 'c1', '{}', [other])).toEqual({ attempts: [], matched: 0 });
        expect(markAdoptedAnswersCorrect(test, 'missing', 'x', [other])).toEqual({ attempts: [], matched: 0 });
    });
});

describe('partial answers', () => {
    it('records a below-full grade and scores that answer the same way next time', () => {
        const next = withAdoptedMarks(test, 'q1', ' Lyon ', 1);
        expect(next.questions[0].partialAnswers).toEqual([{ answer: 'Lyon', points: 1 }]);
        expect(next.questions[0].expectedAnswers).toEqual(['Paris']);
        const q = next.questions[0];
        expect(autoScoreResponse(q, 'lyon')).toBe(1);
        expect(autoGradeVerdict(q, 'lyon')).toMatchObject({ score: 1, confident: true });
    });

    it('updates the points of an answer that was already recorded', () => {
        const once = withAdoptedMarks(test, 'q1', 'Lyon', 1);
        expect(withAdoptedMarks(once, 'q1', 'lyon', 1)).toBe(once);
        expect(withAdoptedMarks(once, 'q1', 'lyon', 0).questions[0].partialAnswers).toEqual([
            { answer: 'lyon', points: 0 },
        ]);
    });

    it('lets full marks supersede an earlier partial grade', () => {
        const partial = withAdoptedMarks(test, 'q1', 'Lyon', 1);
        const full = withAdoptedMarks(partial, 'q1', 'Lyon', 2);
        expect(full.questions[0].expectedAnswers).toEqual(['Paris', 'Lyon']);
        expect(full.questions[0].partialAnswers).toBeUndefined();
    });

    it('does not record an answer that is already fully accepted', () => {
        expect(withAdoptedMarks(test, 'q1', 'paris', 1)).toBe(test);
    });

    it('marks matching undecided answers with the partial points', () => {
        const graded = withAdoptedMarks(test, 'q1', 'Lyon', 1);
        const { attempts, matched } = markAdoptedAnswersCorrect(
            graded,
            'q1',
            'Lyon',
            [attempt('a', 's1', [{ questionId: 'q1', response: 'lyon' }])],
            undefined,
            1
        );
        expect(matched).toBe(1);
        expect(attempts[0].answers[0].pointsEarned).toBe(1);
    });
});

describe('partial answers without a key', () => {
    it('scores and auto-confirms a recorded partial on a short answer that has no expected answer', () => {
        const bare: TestQuestion = { id: 'qb', type: 'short-answer', prompt: 'Name a city', points: 2 };
        const next = withAdoptedMarks({ ...test, questions: [bare] }, 'qb', 'Lyon', 1);
        const q = next.questions[0];
        expect(autoScoreResponse(q, 'lyon')).toBe(1);
        expect(autoGradeVerdict(q, 'lyon')).toMatchObject({ score: 1, confident: true });
        expect(autoGradeVerdict(q, 'Paris')).toMatchObject({ confident: false, reason: 'no-answer-model' });
    });
});

describe('cloze partial answers', () => {
    const cloze: TestQuestion = {
        id: 'qc',
        type: 'cloze',
        prompt: 'She {{went}} to {{school}}.',
        points: 2,
    };
    const clozeTest: Test = { ...test, questions: [cloze] };
    const response = JSON.stringify({ 0: 'goed', 1: 'school' });

    it('spreads the surplus over the gaps counted wrong and scores them next time', () => {
        const next = withAdoptedMarks(clozeTest, 'qc', response, 1.5);
        expect(next.questions[0].gapPartials).toEqual([{ gap: 0, answer: 'goed', credit: 0.5 }]);
        expect(clozeGapCredits(next.questions[0], response)).toEqual([0.5, 1]);
        expect(scoreCloze(next.questions[0], response)).toBe(1.5);
    });

    it('records the answer as plainly wrong when the teacher confirms the auto-score', () => {
        const next = withAdoptedMarks(clozeTest, 'qc', response, 1);
        expect(next.questions[0].gapPartials).toEqual([{ gap: 0, answer: 'goed', credit: 0 }]);
        expect(autoGradeVerdict(next.questions[0], response).confident).toBe(true);
    });

    it('leaves the key alone when the teacher awards less than the auto-score', () => {
        expect(withAdoptedMarks(clozeTest, 'qc', response, 0.5)).toBe(clozeTest);
    });

    it('applies the new key to other undecided answers with the same gap answer', () => {
        const next = withAdoptedMarks(clozeTest, 'qc', response, 1.5);
        const { attempts, matched } = markAdoptedAnswersCorrect(
            next,
            'qc',
            response,
            [
                attempt('a', 's1', [{ questionId: 'qc', response: JSON.stringify({ 0: 'Goed', 1: 'home' }) }]),
                attempt('b', 's2', [{ questionId: 'qc', response: JSON.stringify({ 0: 'xx', 1: 'school' }) }]),
            ],
            undefined,
            1.5
        );
        expect(matched).toBe(1);
        expect(attempts[0].answers[0].pointsEarned).toBe(0.5);
    });
});

describe('per-gap credit choices', () => {
    const cloze: TestQuestion = { id: 'qg', type: 'cloze', prompt: '{{a}} {{b}} {{c}} {{d}}', points: 4 };
    const gapTest: Test = { ...test, questions: [cloze] };
    const response = JSON.stringify({ 0: 'a', 1: 'bb', 2: 'cc', 3: 'd' });

    it('prices the points box from the chosen credits', () => {
        expect(pointsWithGapCredits(cloze, response, {})).toBe(2);
        expect(pointsWithGapCredits(cloze, response, { 1: 0.5 })).toBe(2.5);
        expect(pointsWithGapCredits(cloze, response, { 1: 1, 2: 0.5 })).toBe(3.5);
    });

    it('credits only the gap the teacher picked', () => {
        const next = withClozeGapCredits(gapTest, 'qg', response, { 1: 0.5, 2: 0 });
        expect(next.questions[0].gapPartials).toEqual([
            { gap: 1, answer: 'bb', credit: 0.5 },
            { gap: 2, answer: 'cc', credit: 0 },
        ]);
        expect(scoreCloze(next.questions[0], response)).toBe(2.5);
    });

    it('adds a fully credited gap answer as an accepted alternative', () => {
        const next = withClozeGapCredits(gapTest, 'qg', response, { 1: 1 });
        expect(next.questions[0].prompt).toContain('b|bb');
        expect(scoreCloze(next.questions[0], response)).toBe(3);
    });

    it('re-scores other students who gave the same answer in a chosen gap', () => {
        const next = withClozeGapCredits(gapTest, 'qg', response, { 1: 0.5 });
        const { attempts, matched } = markClozeGapAnswers(
            next,
            next.questions[0],
            response,
            [
                attempt('a', 's1', [
                    { questionId: 'qg', response: JSON.stringify({ 0: 'a', 1: 'bb', 2: 'x', 3: 'd' }) },
                ]),
                attempt('b', 's2', [
                    { questionId: 'qg', response: JSON.stringify({ 0: 'a', 1: 'zz', 2: 'c', 3: 'd' }) },
                ]),
            ],
            undefined,
            [1]
        );
        expect(matched).toBe(1);
        expect(attempts[0].answers[0].pointsEarned).toBe(2.5);
    });

    it('revises an already recorded gap partial when the teacher changes the points', () => {
        const once = withAdoptedMarks(gapTest, 'qg', response, 2.5);
        expect(once.questions[0].gapPartials).toEqual([
            { gap: 1, answer: 'bb', credit: 0.25 },
            { gap: 2, answer: 'cc', credit: 0.25 },
        ]);
        const revised = withAdoptedMarks(once, 'qg', response, 3);
        expect(scoreCloze(revised.questions[0], response)).toBe(3);
        expect(revised.questions[0].gapPartials).toHaveLength(2);
    });

    it('keeps huge gap weights from producing NaN', () => {
        const heavy: Test = { ...test, questions: [{ ...cloze, gapWeights: [1e308, 1e308, 1e308, 1e308] }] };
        expect(pointsWithGapCredits(heavy.questions[0], response, { 1: 0.5 })).toBe(2.5);
        const next = withAdoptedMarks(heavy, 'qg', response, 3);
        expect(next.questions[0].gapPartials?.every((p) => Number.isFinite(p.credit))).toBe(true);
    });

    it('leaves answers that still have a near-miss gap in the queue', () => {
        const typo: TestQuestion = { id: 'qt', type: 'cloze', prompt: '{{went}} {{school}}', points: 2 };
        const typoTest: Test = { ...test, questions: [typo] };
        const source = JSON.stringify({ 0: 'goed', 1: 'school' });
        const next = withAdoptedMarks(typoTest, 'qt', source, 1.5);
        const { matched } = markClozeGapAnswers(
            next,
            next.questions[0],
            source,
            [attempt('a', 's1', [{ questionId: 'qt', response: JSON.stringify({ 0: 'goed', 1: 'schoo' }) }])],
            undefined,
            [0]
        );
        expect(matched).toBe(0);
    });
});

describe('letter-tile spelling adoption', () => {
    const spelling: TestQuestion = {
        id: 'sp',
        type: 'sentence-builder',
        prompt: 'Spell it.',
        points: 2,
        builderUnit: 'letter',
        sentenceTargets: ['colour'],
    };
    const spellTest: Test = { ...test, questions: [spelling] };
    const color = JSON.stringify([...'color']);

    it('offers full-marks adoption only, and never for word tiles', () => {
        expect(canAdoptAnswer(spelling)).toBe(true);
        expect(canAdoptAnswer({ ...spelling, builderUnit: undefined })).toBe(false);
        expect(withAdoptedMarks(spellTest, 'sp', color, 1)).toBe(spellTest);
    });

    it('adds the spelled word as an accepted spelling, once, so it then scores in full', () => {
        const next = withAdoptedAnswer(spellTest, 'sp', color);
        const adopted = next.questions[0];
        expect(adopted.sentenceTargets).toEqual(['colour', 'color']);
        expect(autoGradeVerdict(adopted, color)).toEqual({ score: 2, confident: true });
        expect(withAdoptedAnswer(next, 'sp', JSON.stringify(['C', 'o', 'l', 'o', 'r']))).toBe(next);
    });

    it('marks other students who spelled the same word, by tiles or on paper', () => {
        const adopted = withAdoptedAnswer(spellTest, 'sp', color);
        const { matched } = markAdoptedAnswersCorrect(adopted, 'sp', color, [
            attempt('a1', 's1', [{ questionId: 'sp', response: color }]),
            attempt('a2', 's2', [{ questionId: 'sp', response: JSON.stringify(['Color']) }]),
            attempt('a3', 's3', [{ questionId: 'sp', response: JSON.stringify([...'colr']) }]),
        ]);
        expect(matched).toBe(2);
    });
});
