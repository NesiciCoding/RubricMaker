import { describe, it, expect } from 'vitest';
import type { Test, TestQuestion, TestQuestionType } from '../types';
import type { AnswerSpaceKind } from './testExamContent';
import enLocale from '../locales/en.json';
import {
    ANSWER_SHEET_CONTINUATION_MM,
    ANSWER_SHEET_FIRST_BLOCK_MM,
    ANSWER_SHEET_FOOTER_MM,
    EXAM_PAGE_MM,
    answerSheetGeometry,
    ANSWER_SHEET_LAYOUT,
    CHOICE_MAX_OPTIONS,
    DICTATION_LINES,
    GRID_MAX_COLUMNS,
    GRID_ROW_MM,
    gridRowLetters,
    isListening,
    letterRange,
    listeningNote,
    paperInstructions,
    paperWordingHints,
    answerSheetPageMargins,
    answerSheetPages,
    gridMaxRows,
    scanMarkerMarginsMm,
    answerSpaceFor,
    answerKeyText,
    builderBookletTiles,
    errorBookletParts,
    bankBookletTiles,
    matrixBookletData,
    paradigmBookletData,
    subItemCount,
    answerSheetQrPayload,
    clozeBookletParts,
    clozeDropdownBookletData,
    groupQuestionsBySection,
    hotTextMirrorParts,
    optionLetter,
    matchingRightChoices,
    orderingBookletItems,
    partialCreditLadder,
} from './testExamContent';

function q(overrides: Partial<TestQuestion> & Pick<TestQuestion, 'id' | 'type' | 'points' | 'prompt'>): TestQuestion {
    return { partialCredit: true, ...overrides };
}

function makeTest(overrides: Partial<Test> = {}): Test {
    return {
        id: 't1',
        name: 'Sample Test',
        questions: [],
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: new Date().toISOString(),
        ...overrides,
    };
}

describe('multi-select grids on paper', () => {
    const grid = q({
        id: 'mg',
        type: 'matrix',
        points: 2,
        prompt: 'p',
        matrixMultiSelect: true,
        matrixColumns: [
            { id: 'make', text: 'make' },
            { id: 'take', text: 'take' },
        ],
        matrixRows: [
            { id: 'd', text: 'a decision', correctColumnId: 'make', correctColumnIds: ['make', 'take'] },
            { id: 'n', text: 'a sneeze', correctColumnId: 'make', correctColumnIds: [] },
        ],
    });

    it('prints square boxes with the tick-every-box instruction and keys each row with every letter', () => {
        expect(answerSpaceFor(grid)).toMatchObject({ kind: 'grid', gridRows: 2, multiSelect: true });
        expect(paperInstructions(grid)).toEqual([{ key: 'paper_matrix_multi_select', params: { letters: 'A–B' } }]);
        expect(answerKeyText(grid)).toBe('1 → A (make), B (take) · 2 → —');
        expect(paperInstructions({ ...grid, matrixMultiSelect: undefined }).map((line) => line.key)).toEqual([
            'matrix_paper_instruction',
        ]);
    });
});

describe('groupQuestionsBySection', () => {
    it('numbers questions continuously, ungrouped first then sections (builder order)', () => {
        const test = makeTest({
            sections: [
                { id: 's1', title: 'Tekst 1' },
                { id: 's2', title: 'Tekst 2' },
            ],
            questions: [
                q({ id: 'a', type: 'open', points: 1, prompt: 'A', sectionId: 's1' }),
                q({ id: 'b', type: 'open', points: 1, prompt: 'B', sectionId: 's2' }),
                q({ id: 'c', type: 'open', points: 1, prompt: 'C' }),
            ],
        });
        const groups = groupQuestionsBySection(test);
        expect(groups.map((g) => g.section?.title ?? null)).toEqual([null, 'Tekst 1', 'Tekst 2']);
        expect(groups[0].questions[0].number).toBe(1);
        expect(groups[1].questions[0].number).toBe(2);
        expect(groups[2].questions[0].number).toBe(3);
    });
});

describe('optionLetter / pointLabel', () => {
    it('derives A/B/C... and "Np" labels', () => {
        expect(optionLetter(0)).toBe('A');
        expect(optionLetter(4)).toBe('E');
    });
});

describe('partialCreditLadder', () => {
    it('matches the real CITO ladder for a 6-item / 3-point categorize question', () => {
        const question = q({
            id: 'q5',
            type: 'categorize',
            points: 3,
            prompt: 'wel/niet',
            categories: [
                { id: 'wel', label: 'wel' },
                { id: 'niet', label: 'niet' },
            ],
            categorizeItems: Array.from({ length: 6 }, (_, i) => ({ id: `i${i}`, text: `s${i}`, categoryId: 'wel' })),
        });
        expect(partialCreditLadder(question)).toEqual([
            { correct: 6, points: 3 },
            { correct: 5, points: 2 },
            { correct: 4, points: 1 },
            { correct: 3, points: 0 },
        ]);
    });

    it('matches the real CITO ladder for a 4-item / 2-point question', () => {
        const question = q({
            id: 'q11',
            type: 'categorize',
            points: 2,
            prompt: 'wel/niet',
            categories: [{ id: 'wel', label: 'wel' }],
            categorizeItems: Array.from({ length: 4 }, (_, i) => ({ id: `i${i}`, text: `s${i}`, categoryId: 'wel' })),
        });
        expect(partialCreditLadder(question)).toEqual([
            { correct: 4, points: 2 },
            { correct: 3, points: 1 },
            { correct: 2, points: 0 },
        ]);
    });

    it('returns null for single-shot question types', () => {
        const question = q({ id: 'q1', type: 'multiple-choice', points: 1, prompt: 'p', options: [] });
        expect(partialCreditLadder(question)).toBeNull();
    });

    it('returns null when partialCredit is explicitly false', () => {
        const question = q({
            id: 'q2',
            type: 'matching',
            points: 3,
            prompt: 'p',
            partialCredit: false,
            matchingPairs: [
                { id: '1', left: 'a', right: 'b' },
                { id: '2', left: 'c', right: 'd' },
            ],
        });
        expect(partialCreditLadder(question)).toBeNull();
    });
});

