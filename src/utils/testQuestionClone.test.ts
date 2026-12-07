import { describe, it, expect } from 'vitest';
import { cloneQuestionWithFreshIds, cloneBankItemIntoTest, duplicateQuestion, newQuestion } from './testQuestionClone';
import type { TestQuestion, QuestionBankItem } from '../types';

describe('newQuestion', () => {
    it('builds a fresh multiple-choice question with two blank options', () => {
        const q = newQuestion();
        expect(q.id).toBeTruthy();
        expect(q.prompt).toBe('');
        expect(q.type).toBe('multiple-choice');
        expect(q.options).toHaveLength(2);
        expect(q.options![0].isCorrect).toBe(true);
        expect(q.options![1].isCorrect).toBe(false);
        expect(q.sectionId).toBeUndefined();
    });

    it('carries an optional sectionId through', () => {
        const q = newQuestion('sec-1');
        expect(q.sectionId).toBe('sec-1');
    });
});

describe('cloneQuestionWithFreshIds', () => {
    const base: TestQuestion = {
        id: 'q1',
        prompt: 'Pick one',
        type: 'multiple-choice',
        points: 1,
        sectionId: 's1',
        options: [
            { id: 'o1', text: 'A', isCorrect: true },
            { id: 'o2', text: 'B', isCorrect: false },
        ],
    };

    it('regenerates the question id and strips sectionId', () => {
        const clone = cloneQuestionWithFreshIds(base);
        expect(clone.id).not.toBe(base.id);
        expect(clone.sectionId).toBeUndefined();
    });

    it('regenerates option ids without changing their content', () => {
        const clone = cloneQuestionWithFreshIds(base);
        expect(clone.options).toHaveLength(2);
        expect(clone.options![0].id).not.toBe('o1');
        expect(clone.options![0].text).toBe('A');
        expect(clone.options![0].isCorrect).toBe(true);
        // Two clones of the same bank item must not collide with each other.
        const clone2 = cloneQuestionWithFreshIds(base);
        expect(clone.options![0].id).not.toBe(clone2.options![0].id);
    });

    it('regenerates matchingPairs and orderItems ids without changing their content', () => {
        const question: TestQuestion = {
            id: 'q3',
            prompt: 'Match and order',
            type: 'matching',
            points: 2,
            matchingPairs: [{ id: 'p1', left: 'Cat', right: 'Meow' }],
            orderItems: [
                { id: 'i1', text: 'First' },
                { id: 'i2', text: 'Second' },
            ],
        };
        const clone = cloneQuestionWithFreshIds(question);
        expect(clone.matchingPairs![0].id).not.toBe('p1');
        expect(clone.matchingPairs![0].left).toBe('Cat');
        expect(clone.matchingPairs![0].right).toBe('Meow');
        expect(clone.orderItems![0].id).not.toBe('i1');
        expect(clone.orderItems![1].id).not.toBe('i2');
        expect(clone.orderItems![0].text).toBe('First');
        expect(clone.orderItems![1].text).toBe('Second');
    });

    it('remaps categorize item categoryId references to the new category ids', () => {
        const categorize: TestQuestion = {
            id: 'q2',
            prompt: 'Sort these',
            type: 'categorize',
            points: 2,
            categories: [
                { id: 'catA', label: 'Animals' },
                { id: 'catB', label: 'Plants' },
            ],
            categorizeItems: [
                { id: 'i1', text: 'Dog', categoryId: 'catA' },
                { id: 'i2', text: 'Tree', categoryId: 'catB' },
            ],
        };
        const clone = cloneQuestionWithFreshIds(categorize);
        const newCatAId = clone.categories![0].id;
        const newCatBId = clone.categories![1].id;
        expect(newCatAId).not.toBe('catA');
        expect(clone.categorizeItems![0].categoryId).toBe(newCatAId);
        expect(clone.categorizeItems![1].categoryId).toBe(newCatBId);
    });

    it('keeps the original categoryId when it does not match any category', () => {
        const question: TestQuestion = {
            id: 'q4',
            prompt: 'Sort these',
            type: 'categorize',
            points: 2,
            categories: [{ id: 'catA', label: 'Animals' }],
            categorizeItems: [{ id: 'i1', text: 'Dog', categoryId: 'missing-cat' }],
        };
        const clone = cloneQuestionWithFreshIds(question);
        expect(clone.categorizeItems![0].categoryId).toBe('missing-cat');
    });
});

