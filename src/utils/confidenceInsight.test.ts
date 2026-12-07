import { describe, expect, it } from 'vitest';
import type { Test, TestQuestion } from '../types';
import { calibrationCurve, confidenceRows, quadrantOf, sureWrongShare } from './confidenceInsight';

const mc = (id: string): TestQuestion => ({
    id,
    type: 'multiple-choice',
    prompt: id,
    points: 3,
    options: [
        { id: 'a', text: 'A', isCorrect: true },
        { id: 'b', text: 'B', isCorrect: false },
    ],
});
const open: TestQuestion = { id: 'o', type: 'open', prompt: 'Why?', points: 3 };
const test = { questions: [mc('q1'), mc('q2'), mc('q3'), open], confidenceMode: 'cbm' } as Test;

describe('quadrantOf', () => {
    it('counts only level 3 as sure and half credit as right', () => {
        expect(quadrantOf(3, 0)).toBe('sure-wrong');
        expect(quadrantOf(3, 0.5)).toBe('sure-right');
        expect(quadrantOf(2, 1)).toBe('unsure-right');
        expect(quadrantOf(null, 0)).toBe('unsure-wrong');
    });
});

describe('confidenceRows', () => {
    it('lists answered closed questions with their certainty-based marks', () => {
        const rows = confidenceRows(test, {
            answers: [
                { questionId: 'q1', response: 'a', confidence: 3 },
                { questionId: 'q2', response: 'b', confidence: 3 },
                { questionId: 'q3', response: '' },
                { questionId: 'o', response: 'Because', confidence: 3 },
            ],
        });
        expect(rows.map((r) => [r.question.id, r.quadrant, r.marks])).toEqual([
            ['q1', 'sure-right', 3],
            ['q2', 'sure-wrong', -6],
        ]);
    });

    it('is empty when the test asks no certainty', () => {
        const off = { ...test, confidenceMode: undefined };
        expect(confidenceRows(off, { answers: [{ questionId: 'q1', response: 'a', confidence: 3 }] })).toEqual([]);
    });
});

describe('calibrationCurve', () => {
    it('reads each level against its paying band', () => {
        const rows = confidenceRows(test, {
            answers: [
                { questionId: 'q1', response: 'b', confidence: 3 },
                { questionId: 'q2', response: 'a', confidence: 1 },
                { questionId: 'q3', response: 'a' },
            ],
        });
        expect(calibrationCurve(rows)).toEqual([
            { level: 1, count: 2, meanCredit: 1, reading: 'under' },
            { level: 2, count: 0, meanCredit: null, reading: null },
            { level: 3, count: 1, meanCredit: 0, reading: 'over' },
        ]);
    });
});

describe('sureWrongShare', () => {
    it('counts sure-and-wrong answers among the rated ones, skipping blanks', () => {
        const answers = [
            { questionId: 'q1', response: 'b', confidence: 3 as const },
            { questionId: 'q1', response: 'a', confidence: 3 as const },
            { questionId: 'q1', response: 'b', confidence: 1 as const },
            { questionId: 'q1', response: '' },
        ];
        expect(sureWrongShare(test, mc('q1'), answers)).toEqual({ sureWrong: 1, rated: 3 });
        expect(sureWrongShare(test, open, answers)).toBeNull();
    });
});