describe('hot-text helpers', () => {
    const question = q({
        id: 'ht1',
        type: 'hot-text',
        points: 1,
        prompt: 'select',
        hotTextPassage: 'The [[quick brown fox]] jumps over the [[lazy dog]].',
        hotTextCorrectIndices: [1],
    });

    it('keys the correct fragments by number, with their text', () => {
        expect(answerKeyText(question)).toBe('2 (lazy dog)');
    });

    it('numbers each selectable fragment', () => {
        const parts = hotTextMirrorParts(question);
        const fragments = parts.filter((p) => p.number !== undefined);
        expect(fragments).toEqual([
            { text: 'quick brown fox', number: 1 },
            { text: 'lazy dog', number: 2 },
        ]);
    });
});

describe('answerSheetGeometry', () => {
    it('lays out one row per question, tagging mcq vs open kind', () => {
        const test = makeTest({
            questions: [
                q({
                    id: 'mc',
                    type: 'multiple-choice',
                    points: 1,
                    prompt: 'p',
                    options: [
                        { id: 'a', text: 'A', isCorrect: true },
                        { id: 'b', text: 'B', isCorrect: false },
                    ],
                }),
                q({ id: 'op', type: 'open', points: 2, prompt: 'p' }),
            ],
        });
        const blocks = answerSheetGeometry(test);
        expect(blocks).toHaveLength(2);
        expect(blocks[0]).toMatchObject({ number: 1, space: { kind: 'choice', optionLetters: ['A', 'B'] } });
        expect(blocks[1]).toMatchObject({ number: 2, space: { kind: 'long' } });
        // Blocks never overlap vertically.
        expect(blocks[1].y).toBeGreaterThan(blocks[0].y);
    });
});

describe('answerSheetPages', () => {
    const choiceQuestions = (count: number) =>
        Array.from({ length: count }, (_, i) =>
            q({
                id: `q${i}`,
                type: 'multiple-choice' as const,
                points: 1,
                prompt: 'p',
                options: [
                    { id: 'a', text: 'A', isCorrect: true },
                    { id: 'b', text: 'B', isCorrect: false },
                ],
            })
        );

    it('starts page 1 below the title header and later pages below their name/class line', () => {
        const test = makeTest({ questions: choiceQuestions(30) });
        const pages = answerSheetPages(test);
        expect(pages.length).toBeGreaterThan(1);
        expect(pages[0].pageNumber).toBe(1);
        expect(pages[0].blocks[0].y).toBe(ANSWER_SHEET_FIRST_BLOCK_MM);
        expect(pages[1].blocks[0].y).toBe(answerSheetPageMargins().top + ANSWER_SHEET_CONTINUATION_MM);
    });

    it('packs blocks into explicit pages without crossing the reserved bottom area', () => {
        const test = makeTest({ questions: choiceQuestions(40) });
        const pages = answerSheetPages(test);
        const bottomLimit = EXAM_PAGE_MM.height - answerSheetPageMargins().bottom - ANSWER_SHEET_FOOTER_MM;
        for (const page of pages) {
            const last = page.blocks[page.blocks.length - 1];
            expect(last.y + last.height).toBeLessThanOrEqual(bottomLimit);
        }
    });

    it('keeps the tallest grid that is still a grid inside the first page, and turns a taller one into lines', () => {
        const matrix = (rows: number) =>
            q({
                id: `m${rows}`,
                type: 'matrix',
                points: 1,
                prompt: 'p',
                matrixColumns: [
                    { id: 'c1', text: 'True' },
                    { id: 'c2', text: 'False' },
                ],
                matrixRows: Array.from({ length: rows }, (_, i) => ({
                    id: `r${i}`,
                    text: `S${i}`,
                    correctColumnId: 'c1',
                })),
            });
        const bottomLimit = EXAM_PAGE_MM.height - answerSheetPageMargins().bottom - ANSWER_SHEET_FOOTER_MM;
        const max = gridMaxRows();
        expect(answerSheetPageMargins().top + ANSWER_SHEET_CONTINUATION_MM).toBeLessThanOrEqual(
            ANSWER_SHEET_FIRST_BLOCK_MM
        );
        const [tallest] = answerSheetPages(makeTest({ questions: [matrix(max)] }))[0].blocks;
        expect(tallest.space.kind).toBe('grid');
        expect(tallest.y + tallest.height).toBeLessThanOrEqual(bottomLimit);
        expect(answerSpaceFor(matrix(max + 1)).kind).toBe('subitems');
    });

    it('continues numbered lines taller than a page onto the next page, numbering carried on', () => {
        const bottomLimit = EXAM_PAGE_MM.height - answerSheetPageMargins().bottom - ANSWER_SHEET_FOOTER_MM;
        const matrix = (rows: number) =>
            q({
                id: `m${rows}`,
                type: 'matrix',
                points: rows,
                prompt: 'p',
                matrixColumns: [
                    { id: 't', text: 'T' },
                    { id: 'f', text: 'F' },
                ],
                matrixRows: Array.from({ length: rows }, (_, i) => ({
                    id: `r${i}`,
                    text: `s${i}`,
                    correctColumnId: 't',
                })),
            });
        const cloze = q({
            id: 'cz',
            type: 'cloze',
            points: 60,
            prompt: Array.from({ length: 60 }, (_, i) => `w${i} {{a${i}}}`).join(' '),
        });
        for (const questions of [
            [matrix(26)],
            [matrix(30)],
            [...choiceQuestions(3), matrix(30)],
            [cloze],
            [...choiceQuestions(10), cloze, ...choiceQuestions(2)],
        ]) {
            const pages = answerSheetPages(makeTest({ questions }));
            for (const page of pages) {
                for (const block of page.blocks) expect(block.y + block.height).toBeLessThanOrEqual(bottomLimit);
            }
            for (const question of questions) {
                const parts = pages.flatMap((page) => page.blocks).filter((b) => b.questionId === question.id);
                if (parts[0].space.kind !== 'subitems') continue;
                const starts = parts.map((b) => b.space.subItemStart ?? 0);
                const counts = parts.map((b) => b.space.subItemCount ?? 0);
                expect(starts).toEqual(counts.map((_, i) => counts.slice(0, i).reduce((a, b) => a + b, 0)));
                expect(counts.reduce((a, b) => a + b, 0)).toBe(subItemCount(question));
            }
        }
        // A block that fits a page still moves whole rather than splitting.
        const short = answerSheetPages(makeTest({ questions: [...choiceQuestions(11), matrix(14)] }));
        expect(short.flatMap((page) => page.blocks).filter((b) => b.questionId === 'm14')).toHaveLength(1);
    });

    it('keeps every question exactly once across the pages', () => {
        const test = makeTest({ questions: choiceQuestions(30) });
        const questionIds = answerSheetPages(test).flatMap((page) => page.blocks.map((b) => b.questionId));
        expect(questionIds).toEqual(test.questions.map((question) => question.id));
    });

    it('reserves the same marker band for markerless sheets, so the layout never has to be inferred', () => {
        expect(answerSheetPageMargins()).toEqual(scanMarkerMarginsMm());
        const test = makeTest({ questions: choiceQuestions(100) });
        expect(answerSheetPages(test).length).toBeGreaterThan(1);
    });
});

