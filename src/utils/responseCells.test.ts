import { describe, it, expect } from 'vitest';
import { cellPoints, cellState, isAnswered, isPresented, studentCompletion } from './responseCells';
import type { TestQuestion } from '../types';

const mc = (id: string, sectionId?: string): TestQuestion => ({
    id,
    type: 'multiple-choice',
    points: 1,
    prompt: id,
    sectionId,
    options: [
        { id: 'a', text: 'Wrong', isCorrect: false },
        { id: 'b', text: 'Right', isCorrect: true },
    ],
});

describe('responseCells', () => {
    it('classifies multiple-choice cells', () => {
        expect(cellState(mc('q'), undefined)).toBe('empty');
        expect(cellState(mc('q'), { questionId: 'q', response: 'b' })).toBe('correct');
        expect(cellState(mc('q'), { questionId: 'q', response: 'a' })).toBe('incorrect');
    });

    it('keeps an untranscribed or unclear paper answer ungraded until a teacher marks it, then counts the marks', () => {
        const paper = { questionId: 'q', response: '', notTranscribed: true as const };
        expect(cellState(mc('q'), paper)).toBe('ungraded');
        expect(cellPoints(mc('q'), paper)).toBeNull();
        expect(cellState(mc('q'), { ...paper, pointsEarned: 1 })).toBe('correct');
        expect(cellPoints(mc('q'), { ...paper, pointsEarned: 1 })).toEqual({ earned: 1, max: 1 });
        expect(cellState(mc('q'), { questionId: 'q', response: 'b', scanUnreadParts: [1] })).toBe('ungraded');
    });

    it('judges a multi-select grid empty without a tick, right only when every cell is', () => {
        const grid: TestQuestion = {
            id: 'g',
            type: 'matrix',
            points: 1,
            prompt: 'p',
            matrixMultiSelect: true,
            matrixColumns: [{ id: 'a' }, { id: 'b' }] as TestQuestion['matrixColumns'],
            matrixRows: [{ id: 'r', text: 'r', correctColumnId: 'a', correctColumnIds: ['a', 'b'] }],
        };
        expect(cellState(grid, { questionId: 'g', response: '{"r":[]}' })).toBe('empty');
        expect(cellState(grid, { questionId: 'g', response: '{"r":["a"]}' })).toBe('incorrect');
        expect(cellState(grid, { questionId: 'g', response: '{"r":["a","b"]}' })).toBe('correct');
    });

    it('ignores pointsEarned when judging whether a structured answer is empty', () => {
        const matching: TestQuestion = { id: 'm', type: 'matching', points: 2, prompt: 'Match' };
        expect(isAnswered(matching, { questionId: 'm', response: '{}', pointsEarned: 0 })).toBe(false);
    });

    it('only presents questions on the routed section path', () => {
        expect(isPresented(mc('q', 's1'), undefined)).toBe(true);
        expect(isPresented(mc('q', 's1'), ['s1'])).toBe(true);
        expect(isPresented(mc('q', 's2'), ['s1'])).toBe(false);
        expect(isPresented(mc('q'), ['s1'])).toBe(true);
    });

    it('summarises answered count and correctness over presented questions', () => {
        const test = { questions: [mc('q1', 's1'), mc('q2', 's1'), mc('q3', 's1'), mc('q4', 's2')] };
        const c = studentCompletion(
            test,
            [
                { questionId: 'q1', response: 'b' },
                { questionId: 'q2', response: 'a' },
                { questionId: 'q4', response: 'b' },
            ],
            ['s1']
        );
        expect(c).toEqual({ answered: 2, total: 3, correctPct: 50 });
    });

    it('leaves correctness undefined when nothing is answered', () => {
        expect(studentCompletion({ questions: [mc('q1')] }, [])).toEqual({
            answered: 0,
            total: 1,
            correctPct: undefined,
        });
    });
});

describe('dictogloss cells', () => {
    const dg: TestQuestion = {
        id: 'd',
        type: 'dictogloss',
        prompt: 'Write the text.',
        points: 2,
        markingPoints: [
            { id: 'r', accept: ['rained'] },
            { id: 'w', accept: ['weekend'] },
        ],
    };
    it('counts only the written text as an answer', () => {
        expect(cellState(dg, { questionId: 'd', response: '{"notes":"rain","text":"","writing":true}' })).toBe('empty');
        expect(
            cellState(dg, { questionId: 'd', response: '{"notes":"","text":"It rained all weekend.","writing":true}' })
        ).toBe('correct');
        expect(cellState(dg, { questionId: 'd', response: '{"notes":"","text":"It rained.","writing":true}' })).toBe(
            'incorrect'
        );
    });
});

describe('vocab-checklist cells', () => {
    const vocab: TestQuestion = {
        id: 'v',
        type: 'vocab-checklist',
        prompt: 'Words',
        points: 2,
        vocabChecklistItems: [{ id: 'k', word: 'kitchen', band: 'A1' }],
    };
    it('is an estimate to look at, never right or wrong', () => {
        expect(cellState(vocab, { questionId: 'v', response: '{"k":true}' })).toBe('ungraded');
        expect(cellState(vocab, { questionId: 'v', response: '{"x":"maybe"}' })).toBe('empty');
    });
});
