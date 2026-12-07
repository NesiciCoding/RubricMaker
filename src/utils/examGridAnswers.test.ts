import { describe, it, expect } from 'vitest';
import type { TestQuestion } from '../types';
import { gridAnswerModel, gridLettersToResponse } from './examGridAnswers';
import { autoScoreResponse } from './testCalc';
import { answerSpaceFor, gridRowLetters, matchingRightChoices, orderingBookletItems } from './testExamContent';

const base = { points: 4, prompt: 'p', partialCredit: true } as const;

const categorize: TestQuestion = {
    ...base,
    id: 'cat',
    type: 'categorize',
    categories: [
        { id: 'f', label: 'Formal' },
        { id: 'i', label: 'Informal' },
    ],
    categorizeItems: [
        { id: '1', text: 'commence', categoryId: 'f' },
        { id: '2', text: 'kick off', categoryId: 'i' },
    ],
};
const matrix: TestQuestion = {
    ...base,
    id: 'mx',
    type: 'matrix',
    matrixColumns: [
        { id: 't', text: 'True' },
        { id: 'f', text: 'False' },
    ],
    matrixRows: [
        { id: 'r1', text: 'One', correctColumnId: 'f' },
        { id: 'r2', text: 'Two', correctColumnId: 't' },
    ],
};
const matching: TestQuestion = {
    ...base,
    id: 'mt',
    type: 'matching',
    matchingPairs: [
        { id: 'a', left: 'cat', right: 'meow' },
        { id: 'b', left: 'dog', right: 'woof' },
    ],
    matchingDistractors: ['moo'],
};
const bank: TestQuestion = {
    ...base,
    id: 'bk',
    type: 'cloze-bank',
    prompt: 'He {{threw}} it and {{caught}} it.',
    bankDistractors: ['kicked'],
};
const dropdown: TestQuestion = {
    ...base,
    id: 'dd',
    type: 'cloze-dropdown',
    prompt: 'I {{went|go|gone}} home and {{ate|eat}}.',
};
const ordering: TestQuestion = {
    ...base,
    id: 'or',
    type: 'ordering',
    orderItems: [
        { id: 'x', text: 'first' },
        { id: 'y', text: 'second' },
        { id: 'z', text: 'third' },
    ],
};

/** The letters a student fills in to get every part right, read off the model itself. */
function correctLetters(question: TestQuestion): string[] {
    switch (question.type) {
        case 'categorize':
            return question.categorizeItems!.map((item) => (item.categoryId === 'f' ? 'A' : 'B'));
        case 'matrix':
            return question.matrixRows!.map((row) => (row.correctColumnId === 't' ? 'A' : 'B'));
        case 'matching': {
            const choices = matchingRightChoices(question);
            return question.matchingPairs!.map((pair) => choices.find((c) => c.id === pair.id)!.letter);
        }
        case 'ordering': {
            const items = orderingBookletItems(question);
            return question.orderItems!.map((item) => items.find((i) => i.id === item.id)!.letter);
        }
        default: {
            const model = gridAnswerModel(question)!;
            const answers = question.type === 'cloze-bank' ? ['threw', 'caught'] : ['went', 'ate'];
            return model.rows.map((row, i) => row.choices.find((c) => c.text === answers[i])!.letter);
        }
    }
}

describe('gridAnswerModel', () => {
    const all = [categorize, matrix, matching, bank, dropdown, ordering];

    it('has one row per answer-sheet row, with the same letters the sheet prints', () => {
        for (const question of all) {
            const model = gridAnswerModel(question)!;
            const space = answerSpaceFor(question);
            expect(space.kind, question.type).toBe('grid');
            expect(model.rows.length, question.type).toBe(space.gridRows);
            model.rows.forEach((row, i) =>
                expect(
                    row.choices.map((c) => c.letter),
                    `${question.type} row ${i}`
                ).toEqual(gridRowLetters(space, i))
            );
        }
    });

    it('turns the right letters into a response that scores full marks, and back', () => {
        for (const question of all) {
            const model = gridAnswerModel(question)!;
            const response = gridLettersToResponse(model, correctLetters(question));
            expect(autoScoreResponse(question, response), question.type).toBe(question.points);
            const values = model.fromResponse(response);
            expect(model.toResponse(values), question.type).toBe(response);
        }
    });

    it('leaves a blank or unknown letter unanswered', () => {
        const model = gridAnswerModel(categorize)!;
        const response = gridLettersToResponse(model, [null, 'Z']);
        expect(response).toBe('');
        expect(model.fromResponse(response)).toEqual([null, null]);
        expect(autoScoreResponse(categorize, response)).toBe(0);
    });

    it('keeps a partly read grid as JSON, and an all-empty ordering as no answer', () => {
        const model = gridAnswerModel(categorize)!;
        expect(gridLettersToResponse(model, [correctLetters(categorize)[0], null])).not.toBe('');
        expect(gridAnswerModel(ordering)!.toResponse([null, null, null])).toBe('');
    });

    it('stores and scores the printed word of a dropdown gap with markup inside it', () => {
        const rich: TestQuestion = {
            ...base,
            id: 'rd',
            type: 'cloze-dropdown',
            prompt: '<p>I {{<em>went</em>|go}} home.</p>',
        };
        const model = gridAnswerModel(rich)!;
        expect(model.rows[0].choices.map((c) => c.text)).toEqual(['went', 'go']);
        const response = gridLettersToResponse(model, ['A']);
        expect(autoScoreResponse(rich, response)).toBe(rich.points);
    });

    it('keeps an empty ordering position in place', () => {
        const model = gridAnswerModel(ordering)!;
        const letters = correctLetters(ordering);
        const response = gridLettersToResponse(model, [letters[0], null, letters[2]]);
        expect(JSON.parse(response)).toEqual(['x', '', 'z']);
        expect(model.fromResponse(response)).toEqual(['x', null, 'z']);
    });

    it('reads a gap word back case-insensitively, as typed online', () => {
        const model = gridAnswerModel(bank)!;
        expect(model.fromResponse(JSON.stringify({ 0: 'Threw', 1: 'nonsense' }))).toEqual(['threw', null]);
    });

    it('is null for types not answered with a letter per part', () => {
        expect(gridAnswerModel({ ...base, id: 's', type: 'short-answer' })).toBeNull();
    });
});

describe('vocab-checklist on paper', () => {
    const vocab: TestQuestion = {
        id: 'v',
        type: 'vocab-checklist',
        prompt: 'Words',
        points: 2,
        vocabChecklistItems: [
            { id: 'k', word: 'kitchen', band: 'A1' },
            { id: 'blank', word: ' ' },
            { id: 'p', word: 'blorth', pseudo: true },
        ],
    };
    it('prints an A/B row per word and reads filled bubbles back as yes/no', () => {
        expect(answerSpaceFor(vocab)).toEqual({ kind: 'grid', gridRows: 2, optionLetters: ['A', 'B'] });
        const model = gridAnswerModel(vocab)!;
        expect(model.rows.map((row) => row.label)).toEqual(['kitchen', 'blorth']);
        const response = model.toResponse(['yes', 'no']);
        expect(JSON.parse(response)).toEqual({ k: true, p: false });
        expect(model.fromResponse(response)).toEqual(['yes', 'no']);
        expect(model.toResponse([null, null])).toBe('');
        expect(autoScoreResponse(vocab, response)).toBe(2);
    });
});
