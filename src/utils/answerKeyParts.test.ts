import { describe, expect, it } from 'vitest';
import type { StudentTest, Test, TestQuestion } from '../types';
import {
    adoptionUnitFor,
    canDecideParts,
    decidableParts,
    markPartAnswers,
    markingPhrasePartId,
    markingPointChoice,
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

describe('translation adoption unit', () => {
    const translation: TestQuestion = {
        id: 'tr',
        type: 'translation',
        prompt: 'Translate.',
        points: 3,
        expectedAnswers: ['I // [[read|finished]] the book // yesterday'],
    };
    const response = 'I have finished the novel yesterday.';

    it('gives a missing chunk the words between the chunks found around it', () => {
        expect(decidableParts(translation, response)).toEqual([
            { id: '0:1', given: 'have finished the novel', autoCredit: 0, doubtful: false },
        ]);
        expect(nextPartCredit(translation, 0)).toBe(1);
        expect(canDecideParts(translation)).toBe(true);
    });

    it('cannot tell two neighbouring missing chunks apart', () => {
        expect(decidableParts(translation, 'I have read a novel last week')).toEqual([]);
    });

    it('decides chunks only when they come in a fixed order', () => {
        expect(adoptionUnitFor({ ...translation, chunksOrdered: false })).toBeNull();
        expect(canDecideParts({ ...translation, chunksOrdered: false })).toBe(false);
    });

    it('learns an accepted chunk as one more wording that combines with the other chunks', () => {
        expect(pointsWithPartCredits(translation, response, {})).toBe(2);
        expect(pointsWithPartCredits(translation, response, { '0:1': 1 })).toBe(3);
        const next = withPartCredits(testOf(translation), 'tr', response, { '0:1': 1 });
        expect(next.questions[0].expectedAnswers).toEqual([
            'I // [[read the book|finished the book|have finished the novel]] // yesterday',
        ]);
        expect(withPartCredits(testOf(translation), 'tr', response, { '0:1': 0 })).toEqual(testOf(translation));
    });

    it('rewrites the accepted answer the chunk belongs to, not the first one', () => {
        const two = {
            ...translation,
            expectedAnswers: ['Yesterday // I read the book', translation.expectedAnswers![0]],
        };
        expect(decidableParts(two, response).map((p) => p.id)).toEqual(['1:1']);
        const next = withPartCredits(testOf(two), 'tr', response, { '1:1': 1 });
        expect(next.questions[0].expectedAnswers![0]).toBe('Yesterday // I read the book');
        expect(next.questions[0].expectedAnswers![1]).toContain('have finished the novel');
    });

    it('gives other undecided answers with the same words for the chunk the new score', () => {
        const next = withPartCredits(testOf(translation), 'tr', response, { '0:1': 1 });
        const result = markPartAnswers(
            next,
            next.questions[0],
            response,
            [
                attempt('same', 'tr', 'I Have finished the novel, yesterday'),
                attempt('other', 'tr', 'I saw the book yesterday'),
            ],
            undefined,
            ['0:1']
        );
        expect(result.matched).toBe(1);
        expect(result.attempts[0].id).toBe('same');
        expect(result.attempts[0].answers[0].pointsEarned).toBe(3);
    });
});

describe('dictogloss adoption unit', () => {
    const dg: TestQuestion = {
        id: 'dg',
        type: 'dictogloss',
        prompt: 'Listen, take notes, then write.',
        points: 2,
        contentLanguage: 'en',
        markingPoints: [
            { id: 'rain', accept: ['rained'] },
            { id: 'moved', accept: ['moved'] },
        ],
    };
    // The notes hold "moved"; only the text counts, so that point is still missing.
    const response = JSON.stringify({
        notes: 'rain, moved',
        text: 'It poured all weekend and it rained.',
        writing: true,
    });
    const poured = markingPhrasePartId('moved', 'poured');

    it('reads the points from the written text, never the notes', () => {
        expect(adoptionUnitFor(dg)?.partsOf(dg, response)).toEqual([
            { id: 'rain', given: 'rained', autoCredit: 1, doubtful: false },
            { id: 'moved', given: '', autoCredit: 0, doubtful: false },
        ]);
        expect(canDecideParts(dg)).toBe(true);
        expect(pointsWithPartCredits(dg, response, {})).toBe(1);
        expect(pointsWithPartCredits(dg, response, { [poured]: 1 })).toBe(2);
    });

    it('learns a phrase selected in the text', () => {
        const next = withPartCredits(testOf(dg), 'dg', response, { [poured]: 1 });
        expect(next.questions[0].markingPoints?.[1].accept).toEqual(['moved', 'poured']);
    });
});

describe('marking-points adoption unit', () => {
    const reasons: TestQuestion = {
        id: 'mp',
        type: 'marking-points',
        prompt: 'Give two reasons why the Romans built roads.',
        points: 2,
        markingMax: 2,
        contentLanguage: 'en',
        markingPoints: [
            { id: 'army', accept: ['soldiers', 'army'] },
            { id: 'trade', accept: ['trade'] },
        ],
    };
    const response = 'The soldiers could march fast. Merchants could sell their goods.';
    const sell = markingPhrasePartId('trade', 'sell their goods');

    it('gives a found point the phrase that matched, and a missed one nothing until a phrase is selected', () => {
        expect(adoptionUnitFor(reasons)?.partsOf(reasons, response)).toEqual([
            { id: 'army', given: 'soldiers', autoCredit: 1, doubtful: false },
            { id: 'trade', given: '', autoCredit: 0, doubtful: false },
        ]);
        expect(adoptionUnitFor(reasons)?.partsOf(reasons, response, [sell])?.[1]).toEqual({
            id: sell,
            given: 'sell their goods',
            autoCredit: 0,
            doubtful: false,
        });
        expect(
            adoptionUnitFor(reasons)?.partsOf(reasons, response, [markingPhrasePartId('trade', 'ships')])?.[1].id
        ).toBe('trade');
        expect(canDecideParts(reasons)).toBe(true);
        expect(nextPartCredit(reasons, 0)).toBe(0.5);
        expect(nextPartCredit({ ...reasons, partialCredit: false }, 0)).toBe(1);
    });

    it('scores ticks, unticks and half marks per point, within the cap', () => {
        expect(pointsWithPartCredits(reasons, response, {})).toBe(1);
        expect(pointsWithPartCredits(reasons, response, { trade: 1 })).toBe(2);
        expect(pointsWithPartCredits(reasons, response, { [sell]: 0.5 })).toBe(1.5);
        expect(pointsWithPartCredits(reasons, response, { army: 0 })).toBe(0);
        expect(pointsWithPartCredits({ ...reasons, markingMax: 1 }, response, { trade: 1 })).toBe(2);
        expect(markingPointChoice({ trade: 1, [sell]: 0.5 }, 'trade')).toBe(0.5);
        expect(markingPointChoice({}, 'trade')).toBeUndefined();
    });

    it('learns a selected phrase as one more phrasing of its point, at full credit only', () => {
        const next = withPartCredits(testOf(reasons), 'mp', response, { [sell]: 1 });
        expect(next.questions[0].markingPoints?.[1].accept).toEqual(['trade', 'sell their goods']);
        expect(withPartCredits(testOf(reasons), 'mp', response, { [sell]: 0.5 })).toEqual(testOf(reasons));
        expect(withPartCredits(testOf(reasons), 'mp', response, { trade: 1 })).toEqual(testOf(reasons));
    });

    it('gives other undecided answers that contain the phrase the new score', () => {
        const next = withPartCredits(testOf(reasons), 'mp', response, { [sell]: 1 });
        const result = markPartAnswers(
            next,
            next.questions[0],
            response,
            [
                attempt('same', 'mp', 'An army moved on them. Traders could Sell their goods.'),
                attempt('other', 'mp', 'An army moved on them.'),
            ],
            undefined,
            [sell]
        );
        expect(result.matched).toBe(1);
        expect(result.attempts[0].id).toBe('same');
        expect(result.attempts[0].answers[0].pointsEarned).toBe(2);
    });
});

describe('types judged as a whole', () => {
    it('have no adoption unit', () => {
        expect(adoptionUnitFor({ id: 's', type: 'short-answer', prompt: 'p', points: 1 })).toBeNull();
        expect(decidableParts({ id: 's', type: 'short-answer', prompt: 'p', points: 1 }, 'x')).toEqual([]);
    });
});
