import { describe, it, expect } from 'vitest';
import type { TestQuestion } from '../types';
import { writtenPartsModel } from './examWrittenAnswers';
import { answerSpaceFor } from './testExamContent';
import { autoScoreResponse } from './testCalc';

const q = (overrides: Partial<TestQuestion>): TestQuestion =>
    ({ id: 'q', points: 4, prompt: '', partialCredit: true, ...overrides }) as TestQuestion;

describe('writtenPartsModel', () => {
    const cloze = q({ type: 'cloze', prompt: 'I {{have}} lived here {{since}} 2010.' });
    const errors = q({
        type: 'error-correction',
        errorPassage: 'She [[go|goes]] to school and [[likes]] it [[very much|a lot]].',
    });

    it('has one part per printed answer line', () => {
        expect(writtenPartsModel(cloze)!.parts).toHaveLength(answerSpaceFor(cloze).subItemCount!);
        expect(writtenPartsModel(errors)!.parts).toEqual([
            { number: 1, text: 'go' },
            { number: 2, text: 'likes' },
            { number: 3, text: 'very much' },
        ]);
    });

    it('writes typed gaps into the response the scorer reads', () => {
        const model = writtenPartsModel(cloze)!;
        const response = model.toResponse(['have', ' since ']);
        expect(autoScoreResponse(cloze, response)).toBe(4);
        expect(model.fromResponse(response)).toEqual(['have', ' since ']);
        expect(autoScoreResponse(cloze, model.toResponse(['has', 'since']))).toBe(2);
    });

    it('treats a tick or a blank error-correction line as "already correct"', () => {
        const model = writtenPartsModel(errors)!;
        const response = model.toResponse(['goes', '✓', 'a lot']);
        expect(JSON.parse(response)).toEqual({ 0: 'goes', 2: 'a lot' });
        expect(autoScoreResponse(errors, response)).toBe(4);
        expect(model.fromResponse(response)).toEqual(['goes', '', 'a lot']);
    });

    it('gives no response while every part is blank, so the answer still counts as not entered', () => {
        expect(writtenPartsModel(cloze)!.toResponse(['', '  '])).toBe('');
        expect(writtenPartsModel(errors)!.toResponse(['', '✓', ''])).toBe('');
    });

    it('numbers paradigm-table gaps as the booklet does and names each by its row and column', () => {
        const table = q({
            type: 'paradigm-table',
            paradigmColumns: [
                { id: 'inf', label: 'Infinitive' },
                { id: 'past', label: 'Past' },
            ],
            paradigmRows: [
                { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] } } },
                { id: 'be', cells: { inf: { given: 'be' }, past: { accept: ['was', 'were'] } } },
            ],
        });
        const model = writtenPartsModel(table)!;
        expect(model.parts).toEqual([
            { number: 1, text: 'go — Past' },
            { number: 2, text: 'be — Past' },
        ]);
        expect(model.parts).toHaveLength(answerSpaceFor(table).subItemCount!);
        const response = model.toResponse(['went', 'were']);
        expect(autoScoreResponse(table, response)).toBe(4);
        expect(model.fromResponse(response)).toEqual(['went', 'were']);
        expect(model.toResponse(['', ''])).toBe('');
    });

    it('is null for other types and for a question with no parts', () => {
        expect(writtenPartsModel(q({ type: 'short-answer' }))).toBeNull();
        expect(writtenPartsModel(q({ type: 'cloze', prompt: 'No gaps.' }))).toBeNull();
    });
});