describe('answerSpaceFor', () => {
    it('maps question types to their answer-sheet space kind', () => {
        expect(answerSpaceFor(q({ id: 'a', type: 'multiple-choice', points: 1, prompt: 'p', options: [] })).kind).toBe(
            'choice'
        );
        expect(answerSpaceFor(q({ id: 'b', type: 'short-answer', points: 1, prompt: 'p' })).kind).toBe('short');
        expect(answerSpaceFor(q({ id: 'c', type: 'open', points: 1, prompt: 'p' })).kind).toBe('long');
        expect(answerSpaceFor(q({ id: 'd', type: 'numeric', points: 1, prompt: 'p' })).kind).toBe('numeric');
        expect(answerSpaceFor(q({ id: 'e', type: 'audio-response', points: 1, prompt: 'p' })).kind).toBe('none');

        const matching = answerSpaceFor(
            q({
                id: 'f',
                type: 'matching',
                points: 3,
                prompt: 'p',
                matchingPairs: [
                    { id: '1', left: 'a', right: 'b' },
                    { id: '2', left: 'c', right: 'd' },
                ],
            })
        );
        expect(matching).toEqual({ kind: 'grid', gridRows: 2, optionLetters: ['A', 'B'] });
    });

    // Compile-time exhaustiveness: adding a TestQuestionType without extending this map (and
    // answerSpaceFor) fails typecheck, so no question type can silently inherit the default.
    const EXPECTED_KIND: Record<TestQuestionType, AnswerSpaceKind> = {
        'multiple-choice': 'choice',
        'multiple-response': 'choice',
        'true-false': 'choice',
        'short-answer': 'short',
        'key-word-transformation': 'short',
        translation: 'lines',
        'sentence-builder': 'short',
        open: 'long',
        'marking-points': 'long',
        'can-do-rating': 'none',
        'rating-scale': 'none',
        'two-part': 'grid',
        'vocab-checklist': 'grid',
        'read-aloud': 'none',
        dictogloss: 'long',
        'image-label': 'grid',
        'number-line': 'number-line',
        'elicited-imitation': 'none',
        'rate-sample': 'grid',
        'grammaticality-judgement': 'grid',
        dictation: 'lines',
        numeric: 'numeric',
        cloze: 'subitems',
        'cloze-dropdown': 'grid',
        'cloze-bank': 'grid',
        matrix: 'grid',
        'paradigm-table': 'subitems',
        'error-correction': 'subitems',
        proofread: 'long',
        matching: 'grid',
        ordering: 'grid',
        categorize: 'grid',
        'hot-text': 'choice',
        'audio-response': 'none',
    };

    it('gives a two-part item two bubble rows, or two lines when a part takes several picks', () => {
        const reason = q({
            id: 't-2p',
            type: 'two-part',
            points: 2,
            prompt: 'p',
            twoPart: {
                a: {
                    prompt: 'A?',
                    options: [
                        { id: 'x', text: 'x', isCorrect: true },
                        { id: 'z', text: 'z', isCorrect: false },
                    ],
                },
                b: {
                    prompt: 'Why?',
                    mode: 'reason',
                    options: [
                        { id: 'y', text: 'y', isCorrect: true },
                        { id: 'w', text: 'w', isCorrect: false },
                        { id: 'v', text: 'v', isCorrect: false },
                    ],
                },
            },
        });
        expect(answerSpaceFor(reason)).toEqual({
            kind: 'grid',
            gridRows: 2,
            optionLetters: ['A', 'B', 'C'],
            rowLetters: [
                ['A', 'B'],
                ['A', 'B', 'C'],
            ],
        });
        const evidence = {
            ...reason,
            twoPart: { ...reason.twoPart!, b: { prompt: 'Where?', mode: 'evidence' as const } },
        };
        expect(answerSpaceFor(evidence)).toEqual({ kind: 'subitems', subItemCount: 2 });
    });

    it('maps every question type explicitly (no silent default)', () => {
        const twoPairs = [
            { id: '1', left: 'a', right: 'b' },
            { id: '2', left: 'c', right: 'd' },
        ];
        const fixtures: Record<TestQuestionType, TestQuestion> = {
            'multiple-choice': q({ id: 't-mc', type: 'multiple-choice', points: 1, prompt: 'p', options: [] }),
            'multiple-response': q({ id: 't-mr', type: 'multiple-response', points: 1, prompt: 'p', options: [] }),
            'true-false': q({ id: 't-tf', type: 'true-false', points: 1, prompt: 'p' }),
            'short-answer': q({ id: 't-sa', type: 'short-answer', points: 1, prompt: 'p' }),
            'key-word-transformation': q({
                id: 't-kw',
                type: 'key-word-transformation',
                points: 1,
                prompt: 'p',
            }),
            'sentence-builder': q({
                id: 't-sb',
                type: 'sentence-builder',
                points: 1,
                prompt: '',
                sentenceTargets: ['I go to school'],
            }),
            translation: q({
                id: 't-tr',
                type: 'translation',
                points: 2,
                prompt: 'p',
                translationSource: 'Ik lees.',
                expectedAnswers: ['I // read'],
            }),
            open: q({ id: 't-op', type: 'open', points: 1, prompt: 'p' }),
            'marking-points': q({ id: 't-mp', type: 'marking-points', points: 2, prompt: 'p' }),
            'can-do-rating': q({ id: 't-cd', type: 'can-do-rating', points: 0, prompt: 'p' }),
            'rating-scale': q({ id: 't-rs', type: 'rating-scale', points: 0, prompt: 'p' }),
            'two-part': q({
                id: 't-2p',
                type: 'two-part',
                points: 2,
                prompt: 'p',
                twoPart: {
                    a: { prompt: 'A?', options: [{ id: 'x', text: 'x', isCorrect: true }] },
                    b: { prompt: 'Why?', mode: 'reason', options: [{ id: 'y', text: 'y', isCorrect: true }] },
                },
            }),
            dictation: q({ id: 't-di', type: 'dictation', points: 1, prompt: '', dictationText: 'Hello.' }),
            numeric: q({ id: 't-nu', type: 'numeric', points: 1, prompt: 'p', expectedNumericValue: 4 }),
            cloze: q({ id: 't-cz', type: 'cloze', points: 2, prompt: 'The {{cat}} and the {{dog}}.' }),
            'cloze-dropdown': q({
                id: 't-cd',
                type: 'cloze-dropdown',
                points: 2,
                prompt: 'The {{cat}} and the {{dog}}.',
            }),
            'cloze-bank': q({
                id: 't-cb',
                type: 'cloze-bank',
                points: 2,
                prompt: 'The {{cat}} and the {{dog}}.',
            }),
            'paradigm-table': q({
                id: 't-pt',
                type: 'paradigm-table',
                points: 2,
                prompt: '',
                paradigmColumns: [
                    { id: 'inf', label: 'Infinitive' },
                    { id: 'past', label: 'Past' },
                ],
                paradigmRows: [{ id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] } } }],
            }),
            matrix: q({
                id: 't-ma',
                type: 'matrix',
                points: 2,
                prompt: '',
                matrixColumns: [
                    { id: 'c1', text: 'Right' },
                    { id: 'c2', text: 'Wrong' },
                ],
                matrixRows: [
                    { id: 'r1', text: 'One', correctColumnId: 'c2' },
                    { id: 'r2', text: 'Two', correctColumnId: 'c1' },
                ],
            }),
            'error-correction': q({
                id: 't-ec',
                type: 'error-correction',
                points: 4,
                prompt: '',
                errorPassage: 'He [[go|goes]] to school [[every]] day.',
            }),
            proofread: q({
                id: 't-pr',
                type: 'proofread',
                points: 2,
                prompt: 'p',
                proofPassage: 'I saw [[their|there]]{sp} cat.',
            }),
            matching: q({ id: 't-mt', type: 'matching', points: 2, prompt: 'p', matchingPairs: twoPairs }),
            'image-label': q({
                id: 't-il',
                type: 'image-label',
                points: 2,
                prompt: 'p',
                imageLabelZones: [
                    { id: 'z1', rect: { x: 0, y: 0, w: 10, h: 10 }, correctLabel: 'roof' },
                    { id: 'z2', rect: { x: 50, y: 50, w: 10, h: 10 }, correctLabel: 'door' },
                ],
            }),
            'elicited-imitation': q({
                id: 't-ei',
                type: 'elicited-imitation',
                points: 4,
                prompt: 'p',
                eiSentences: [{ id: 'a', text: 'I like tea.' }],
            }),
            'rate-sample': q({
                id: 't-rs',
                type: 'rate-sample',
                points: 2,
                prompt: 'p',
                rateSample: {
                    criteria: [
                        {
                            id: 'c1',
                            title: 'Grammar',
                            levels: [
                                { id: 'a', label: 'Weak' },
                                { id: 'b', label: 'Strong' },
                            ],
                        },
                        {
                            id: 'c2',
                            title: 'Range',
                            levels: [
                                { id: 'a', label: 'Low' },
                                { id: 'b', label: 'Mid' },
                                { id: 'c', label: 'High' },
                            ],
                        },
                    ],
                    reference: [],
                },
            }),
            'grammaticality-judgement': q({
                id: 't-gjt',
                type: 'grammaticality-judgement',
                points: 2,
                prompt: 'p',
                gjtItems: [
                    { id: 'a', sentence: 'She runs.', grammatical: true },
                    { id: 'b', sentence: 'She run.', grammatical: false },
                ],
            }),
            'number-line': q({
                id: 't-nl',
                type: 'number-line',
                points: 2,
                prompt: 'p',
                numberLine: { min: 0, max: 100 },
                numberLineTargets: [{ id: 'a', value: 25 }],
            }),
            dictogloss: q({
                id: 't-dg',
                type: 'dictogloss',
                points: 3,
                prompt: 'Listen, take notes, then write the text.',
                markingPoints: [{ id: 'p1', accept: ['rain'] }],
            }),
            'read-aloud': q({
                id: 't-ra',
                type: 'read-aloud',
                points: 2,
                prompt: 'Read aloud.',
                readAloudPassage: 'The cat sat on the mat.',
            }),
            'vocab-checklist': q({
                id: 't-vc',
                type: 'vocab-checklist',
                points: 2,
                prompt: 'p',
                vocabChecklistItems: [
                    { id: 'w1', word: 'kitchen', band: 'A1' },
                    { id: 'w2', word: 'blorth', pseudo: true },
                ],
            }),
            ordering: q({
                id: 't-or',
                type: 'ordering',
                points: 2,
                prompt: 'p',
                orderItems: [
                    { id: '1', text: 'First' },
                    { id: '2', text: 'Second' },
                ],
            }),
            categorize: q({
                id: 't-ca',
                type: 'categorize',
                points: 2,
                prompt: 'p',
                categories: [
                    { id: 'c1', label: 'A' },
                    { id: 'c2', label: 'B' },
                ],
                categorizeItems: [
                    { id: '1', text: 'x', categoryId: 'c1' },
                    { id: '2', text: 'y', categoryId: 'c2' },
                ],
            }),
            'hot-text': q({
                id: 't-ht',
                type: 'hot-text',
                points: 1,
                prompt: 'select',
                hotTextPassage: 'The [[quick brown fox]] jumps over the [[lazy dog]].',
                hotTextCorrectIndices: [1],
            }),
            'audio-response': q({ id: 't-ar', type: 'audio-response', points: 1, prompt: 'p' }),
        };
        for (const [type, question] of Object.entries(fixtures) as [TestQuestionType, TestQuestion][]) {
            expect(answerSpaceFor(question).kind, type).toBe(EXPECTED_KIND[type]);
        }
        expect(answerSpaceFor(fixtures.categorize)).toEqual({ kind: 'grid', gridRows: 2, optionLetters: ['A', 'B'] });
        expect(answerKeyText(fixtures.categorize)).toBe('1 → A (A) · 2 → B (B)');
    });
});

