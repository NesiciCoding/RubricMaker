import { describe, expect, it } from 'vitest';
import type { StudentTest, Test, TestQuestion } from '../types';
import { addPartSource, evidenceCount, partEvidence, partTaggedItems, questionGrammarEvidence } from './partEvidence';
import { getStudentGrammarOverview, getTestGrammarBreakdown } from './grammarStandardAggregator';
import { getStudentMasteryProfile } from './masteryProfileAggregator';

const PAST = 'gr-past-simple-irregular';
const PERFECT = 'gr-present-perfect-simple';
const OTHER = 'gr-present-simple-affirmative';

const paradigm: TestQuestion = {
    id: 'p',
    type: 'paradigm-table',
    prompt: 'Fill in the forms.',
    points: 4,
    linkedGrammarItemIds: [PAST, PERFECT, OTHER],
    paradigmColumns: [
        { id: 'inf', label: 'Infinitive' },
        { id: 'past', label: 'Past simple', grammarItemId: PAST },
        { id: 'pp', label: 'Past participle', grammarItemId: PERFECT },
    ],
    paradigmRows: [
        { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] }, pp: { accept: ['gone'] } } },
        { id: 'see', cells: { inf: { given: 'see' }, past: { accept: ['saw'] }, pp: { accept: ['seen'] } } },
    ],
};
// Both past forms right; one participle wrong.
const paradigmResponse = JSON.stringify({ 'go:past': 'went', 'go:pp': 'goed', 'see:past': 'saw', 'see:pp': 'seen' });

const translation: TestQuestion = {
    id: 'tr',
    type: 'translation',
    prompt: 'Translate.',
    points: 3,
    linkedGrammarItemIds: [PERFECT],
    translationSource: 'Ik heb het boek gelezen.',
    expectedAnswers: ['I // have read // the book', 'I have finished the book'],
    translationChunkGrammarIds: ['', PERFECT, ''],
};

const marking: TestQuestion = {
    id: 'mp',
    type: 'marking-points',
    prompt: 'Two reasons.',
    points: 2,
    linkedGrammarItemIds: [PAST],
    markingPoints: [
        { id: 'energy', accept: ['energy'] },
        { id: 'sugar', label: 'Sugar', accept: ['sugar', 'glucose'], grammarItemId: PAST },
    ],
};

describe('partEvidence', () => {
    it('reads each tagged paradigm gap as a share of the question', () => {
        const parts = partEvidence(paradigm, { response: paradigmResponse });
        expect(parts).toHaveLength(4);
        expect(parts.every((p) => p.weight === 0.25)).toBe(true);
        expect(parts.map((p) => [p.grammarItemId, p.credit])).toEqual([
            [PAST, 1],
            [PERFECT, 0],
            [PAST, 1],
            [PERFECT, 1],
        ]);
        expect(parts[1].source).toEqual({ kind: 'paradigm-column', label: 'Past participle' });
    });

    it('follows a teacher’s full or zero mark over the parts', () => {
        expect(
            partEvidence(paradigm, { response: paradigmResponse, pointsEarned: 4 }).every((p) => p.credit === 1)
        ).toBe(true);
        expect(
            partEvidence(paradigm, { response: paradigmResponse, pointsEarned: 0 }).every((p) => p.credit === 0)
        ).toBe(true);
        expect(partEvidence(paradigm, { response: paradigmResponse, pointsEarned: 2 })[1].credit).toBe(0);
    });

    it('ignores a tag that is not one of the question’s grammar links', () => {
        const unlinked = { ...paradigm, linkedGrammarItemIds: [OTHER] };
        expect(partEvidence(unlinked, { response: paradigmResponse })).toEqual([]);
        expect(partTaggedItems(unlinked).size).toBe(0);
    });

    it('reads a translation chunk and a marking point', () => {
        const [chunk] = partEvidence(translation, { response: 'I have read the book' });
        expect(chunk).toMatchObject({ grammarItemId: PERFECT, credit: 1, weight: 1 });
        expect(chunk.source).toEqual({ kind: 'translation-chunk', label: 'have read' });
        expect(partEvidence(translation, { response: 'I read the book' })[0].credit).toBe(0);

        const [point] = partEvidence(marking, { response: 'Plants make glucose.' });
        expect(point).toMatchObject({ grammarItemId: PAST, credit: 1, weight: 1 });
        expect(point.source).toEqual({ kind: 'marking-point', label: 'Sugar' });
    });

    it('gives chunk tags the whole answer’s result when another accepted translation is chunked differently', () => {
        expect(partEvidence(translation, { response: 'I have finished the book' })[0].credit).toBe(1);
    });
});

