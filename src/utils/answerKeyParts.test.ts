import { describe, expect, it } from 'vitest';
import type { StudentTest, Test, TestQuestion } from '../types';
import {
    adoptionUnitFor,
    canDecideParts,
    decidableParts,
    markPartAnswers,
    nextPartCredit,
    pointsWithPartCredits,
    withPartCredits,
} from './answerKeyParts';
import { pointsWithGapCredits, withClozeGapCredits } from './answerKey';

const cloze: TestQuestion = {
    id: 'c',
    type: 'cloze',
    prompt: 'I {{went}} home and {{ate}} dinner.',
    points: 2,
};

const verbs: TestQuestion = {
    id: 'pt',
    type: 'paradigm-table',
    prompt: 'Verbs',
    points: 2,
    paradigmColumns: [
        { id: 'inf', label: 'Infinitive' },
        { id: 'past', label: 'Past' },
    ],
    paradigmRows: [
        { id: 'dream', cells: { inf: { given: 'dream' }, past: { accept: ['dreamt'] } } },
        { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] } } },
    ],
};

const testOf = (question: TestQuestion): Test => ({ id: 't', name: 'T', questions: [question] }) as unknown as Test;

const attempt = (id: string, questionId: string, response: string, pointsEarned?: number): StudentTest => ({
    id,
    testId: 't',
    studentId: id,
    status: 'submitted',
    startedAt: '2026-01-01T00:00:00Z',
    answers: [{ questionId, response, ...(pointsEarned === undefined ? {} : { pointsEarned }) }],
});

describe('cloze adoption unit', () => {
    const response = JSON.stringify({ 0: 'went', 1: 'eated' });

    it('splits an answer into its gaps, with the auto credit of each', () => {
        expect(adoptionUnitFor(cloze)!.partsOf(cloze, response)).toEqual([
            { id: '0', given: 'went', autoCredit: 1, doubtful: false },
            { id: '1', given: 'eated', autoCredit: 0, doubtful: false },
        ]);
        expect(decidableParts(cloze, response).map((p) => p.id)).toEqual(['1']);
    });

    it('scores and learns exactly as the gap-credit functions it replaces', () => {
        expect(pointsWithPartCredits(cloze, response, { 1: 0.5 })).toBe(
            pointsWithGapCredits(cloze, response, { 1: 0.5 })
        );
        const test = testOf(cloze);
        expect(withPartCredits(test, 'c', response, { 1: 1 }).questions[0].prompt).toBe(
            withClozeGapCredits(test, 'c', response, { 1: 1 }).questions[0].prompt
        );
        expect(withPartCredits(test, 'c', response, { 1: 0.5 }).questions[0].gapPartials).toEqual(
            withClozeGapCredits(test, 'c', response, { 1: 0.5 }).questions[0].gapPartials
        );
    });

    it('is not judged part by part while a gap has no answer model', () => {
        expect(adoptionUnitFor(cloze)!.partsOf({ ...cloze, prompt: 'I {{}} home.' }, '{}')).toBeNull();
    });

    it('cycles none → half → full, and none ↔ full without partial credit', () => {
        expect([0, 0.5, 1].map((c) => nextPartCredit(cloze, c))).toEqual([0.5, 1, 0]);
        const strict = { ...cloze, partialCredit: false };
        expect([0, 1].map((c) => nextPartCredit(strict, c))).toEqual([1, 0]);
        expect(canDecideParts(strict)).toBe(false);
    });
});

describe('paradigm-table adoption unit', () => {
    const response = '{"dream:past":"dreamed","go:past":"went"}';

    it('splits an answer into its gap cells and only decides them right or wrong', () => {
        expect(decidableParts(verbs, response)).toEqual([
            // Close to "dreamt": the near miss that queued the answer.
            { id: 'dream:past', given: 'dreamed', autoCredit: 0, doubtful: true },
        ]);
        expect(nextPartCredit(verbs, 0)).toBe(1);
        expect(canDecideParts(verbs)).toBe(true);
    });

    it('recalculates the total and learns an accepted cell as one more accepted form', () => {
        expect(pointsWithPartCredits(verbs, response, {})).toBe(1);
        expect(pointsWithPartCredits(verbs, response, { 'dream:past': 1 })).toBe(2);
        const next = withPartCredits(testOf(verbs), 'pt', response, { 'dream:past': 1 });
        expect(next.questions[0].paradigmRows![0].cells.past.accept).toEqual(['dreamt', 'dreamed']);
        // A wrong verdict leaves the key alone: there is no partial to record.
        expect(withPartCredits(testOf(verbs), 'pt', response, { 'dream:past': 0 })).toEqual(testOf(verbs));
    });

    it('gives other undecided answers with the same cell the new score, and never overwrites a decision', () => {
        const next = withPartCredits(testOf(verbs), 'pt', response, { 'dream:past': 1 });
        const question = next.questions[0];
        const result = markPartAnswers(
            next,
            question,
            response,
            [
                attempt('self', 'pt', response),
                attempt('same', 'pt', '{"dream:past":"Dreamed","go:past":"goed"}'),
                attempt('decided', 'pt', '{"dream:past":"dreamed","go:past":"went"}', 0),
                attempt('other', 'pt', '{"dream:past":"dremt","go:past":"went"}'),
            ],
            'self',
            ['dream:past']
        );
        expect(result.matched).toBe(1);
        expect(result.attempts[0].id).toBe('same');
        expect(result.attempts[0].answers[0].pointsEarned).toBe(1);
    });

    it('keeps an answer in the queue when another of its cells is still a near miss', () => {
        const next = withPartCredits(testOf(verbs), 'pt', response, { 'dream:past': 1 });
        const result = markPartAnswers(
            next,
            next.questions[0],
            response,
            [attempt('close', 'pt', '{"dream:past":"dreamed","go:past":"wnet"}')],
            undefined,
            ['dream:past']
        );
        expect(result.matched).toBe(0);
    });
});

describe('types judged as a whole', () => {
    it('have no adoption unit', () => {
        expect(adoptionUnitFor({ id: 's', type: 'short-answer', prompt: 'p', points: 1 })).toBeNull();
        expect(decidableParts({ id: 's', type: 'short-answer', prompt: 'p', points: 1 }, 'x')).toEqual([]);
    });
});