describe('grid answer space', () => {
    it('gives each row of a grid its own row of bubbles in the block height', () => {
        const height = (rows: number) =>
            answerSheetGeometry({
                id: 't',
                name: 'g',
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '',
                questions: [
                    q({
                        id: 'm',
                        type: 'matrix',
                        points: 1,
                        prompt: '',
                        matrixColumns: [{ id: 'c', text: 'Yes' }],
                        matrixRows: Array.from({ length: rows }, (_, i) => ({
                            id: `r${i}`,
                            text: `${i}`,
                            correctColumnId: 'c',
                        })),
                    }),
                ],
            })[0].height;
        expect(height(5) - height(2)).toBe(3 * GRID_ROW_MM);
    });

    it('names the letter range for instructions', () => {
        expect(letterRange([{ letter: 'A' }, { letter: 'B' }, { letter: 'C' }])).toBe('A–C');
        expect(letterRange([{ letter: 'A' }])).toBe('A');
        expect(letterRange([])).toBe('');
    });
});

describe('clozeBookletParts', () => {
    it('leaves gaps blank (never the answer) and numbers them', () => {
        const question = q({
            id: 'cz',
            type: 'cloze',
            points: 2,
            prompt: 'The {{cat|kitten}} sat on the {{mat|rug}}.',
        });
        const parts = clozeBookletParts(question);
        const blanks = parts.filter((p) => p.blankNumber !== undefined);
        expect(blanks).toEqual([
            { text: '', blankNumber: 1 },
            { text: '', blankNumber: 2 },
        ]);
        expect(parts.some((p) => p.text.includes('cat') || p.text.includes('mat'))).toBe(false);
    });
});