describe('questionGrammarEvidence', () => {
    it('replaces the question-level attempt for part-tagged items and keeps it for the rest', () => {
        const evidence = questionGrammarEvidence(paradigm, { response: paradigmResponse }, 3);
        expect(evidence.filter((e) => e.itemId === OTHER)).toEqual([{ itemId: OTHER, attempts: 1, correct: 0 }]);
        const sum = (id: string) =>
            evidence
                .filter((e) => e.itemId === id)
                .reduce((acc, e) => ({ attempts: acc.attempts + e.attempts, correct: acc.correct + e.correct }), {
                    attempts: 0,
                    correct: 0,
                });
        expect(sum(PAST)).toEqual({ attempts: 0.5, correct: 0.5 });
        expect(sum(PERFECT)).toEqual({ attempts: 0.5, correct: 0.25 });
    });

    it('is the old whole-question evidence for a question without part tags', () => {
        const plain: TestQuestion = {
            id: 'q',
            type: 'short-answer',
            prompt: 'x',
            points: 1,
            linkedGrammarItemIds: [OTHER],
        };
        expect(questionGrammarEvidence(plain, { response: 'x' }, 1)).toEqual([
            { itemId: OTHER, attempts: 1, correct: 1 },
        ]);
    });
});

describe('helpers', () => {
    it('rounds to one decimal and keeps distinct sources', () => {
        expect(evidenceCount(0.25 + 0.5)).toBe(0.8);
        expect(evidenceCount(2)).toBe(2);
        const list = [{ kind: 'marking-point' as const, label: 'A' }];
        addPartSource(list, { kind: 'marking-point', label: 'A' });
        addPartSource(list, undefined);
        addPartSource(list, { kind: 'paradigm-column', label: 'A' });
        expect(list).toHaveLength(2);
    });
});

describe('aggregators with part evidence', () => {
    const test: Test = {
        id: 't1',
        name: 'Verbs',
        questions: [paradigm],
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: '2026-01-01T00:00:00.000Z',
    };
    const studentTests: StudentTest[] = [
        {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: [{ questionId: 'p', response: paradigmResponse }],
            status: 'graded',
            startedAt: '2026-01-01T00:00:00.000Z',
        },
    ];

    it('splits the student overview by part, with the parts listed', () => {
        const overview = getStudentGrammarOverview('s1', {
            tests: [test],
            studentTests,
            rubrics: [],
            studentRubrics: [],
        });
        const past = overview.standards.find((row) => row.itemId === PAST)!;
        const perfect = overview.standards.find((row) => row.itemId === PERFECT)!;
        expect([past.testCorrect, past.testAttempts, past.testAccuracyPct]).toEqual([0.5, 0.5, 100]);
        expect([perfect.testCorrect, perfect.testAttempts, perfect.testAccuracyPct]).toEqual([0.3, 0.5, 50]);
        expect(perfect.testPartSources).toEqual([{ kind: 'paradigm-column', label: 'Past participle' }]);
        const other = overview.standards.find((row) => row.itemId === OTHER)!;
        expect([other.testCorrect, other.testAttempts, other.testPartSources]).toEqual([0, 1, []]);
    });

    it('splits the per-test breakdown the same way', () => {
        const breakdown = getTestGrammarBreakdown(test, studentTests);
        const perfect = breakdown.standards.find((row) => row.itemId === PERFECT)!;
        expect([perfect.correct, perfect.attempts, perfect.accuracyPct]).toEqual([0.3, 0.5, 50]);
        expect(perfect.partSources).toHaveLength(1);
        expect(perfect.studentResults).toEqual([{ studentId: 's1', attempts: 0.5, correct: 0.3 }]);
    });

    it('splits the mastery profile the same way', () => {
        const rows = getStudentMasteryProfile('s1', {
            tests: [test],
            studentTests,
            rubrics: [],
            studentRubrics: [],
            flashcardDecks: [],
            flashcardAssignments: [],
            flashcardReviews: [],
        });
        const past = rows.find((row) => row.itemId === PAST)!;
        expect(past.test).toEqual({
            attempts: 0.5,
            correctAttempts: 0.5,
            accuracyPct: 100,
            partSources: [{ kind: 'paradigm-column', label: 'Past simple' }],
        });
    });
});
