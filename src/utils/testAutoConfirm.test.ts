import { describe, expect, it } from 'vitest';
import type { StudentTest, Test, TestQuestion } from '../types';
import { autoGradeVerdict, type ScorableQuestion } from '../../supabase/functions/_shared/testScoring.ts';
import { answerReviewState, attemptNeedsReview } from './testAutoConfirm';

const mc: TestQuestion = {
    id: 'mc',
    type: 'multiple-choice',
    prompt: 'Pick',
    points: 2,
    options: [
        { id: 'a', text: 'A', isCorrect: true },
        { id: 'b', text: 'B', isCorrect: false },
    ],
};
const sa: TestQuestion = {
    id: 'sa',
    type: 'short-answer',
    prompt: 'Capital of France?',
    points: 1,
    expectedAnswers: ['Paris'],
};

describe('autoGradeVerdict', () => {
    it('is confident for option questions, right or wrong', () => {
        expect(autoGradeVerdict(mc, 'a')).toEqual({ score: 2, confident: true });
        expect(autoGradeVerdict(mc, 'b')).toEqual({ score: 0, confident: true });
    });

    it('is confident for an exact short answer and for a clearly wrong one', () => {
        expect(autoGradeVerdict(sa, ' paris ')).toEqual({ score: 1, confident: true });
        expect(autoGradeVerdict(sa, 'London').confident).toBe(true);
    });

    it('flags a short answer that is close to an accepted one', () => {
        expect(autoGradeVerdict(sa, 'Pariss')).toMatchObject({ confident: false, reason: 'near-miss' });
        expect(autoGradeVerdict(sa, 'the Paris')).toMatchObject({ confident: false, reason: 'near-miss' });
    });

    it('needs manual grading without an answer model', () => {
        expect(autoGradeVerdict({ ...sa, expectedAnswers: [] }, 'Paris')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
        expect(
            autoGradeVerdict({ ...mc, options: [{ id: 'a', isCorrect: false }] } as ScorableQuestion, 'a').reason
        ).toBe('no-answer-model');
    });

    it('never auto-confirms open questions', () => {
        expect(autoGradeVerdict({ ...sa, type: 'open' }, 'long essay').reason).toBe('manual-type');
    });

    it('flags a numeric answer that is not a plain number', () => {
        const num: TestQuestion = { ...sa, type: 'numeric', expectedNumericValue: 3.5 };
        expect(autoGradeVerdict(num, '3,5')).toMatchObject({ confident: false, reason: 'unparseable' });
        expect(autoGradeVerdict(num, '3.5').confident).toBe(true);
    });
});

describe('typed cloze and key-word transformation', () => {
    const cloze: TestQuestion = {
        id: 'c',
        type: 'cloze',
        prompt: 'A {{cat|kitten}} sat on the {{carpet}}.',
        points: 2,
    };
    const kwt: TestQuestion = {
        id: 'k',
        type: 'key-word-transformation',
        prompt: 'She started learning',
        keyWord: 'SINCE',
        points: 2,
        expectedAnswers: ['has been learning // since'],
    };

    it('confirms cloze answers that are all right or clearly wrong', () => {
        expect(autoGradeVerdict(cloze, JSON.stringify({ 0: 'cat', 1: 'carpet' }))).toEqual({
            score: 2,
            confident: true,
        });
        expect(autoGradeVerdict(cloze, JSON.stringify({ 0: 'dog', 1: '' })).confident).toBe(true);
    });

    it('flags a cloze gap that is a near miss', () => {
        expect(autoGradeVerdict(cloze, JSON.stringify({ 0: 'cat', 1: 'carpett' }))).toMatchObject({
            confident: false,
            reason: 'near-miss',
        });
    });

    it('needs manual grading for a cloze gap without alternatives', () => {
        expect(autoGradeVerdict({ ...cloze, prompt: 'A {{}} sat' }, '{}').reason).toBe('no-answer-model');
    });

    it('confirms a full key-word answer and a clearly wrong one', () => {
        expect(autoGradeVerdict(kwt, 'has been learning since').confident).toBe(true);
        expect(autoGradeVerdict(kwt, 'is fond of tea').confident).toBe(true);
    });

    it('flags partial and near-miss key-word answers', () => {
        expect(autoGradeVerdict(kwt, 'has been learning').confident).toBe(false);
        expect(autoGradeVerdict(kwt, 'has been learnin since').reason).toBe('near-miss');
    });
});

describe('paradigm-table auto-confirmation', () => {
    const table: TestQuestion = {
        id: 'pt',
        type: 'paradigm-table',
        prompt: 'Irregular verbs',
        points: 2,
        paradigmColumns: [
            { id: 'inf', label: 'Infinitive' },
            { id: 'past', label: 'Past simple' },
            { id: 'pp', label: 'Past participle' },
        ],
        paradigmRows: [
            {
                id: 'bring',
                cells: { inf: { given: 'bring' }, past: { accept: ['brought'] }, pp: { accept: ['brought'] } },
            },
        ],
    };

    it('confirms cells that are exact matches or clean misses', () => {
        expect(autoGradeVerdict(table, '{"bring:past":"brought","bring:pp":"brought"}')).toEqual({
            score: 2,
            confident: true,
        });
        expect(autoGradeVerdict(table, '{"bring:past":"took","bring:pp":""}').confident).toBe(true);
    });

    it('queues a near-miss cell', () => {
        expect(autoGradeVerdict(table, '{"bring:past":"brung","bring:pp":"brought"}').confident).toBe(true);
        expect(autoGradeVerdict(table, '{"bring:past":"brougt","bring:pp":"brought"}')).toMatchObject({
            confident: false,
            reason: 'near-miss',
        });
    });

    it('needs manual grading when a gap has no accepted answer', () => {
        const blank = { ...table, paradigmRows: [{ id: 'bring', cells: { inf: { given: 'bring' }, past: {} } }] };
        expect(autoGradeVerdict(blank, '{}').reason).toBe('no-answer-model');
    });
});

describe('answerReviewState / attemptNeedsReview', () => {
    const test = { questions: [mc, sa, { ...sa, id: 'essay', type: 'open' as const }] } as Test;
    const attempt = (answers: StudentTest['answers']) => ({ answers }) as StudentTest;

    it('auto-confirms, decides and queues', () => {
        expect(answerReviewState(test, mc, { questionId: 'mc', response: 'a' }).state).toBe('auto-confirmed');
        expect(answerReviewState(test, mc, { questionId: 'mc', response: 'a', pointsEarned: 1 }).state).toBe('decided');
        expect(answerReviewState(test, sa, { questionId: 'sa', response: 'Pariss' }).state).toBe('needs-review');
    });

    it('queues everything again when auto-confirm is switched off', () => {
        const off = { ...test, autoConfirmScores: false };
        expect(answerReviewState(off, mc, { questionId: 'mc', response: 'a' }).state).toBe('needs-review');
    });

    it('only needs review while an unresolved answer remains', () => {
        expect(attemptNeedsReview(test, attempt([{ questionId: 'mc', response: 'a' }]))).toBe(false);
        expect(attemptNeedsReview(test, attempt([{ questionId: 'essay', response: 'text' }]))).toBe(true);
        expect(attemptNeedsReview(test, attempt([{ questionId: 'essay', response: 'text', pointsEarned: 1 }]))).toBe(
            false
        );
    });
    it('queues a paper answer nobody entered instead of scoring it as blank', () => {
        const unentered = { questionId: 'mc', response: '', notTranscribed: true as const };
        expect(answerReviewState(test, mc, unentered)).toEqual({
            state: 'needs-review',
            reason: 'not-transcribed',
            score: 0,
        });
        expect(attemptNeedsReview(test, attempt([unentered]))).toBe(true);
        expect(attemptNeedsReview(test, attempt([{ questionId: 'mc', response: '' }]))).toBe(false);
        expect(answerReviewState(test, mc, { ...unentered, pointsEarned: 0 }).state).toBe('decided');
        // Once an answer is entered the flag no longer means anything.
        expect(answerReviewState(test, mc, { ...unentered, response: 'a' }).state).toBe('auto-confirmed');
    });

    it('queues a scanned answer with a grid row nobody resolved, until a teacher decides it', () => {
        const unclear = { questionId: 'mc', response: 'a', scanUnreadParts: [2] };
        expect(answerReviewState(test, mc, unclear)).toMatchObject({ state: 'needs-review', reason: 'scan-unclear' });
        expect(attemptNeedsReview(test, attempt([unclear]))).toBe(true);
        expect(answerReviewState(test, mc, { ...unclear, pointsEarned: 1 }).state).toBe('decided');
    });
});

describe('sentence-builder auto-confirmation', () => {
    const builder: TestQuestion = {
        id: 'sb',
        type: 'sentence-builder',
        prompt: 'Put the words in order.',
        points: 4,
        sentenceTargets: ['She [has been] waiting.'],
    };

    it('confirms a correctly ordered sentence', () => {
        expect(autoGradeVerdict(builder, JSON.stringify(['She', 'has been', 'waiting.']))).toEqual({
            score: 4,
            confident: true,
        });
    });

    it('sends a partly ordered sentence to review', () => {
        expect(autoGradeVerdict(builder, JSON.stringify(['waiting.', 'She', 'has been']))).toEqual({
            score: 3,
            confident: false,
            reason: 'near-miss',
        });
    });

    it('confirms an empty sentence as clearly wrong', () => {
        expect(autoGradeVerdict(builder, '[]')).toEqual({ score: 0, confident: true });
    });

    it('confirms a fully wrong order under all-or-nothing scoring', () => {
        const strict: TestQuestion = { ...builder, builderScoring: 'all-or-nothing' };
        expect(autoGradeVerdict(strict, JSON.stringify(['waiting.', 'She', 'has been']))).toEqual({
            score: 0,
            confident: true,
        });
    });

    it('scores a sentence written on paper like the same tiles placed online', () => {
        expect(autoGradeVerdict(builder, 'She has been waiting.')).toEqual({ score: 4, confident: true });
        expect(autoGradeVerdict(builder, 'waiting she has been')).toEqual({
            score: 3,
            confident: false,
            reason: 'near-miss',
        });
    });

    it('gives full marks for a standalone punctuation tile in both scoring modes', () => {
        const bonjour: TestQuestion = { ...builder, points: 2, sentenceTargets: ['Bonjour !'] };
        const placed = JSON.stringify(['Bonjour', '!']);
        expect(autoGradeVerdict(bonjour, placed)).toEqual({ score: 2, confident: true });
        expect(autoGradeVerdict({ ...bonjour, builderScoring: 'all-or-nothing' }, placed)).toEqual({
            score: 2,
            confident: true,
        });
        expect(autoGradeVerdict({ ...bonjour, sentenceTargets: ['Bonjour!'] }, placed)).toEqual({
            score: 2,
            confident: true,
        });
    });

    it('confirms an exactly spelled word from letter tiles and queues a partly spelled one', () => {
        const spelling: TestQuestion = { ...builder, builderUnit: 'letter', sentenceTargets: ['letter'] };
        expect(autoGradeVerdict(spelling, JSON.stringify([...'letter']))).toEqual({ score: 4, confident: true });
        expect(autoGradeVerdict(spelling, JSON.stringify([...'leettr']))).toMatchObject({
            confident: false,
            reason: 'near-miss',
        });
    });

    it('needs manual grading without a target sentence', () => {
        expect(autoGradeVerdict({ ...builder, sentenceTargets: [] }, '[]')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
    });
});