describe('paradigm table on paper', () => {
    const table = {
        id: 'pt',
        type: 'paradigm-table',
        points: 3,
        prompt: '',
        paradigmColumns: [
            { id: 'inf', label: 'Infinitive' },
            { id: 'past', label: 'Past' },
            { id: 'pp', label: 'Participle' },
        ],
        paradigmRows: [
            { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] }, pp: { accept: ['gone'] } } },
            { id: 'be', cells: { inf: { given: 'be' }, past: { accept: ['was', 'were'] }, pp: { given: 'been' } } },
        ],
    } as TestQuestion;

    it('prints given cells and numbers the gaps in reading order', () => {
        expect(paradigmBookletData(table)).toEqual({
            columns: ['Infinitive', 'Past', 'Participle'],
            rows: [
                [{ text: 'go' }, { number: 1 }, { number: 2 }],
                [{ text: 'be' }, { number: 3 }, { text: 'been' }],
            ],
        });
    });

    it('answers each numbered gap on its own answer-sheet line and keys it by number', () => {
        expect(answerSpaceFor(table)).toEqual({ kind: 'subitems', subItemCount: 3 });
        expect(answerKeyText(table)).toBe('1 → went · 2 → gone · 3 → was / were');
        expect(paperInstructions(table)).toEqual([{ key: 'paper_paradigm_table' }]);
    });
});