describe('matrix ids and duplicateQuestion', () => {
    const matrix: TestQuestion = {
        id: 'q5',
        prompt: 'Tick the tense',
        type: 'matrix',
        points: 2,
        sectionId: 's1',
        eloRating: 1350,
        matrixColumns: [
            { id: 'past', text: 'Past' },
            { id: 'present', text: 'Present' },
        ],
        matrixRows: [
            { id: 'r1', text: 'I went', correctColumnId: 'past' },
            { id: 'r2', text: 'I go', correctColumnId: 'present' },
        ],
    };

    it('re-ids matrix columns and remaps each row to its renamed column', () => {
        const clone = cloneQuestionWithFreshIds(matrix);
        const [past, present] = clone.matrixColumns!;
        expect(past.id).not.toBe('past');
        expect(clone.matrixRows!.map((r) => r.correctColumnId)).toEqual([past.id, present.id]);
        expect(clone.matrixRows![0].id).not.toBe('r1');
    });

    it('keeps the section, drops the Elo calibration and leaves the original untouched', () => {
        const copy = duplicateQuestion(matrix);
        expect(copy.id).not.toBe(matrix.id);
        expect(copy.sectionId).toBe('s1');
        expect(copy.eloRating).toBeUndefined();
        expect(copy.prompt).toBe(matrix.prompt);
        expect(matrix.matrixRows![0].correctColumnId).toBe('past');
    });
});

describe('paradigm table ids', () => {
    it('re-ids columns and rows and moves every cell to its renamed column', () => {
        const table: TestQuestion = {
            id: 'pt',
            prompt: 'Verbs',
            type: 'paradigm-table',
            points: 2,
            paradigmColumns: [
                { id: 'inf', label: 'Infinitive' },
                { id: 'past', label: 'Past' },
            ],
            paradigmRows: [{ id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] } } }],
        };
        const clone = cloneQuestionWithFreshIds(table);
        const [inf, past] = clone.paradigmColumns!;
        expect(inf.id).not.toBe('inf');
        expect(clone.paradigmRows![0].id).not.toBe('go');
        expect(clone.paradigmRows![0].cells).toEqual({ [inf.id]: { given: 'go' }, [past.id]: { accept: ['went'] } });
        expect(table.paradigmRows![0].cells.inf).toEqual({ given: 'go' });
    });
});

describe('cloneBankItemIntoTest', () => {
    const questionItem: QuestionBankItem = {
        id: 'bank1',
        question: {
            id: 'q1',
            prompt: 'Pick one',
            type: 'multiple-choice',
            points: 1,
            options: [
                { id: 'o1', text: 'A', isCorrect: true },
                { id: 'o2', text: 'B', isCorrect: false },
            ],
        },
        tags: [],
        createdAt: '2026-01-01T00:00:00.000Z',
    };

    const sectionItem: QuestionBankItem = {
        id: 'bank2',
        kind: 'section',
        cefrLevel: 'B1',
        section: {
            title: 'Reading passage',
            content: '<p>Once upon a time...</p>',
            audioUrl: 'https://example.com/clip.mp3',
            questions: [
                {
                    id: 'q1',
                    prompt: 'What happened first?',
                    type: 'multiple-choice',
                    points: 1,
                    options: [
                        { id: 'o1', text: 'A', isCorrect: true },
                        { id: 'o2', text: 'B', isCorrect: false },
                    ],
                },
                { id: 'q2', prompt: 'What happened next?', type: 'short-answer', points: 1 },
            ],
        },
        tags: [],
        createdAt: '2026-01-01T00:00:00.000Z',
    };

    it('single-question item passes through cloneQuestionWithFreshIds, unsectioned', () => {
        const { questions, section } = cloneBankItemIntoTest(questionItem);
        expect(section).toBeUndefined();
        expect(questions).toHaveLength(1);
        expect(questions[0].id).not.toBe('q1');
        expect(questions[0].sectionId).toBeUndefined();
        expect(questions[0].options![0].id).not.toBe('o1');
    });

    it('bundle item regenerates a fresh section id and wires every question to it', () => {
        const { questions, section } = cloneBankItemIntoTest(sectionItem);
        expect(section).toBeDefined();
        expect(section!.title).toBe('Reading passage');
        expect(section!.content).toBe('<p>Once upon a time...</p>');
        expect(section!.audioUrl).toBe('https://example.com/clip.mp3');
        expect(section!.cefrLevel).toBe('B1');
        expect(questions).toHaveLength(2);
        expect(questions[0].sectionId).toBe(section!.id);
        expect(questions[1].sectionId).toBe(section!.id);
        expect(questions[0].id).not.toBe('q1');
        expect(questions[1].id).not.toBe('q2');
    });

    it('two clones of the same bundle never collide on section or question ids', () => {
        const first = cloneBankItemIntoTest(sectionItem);
        const second = cloneBankItemIntoTest(sectionItem);
        expect(first.section!.id).not.toBe(second.section!.id);
        expect(first.questions[0].id).not.toBe(second.questions[0].id);
    });

    it('throws when a section-kind item is missing its section payload', () => {
        const broken: QuestionBankItem = {
            id: 'broken-section',
            kind: 'section',
            tags: [],
            createdAt: '2026-01-01T00:00:00.000Z',
        };
        expect(() => cloneBankItemIntoTest(broken)).toThrow(/has no section payload/);
    });

    it('throws when a non-section item is missing its question payload', () => {
        const broken: QuestionBankItem = {
            id: 'broken-question',
            tags: [],
            createdAt: '2026-01-01T00:00:00.000Z',
        };
        expect(() => cloneBankItemIntoTest(broken)).toThrow(/has no question payload/);
    });
});