describe('per-part grading keys', () => {
    it('keys each typed gap by its number', () => {
        const cloze = {
            id: 'c',
            type: 'cloze',
            points: 2,
            prompt: 'I {{have}} lived here {{since|for}} 2010.',
        } as TestQuestion;
        expect(answerKeyText(cloze)).toBe('1 → have · 2 → since / for');
    });

    it('keys matching and ordering rows by letter with the word they stand for', () => {
        const matching = {
            id: 'm',
            type: 'matching',
            points: 2,
            prompt: '',
            matchingPairs: [
                { id: 'p1', left: 'Dog', right: 'Woof' },
                { id: 'p2', left: 'Cat', right: 'Meow' },
            ],
        } as TestQuestion;
        const letters = new Map(matchingRightChoices(matching).map((c) => [c.text, c.letter]));
        expect(answerKeyText(matching)).toBe(`1 → ${letters.get('Woof')} (Woof) · 2 → ${letters.get('Meow')} (Meow)`);

        const ordering = {
            id: 'o',
            type: 'ordering',
            points: 3,
            prompt: '',
            orderItems: [
                { id: 'a', text: 'Wake up' },
                { id: 'b', text: 'Shower' },
                { id: 'c', text: 'Leave' },
            ],
        } as TestQuestion;
        const letterOf = new Map(orderingBookletItems(ordering).map((i) => [i.text, i.letter]));
        expect(answerKeyText(ordering)).toBe(
            `1 → ${letterOf.get('Wake up')} (Wake up) · 2 → ${letterOf.get('Shower')} (Shower) · 3 → ${letterOf.get('Leave')} (Leave)`
        );
    });
});

describe('orderingBookletItems', () => {
    it('never prints items in their stored (correct-order) sequence', () => {
        const question = q({
            id: 'seed-that-reorders',
            type: 'ordering',
            points: 4,
            prompt: 'p',
            orderItems: [
                { id: '1', text: 'first' },
                { id: '2', text: 'second' },
                { id: '3', text: 'third' },
                { id: '4', text: 'fourth' },
            ],
        });
        const items = orderingBookletItems(question);
        expect(items.map((i) => i.text).sort()).toEqual(['first', 'fourth', 'second', 'third']);
        expect(items.map((i) => i.text)).not.toEqual(['first', 'second', 'third', 'fourth']);
    });
});

describe('clozeBookletParts line breaks', () => {
    it('keeps paragraph breaks from the cloze prompt instead of collapsing them into spaces', () => {
        const question = { id: 'c', type: 'cloze', points: 1, prompt: 'One {{a}}.\nTwo.\n\nThree.' } as TestQuestion;
        const text = clozeBookletParts(question)
            .map((p) => (p.blankNumber ? `(${p.blankNumber})` : p.text))
            .join('');
        expect(text).toBe('One (1).\nTwo.\n\nThree.');
    });
});

describe('answerSheetQrPayload variants', () => {
    it('prints the member selection only when there is one', () => {
        expect(JSON.parse(answerSheetQrPayload('t1', undefined, { variants: ['a2'] })).variants).toEqual(['a2']);
        expect(JSON.parse(answerSheetQrPayload('t1', 's1', { variants: [] }))).not.toHaveProperty('variants');
    });
});

describe('answerSheetQrPayload', () => {
    it('identifies the sheet without a page number, since the marker repeats on every page', () => {
        expect(JSON.parse(answerSheetQrPayload('t1', 's1'))).toEqual({
            testId: 't1',
            studentId: 's1',
            sheetType: 'answer',
            layout: ANSWER_SHEET_LAYOUT,
        });
    });

    it('records the printed page count and marker mode for batch ingestion', () => {
        expect(JSON.parse(answerSheetQrPayload('t1', 's1', { pages: 3 }))).toEqual({
            testId: 't1',
            studentId: 's1',
            sheetType: 'answer',
            layout: ANSWER_SHEET_LAYOUT,
            pages: 3,
        });
    });
});

describe('matrix and cloze-bank paper helpers', () => {
    const matrix = q({
        id: 'qm',
        type: 'matrix',
        points: 2,
        prompt: '',
        matrixColumns: [
            { id: 'c1', text: 'Right' },
            { id: 'c2', text: 'Wrong' },
        ],
        matrixRows: [
            { id: 'r1', text: 'One', correctColumnId: 'c2' },
            { id: 'r2', text: 'Two', correctColumnId: 'c1' },
        ],
    });
    const bank = q({
        id: 'qb',
        type: 'cloze-bank',
        points: 2,
        prompt: 'The {{cat}} and the {{dog}}.',
        bankDistractors: ['cow'],
    });

    it('prints lettered columns and numbered rows, with a letter key', () => {
        expect(matrixBookletData(matrix).columns.map((c) => c.letter)).toEqual(['A', 'B']);
        expect(answerKeyText(matrix)).toBe('1 → B (Wrong) · 2 → A (Right)');
        expect(subItemCount(matrix)).toBe(2);
        expect(answerSpaceFor(matrix)).toEqual({ kind: 'grid', gridRows: 2, optionLetters: ['A', 'B'] });
    });

    it('ignores rich-text markup around the gaps in tiles and key', () => {
        const rich = { ...bank, prompt: '<p>The {{cat}} and the {{dog}}.</p>' };
        expect(
            bankBookletTiles(rich)
                .map((t) => t.text)
                .sort()
        ).toEqual(['cat', 'cow', 'dog']);
        expect(answerKeyText(rich)).toBe(answerKeyText(bank));
    });

    it('prints a shuffled word box and keys each gap to its tile letter', () => {
        const tiles = bankBookletTiles(bank);
        expect(tiles.map((t) => t.text).sort()).toEqual(['cat', 'cow', 'dog']);
        const letterOf = (text: string) => tiles.find((t) => t.text === text)!.letter;
        expect(answerKeyText(bank)).toBe(`1 → ${letterOf('cat')} (cat) · 2 → ${letterOf('dog')} (dog)`);
        expect(subItemCount(bank)).toBe(2);
    });
});

describe('cloze-dropdown paper options', () => {
    const dropdown = q({
        id: 'qdd',
        type: 'cloze-dropdown',
        points: 2,
        prompt: "She {{=doesn't|=does not|~don't}} likes {{=tea}}.",
    });

    it('prints each gap’s choices as lettered options', () => {
        const [first, second] = clozeDropdownBookletData(dropdown);
        expect(first.number).toBe(1);
        expect(first.options.map((option) => [option.letter, option.text])).toEqual([
            ['A', "doesn't"],
            ['B', 'does not'],
            ['C', "don't"],
        ]);
        expect(second.options.map((option) => option.letter)).toEqual(['A']);
        expect(subItemCount(dropdown)).toBe(2);
    });

    it('keys the accepted answers as the printed letters', () => {
        expect(answerKeyText(dropdown)).toBe("1 → A (doesn't) / B (does not) · 2 → A (tea)");
    });

    it('deduplicates repeated options case-insensitively', () => {
        const repeated = { ...dropdown, prompt: 'Pick {{=cat|Cat|dog}}.' };
        expect(clozeDropdownBookletData(repeated)[0].options).toEqual([
            { letter: 'A', text: 'cat' },
            { letter: 'B', text: 'dog' },
        ]);
    });

    it('keeps rich-text markup out of the printed option text', () => {
        const rich = { ...dropdown, prompt: '<p>She {{=does not|~do not}} likes tea.</p>' };
        expect(clozeDropdownBookletData(rich)[0].options.map((option) => option.text)).toEqual(['does not', 'do not']);
    });
});

describe('error-correction and sentence-builder paper helpers', () => {
    const errors = q({
        id: 'qe',
        type: 'error-correction',
        points: 4,
        prompt: '',
        errorPassage: 'He [[go|goes]] to school [[every]] day.',
    });
    const builder = q({
        id: 'qs',
        type: 'sentence-builder',
        points: 2,
        prompt: '',
        sentenceTargets: ['I go to school'],
    });

    it('numbers fragments without printing the corrections and keys them', () => {
        expect(errorBookletParts(errors).map((p) => p.number)).toEqual([undefined, 1, undefined, 2, undefined]);
        expect(JSON.stringify(errorBookletParts(errors))).not.toContain('goes');
        expect(answerKeyText(errors)).toBe('1 → goes · 2 → ✓');
        expect(subItemCount(errors)).toBe(2);
    });

    it('keys every accepted correction', () => {
        const multi = { ...errors, errorPassage: 'He [[go|goes|is going]] to school.' };
        expect(answerKeyText(multi)).toBe('1 → goes / is going');
    });

    it('prints shuffled tiles but keys the accepted sentence', () => {
        expect(
            builderBookletTiles(builder)
                .map((t) => t.text)
                .sort()
        ).toEqual(['I', 'go', 'school', 'to']);
        expect(answerKeyText(builder)).toBe('I go to school');
        expect(answerSpaceFor(builder)).toEqual({ kind: 'short' });
    });
});

describe('paper instructions', () => {
    const en = enLocale.tests.export.exam as Record<string, string>;
    const keysIn = (dict: Record<string, string>, key: string) => key in dict || `${key}_other` in dict;

    it('tells the student what to write, with limits where the screen would enforce them', () => {
        const keys = (question: TestQuestion) => paperInstructions(question).map((l) => l.key);
        expect(keys(q({ id: 'a', type: 'multiple-choice', points: 1, prompt: 'p' }))).toEqual([]);
        expect(keys(q({ id: 'b', type: 'multiple-response', points: 1, prompt: 'p' }))).toEqual(['paper_multi_select']);
        expect(
            paperInstructions(
                q({
                    id: 'c',
                    type: 'matching',
                    points: 1,
                    prompt: 'p',
                    matchingPairs: [{ id: '1', left: 'a', right: 'b' }],
                    matchingDistractors: ['x', 'y'],
                })
            )
        ).toEqual([{ key: 'paper_matching' }, { key: 'paper_extra_options', params: { count: 2 } }]);
        expect(
            keys(q({ id: 'd', type: 'cloze-bank', points: 1, prompt: 'A {{b}} c.', bankDistractors: ['z'] }))
        ).toEqual(['paper_cloze_bank', 'paper_bank_unique', 'paper_bank_extra']);
        expect(keys(q({ id: 't', type: 'translation', points: 2, prompt: 'p' }))).toEqual(['paper_translation']);
        expect(keys(q({ id: 'e', type: 'cloze-bank', points: 1, prompt: 'A {{b}} c.', bankUniqueUse: false }))).toEqual(
            ['paper_cloze_bank']
        );
        expect(paperInstructions(q({ id: 'f', type: 'key-word-transformation', points: 1, prompt: 'p' }))).toEqual([
            { key: 'paper_kwt', params: { min: 2, max: 5 } },
        ]);
        expect(
            paperInstructions(
                q({
                    id: 'g',
                    type: 'key-word-transformation',
                    points: 1,
                    prompt: 'p',
                    answerWordLimit: { min: 3, max: 6 },
                })
            )[0].params
        ).toEqual({ min: 3, max: 6 });
        expect(paperInstructions(q({ id: 'h', type: 'numeric', points: 1, prompt: 'p', numericUnit: ' km ' }))).toEqual(
            [{ key: 'paper_numeric_unit', params: { unit: 'km' } }]
        );
        expect(keys(q({ id: 'i', type: 'numeric', points: 1, prompt: 'p' }))).toEqual([]);
    });

    it('only uses keys every locale has', async () => {
        const all: TestQuestion[] = [
            'multiple-response',
            'matching',
            'cloze',
            'cloze-dropdown',
            'cloze-bank',
            'ordering',
            'key-word-transformation',
            'sentence-builder',
            'numeric',
            'dictation',
            'error-correction',
            'hot-text',
            'categorize',
            'matrix',
        ].map((type, i) =>
            q({
                id: `x${i}`,
                type: type as TestQuestion['type'],
                points: 1,
                prompt: 'A {{b}} c.',
                numericUnit: 'kg',
                bankDistractors: ['z'],
                matchingPairs: [{ id: '1', left: 'a', right: 'b' }],
                matchingDistractors: ['y'],
            })
        );
        const keys = new Set([
            ...all.flatMap((question) => paperInstructions(question).map((l) => l.key)),
            listeningNote(undefined).key,
            listeningNote(2).key,
            'paper_hint_screen_wording',
            'paper_hint_error_count',
        ]);
        for (const lang of ['en', 'nl', 'fr', 'de', 'es']) {
            const dict = (await import(`../locales/${lang}.json`)).default.tests.export.exam as Record<string, string>;
            for (const key of keys) expect(keysIn(dict, key), `${lang}: ${key}`).toBe(true);
        }
        expect(keysIn(en, 'paper_hot_text')).toBe(true);
    });

    it('treats spoken text and dictation as listening, and names a play limit', () => {
        expect(isListening({ spokenText: 'Hello' })).toBe(true);
        expect(isListening({ spokenText: '  ' })).toBe(false);
        expect(isListening({ type: 'dictation' })).toBe(true);
        expect(isListening({ type: 'dictogloss', dictoglossSource: 'text', spokenText: 'Old' })).toBe(false);
        expect(isListening({ type: 'dictogloss', spokenText: 'Old' })).toBe(true);
        expect(listeningNote(undefined)).toEqual({ key: 'audio_note' });
        expect(listeningNote(2)).toEqual({ key: 'audio_note_plays', params: { count: 2 } });
    });

    it('flags screen wording, but not ordinary uses of the same words', () => {
        const hints = (prompt: string) => paperWordingHints(q({ id: 's', type: 'short-answer', points: 1, prompt }));
        expect(hints('<p>Click the right word.</p>')).toEqual(['screen_wording']);
        expect(hints('Type your answer below.')).toEqual(['screen_wording']);
        expect(hints('Sleep de woorden naar de juiste plek.')).toEqual(['screen_wording']);
        expect(hints('What type of rock is this?')).toEqual([]);
        expect(hints('Name a dropout rate.')).toEqual([]);
        expect(hints('How many hours do you sleep?')).toEqual([]);
        expect(hints('Is tap water safe here?')).toEqual([]);
    });

    it('flags an error passage whose every numbered part is an error', () => {
        const ec = (errorPassage: string) =>
            paperWordingHints(q({ id: 'e', type: 'error-correction', points: 1, prompt: 'Fix', errorPassage }));
        expect(ec('He [[go|goes]] to [[school|scool]].')).toEqual(['error_count_visible']);
        expect(ec('He [[go|goes]] to [[school]].')).toEqual([]);
        expect(ec('No fragments.')).toEqual([]);
    });
});

describe('answer-sheet spaces fit what is written', () => {
    it('gives each dropdown gap its own option letters', () => {
        const space = answerSpaceFor(
            q({ id: 'd', type: 'cloze-dropdown', points: 2, prompt: 'I {{go|went|gone}} and {{ran|run}}.' })
        );
        expect(space.kind).toBe('grid');
        expect(gridRowLetters(space, 0)).toEqual(['A', 'B', 'C']);
        expect(gridRowLetters(space, 1)).toEqual(['A', 'B']);
    });

    it('keeps numbered lines when parts are missing or there are too many letters for a row', () => {
        expect(answerSpaceFor(q({ id: 'c', type: 'categorize', points: 1, prompt: 'p', categories: [] }))).toEqual({
            kind: 'subitems',
            subItemCount: 1,
        });
        const wide = q({
            id: 'w',
            type: 'cloze-bank',
            points: 1,
            prompt: 'A {{b}} c.',
            bankDistractors: Array.from({ length: GRID_MAX_COLUMNS }, (_, i) => `x${i}`),
        });
        expect(answerSpaceFor(wide).kind).toBe('subitems');
        const manyFragments = q({
            id: 'h',
            type: 'hot-text',
            points: 1,
            prompt: 'p',
            hotTextPassage: Array.from({ length: CHOICE_MAX_OPTIONS + 1 }, (_, i) => `[[w${i}]]`).join(' '),
            hotTextCorrectIndices: [0],
        });
        expect(answerSpaceFor(manyFragments)).toEqual({ kind: 'subitems', subItemCount: 1 });
    });

    it('numbers hot-text bubbles by fragment, gives dictation lines and prints a numeric unit', () => {
        expect(
            answerSpaceFor(
                q({
                    id: 'h',
                    type: 'hot-text',
                    points: 1,
                    prompt: 'p',
                    hotTextPassage: '[[a]] b [[c]]',
                    hotTextCorrectIndices: [1],
                })
            )
        ).toEqual({ kind: 'choice', optionLetters: ['1', '2'], multiSelect: true });
        expect(answerSpaceFor(q({ id: 'd', type: 'dictation', points: 1, prompt: 'p' }))).toEqual({
            kind: 'lines',
            lineCount: DICTATION_LINES,
        });
        expect(answerSpaceFor(q({ id: 'n', type: 'numeric', points: 1, prompt: 'p', numericUnit: ' cm ' }))).toEqual({
            kind: 'numeric',
            unit: 'cm',
        });
    });
});
