import { describe, it, expect, beforeAll } from 'vitest';
import { initTestI18n } from '../test-utils/initI18n';
import {
    formatGivenAnswer,
    formatCorrectAnswer,
    describeTestCefr,
    buildTestStudentSummary,
    buildAnswerRows,
    describeTestMeta,
    pickLatestAttempt,
    calcLinkedItemAccuracies,
} from './testAnswerText';
import type { Student, StudentTest, Test, TestQuestion } from '../types';

beforeAll(async () => {
    await initTestI18n();
});

const mc: TestQuestion = {
    id: 'q1',
    prompt: 'She ___ to school.',
    type: 'multiple-choice',
    points: 1,
    options: [
        { id: 'o1', text: 'go', isCorrect: false },
        { id: 'o2', text: 'goes', isCorrect: true },
    ],
};

const matching: TestQuestion = {
    id: 'q2',
    prompt: 'Match',
    type: 'matching',
    points: 2,
    matchingPairs: [
        { id: 'p1', left: 'cat', right: 'kat' },
        { id: 'p2', left: 'dog', right: 'hond' },
    ],
};

describe('formatGivenAnswer / formatCorrectAnswer', () => {
    it('multiple-choice given + correct', () => {
        expect(formatGivenAnswer(mc, { questionId: 'q1', response: 'o1' })).toBe('go');
        expect(formatCorrectAnswer(mc)).toBe('goes');
    });

    it('missing answer is a no-response marker', () => {
        expect(formatGivenAnswer(mc, undefined)).toBe('(no response)');
    });

    it('matching pairs render both given and correct', () => {
        const given = formatGivenAnswer(matching, {
            questionId: 'q2',
            response: JSON.stringify({ p1: 'p2', p2: 'p2' }),
        });
        expect(given).toBe('cat → hond; dog → hond');
        expect(formatCorrectAnswer(matching)).toBe('cat → kat; dog → hond');
    });

    it('matching shows a distractor the student picked', () => {
        const withDistractors = { ...matching, matchingDistractors: ['', 'vis'] };
        const given = formatGivenAnswer(withDistractors, {
            questionId: 'q2',
            response: JSON.stringify({ p1: 'distractor-0', p2: 'p2' }),
        });
        expect(given).toBe('cat → vis; dog → hond');
    });

    it('open-ended has no correct answer', () => {
        expect(formatCorrectAnswer({ id: 'q', prompt: '', type: 'open', points: 5 })).toBe('');
    });

    it('two-part lists each part, with the evidence fragments for an evidence part', () => {
        const twoPart: TestQuestion = {
            id: 'q3',
            prompt: 'Read.',
            type: 'two-part',
            points: 2,
            twoPart: {
                a: {
                    prompt: 'How does Tom feel?',
                    options: [
                        { id: 'sad', text: 'Sad', isCorrect: true },
                        { id: 'glad', text: 'Glad', isCorrect: false },
                    ],
                },
                b: {
                    prompt: 'Which line shows it?',
                    mode: 'evidence',
                    hotTextPassage: '[[Tom sat alone.]] [[He smiled.]]',
                    hotTextCorrectIndices: [0],
                },
            },
        };
        expect(formatGivenAnswer(twoPart, { questionId: 'q3', response: '{"a":"glad","b":[1]}' })).toBe(
            'A: Glad · B: He smiled.'
        );
        expect(formatGivenAnswer(twoPart, { questionId: 'q3', response: '{"a":"sad"}' })).toBe('A: Sad · B: —');
        expect(formatCorrectAnswer(twoPart)).toBe('A: Sad · B: Tom sat alone.');
    });

    it('multi-select grid lists every ticked column per row', () => {
        const grid: TestQuestion = {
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
        };
        expect(formatGivenAnswer(grid, { questionId: 'mg', response: '{"d":["take"]}' })).toBe(
            'a decision → take; a sneeze → ___'
        );
        expect(formatCorrectAnswer(grid)).toBe('a decision → make, take; a sneeze → —');
    });

    it('true-false with an unset correctBoolean matches the scorer (true is correct)', () => {
        expect(formatCorrectAnswer({ id: 'q', prompt: '', type: 'true-false', points: 1 })).toBe('True');
        expect(formatCorrectAnswer({ id: 'q', prompt: '', type: 'true-false', points: 1, correctBoolean: false })).toBe(
            'False'
        );
    });
});

describe('pickLatestAttempt', () => {
    const at = (id: string, attemptNumber: number): StudentTest => ({
        id,
        testId: 't1',
        studentId: 's1',
        answers: [],
        status: 'graded',
        startedAt: '2024-01-01T00:00:00.000Z',
        attemptNumber,
    });
    it('returns null for an empty list', () => {
        expect(pickLatestAttempt([])).toBeNull();
    });
    it('picks the highest attemptNumber regardless of array order', () => {
        expect(pickLatestAttempt([at('a', 2), at('b', 1), at('c', 3)])?.id).toBe('c');
    });
});

const baseTest: Test = {
    id: 't1',
    name: 'Quiz',
    questions: [mc],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-01T00:00:00.000Z',
};

const student: Student = { id: 's1', name: 'Jane' } as Student;

describe('describeTestCefr', () => {
    it('regular test reports target + achieved against 70% threshold', () => {
        const test: Test = { ...baseTest, cefrTargetLevel: 'B1', cefrSkill: 'reading' };
        const st: StudentTest = {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: [{ questionId: 'q1', response: 'o2' }],
            status: 'graded',
            startedAt: '2024-01-02T00:00:00.000Z',
        };
        expect(describeTestCefr(test, st)).toContain('B1');
        expect(describeTestCefr(test, st)).toContain('achieved');
    });

    it('returns null when the test carries no CEFR data', () => {
        expect(describeTestCefr(baseTest, null)).toBeNull();
    });

    it('includes class-wide adjustment points in the achievement calculation', () => {
        const test: Test = { ...baseTest, cefrTargetLevel: 'B1' };
        const st: StudentTest = {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: [{ questionId: 'q1', response: 'o1' }], // 0/1 raw → 0%
            adjustmentPoints: 1, // +1 → 1/1 → 100%
            status: 'graded',
            startedAt: '2024-01-02T00:00:00.000Z',
        };
        expect(describeTestCefr(test, st)).toContain('achieved');
    });

    it('honours a configurable achieve threshold', () => {
        const test: Test = { ...baseTest, cefrTargetLevel: 'B1' };
        const st: StudentTest = {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: [{ questionId: 'q1', response: 'o2' }], // 100%
            status: 'graded',
            startedAt: '2024-01-02T00:00:00.000Z',
        };
        expect(describeTestCefr(test, st, 100)).toContain('achieved');
        expect(describeTestCefr(test, st, 100)).toContain('threshold 100%');

        const partial: StudentTest = {
            ...st,
            answers: [{ questionId: 'q1', response: 'o1' }], // 0%
        };
        expect(describeTestCefr(test, partial, 1)).toContain('not yet');
    });
});

describe('buildAnswerRows status', () => {
    const twoQ: Test = { ...baseTest, questions: [mc, matching] };
    it('marks correct, wrong and blank answers', () => {
        const st: StudentTest = {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: [{ questionId: 'q1', response: 'o2' }], // q1 correct, q2 unanswered
            status: 'graded',
            startedAt: '2024-01-02T00:00:00.000Z',
        };
        const rows = buildAnswerRows(twoQ, st, twoQ.questions);
        expect(rows[0].status).toBe('correct');
        expect(rows[1].status).toBe('blank');
    });
});

describe('describeTestMeta', () => {
    it('reports time on task and proctor flags', () => {
        const st: StudentTest = {
            id: 'st1',
            testId: 't1',
            studentId: 's1',
            answers: [],
            status: 'submitted',
            startedAt: '2024-01-02T10:00:00.000Z',
            submittedAt: '2024-01-02T10:15:00.000Z',
            events: [{ type: 'tab_switch', at: '2024-01-02T10:05:00.000Z' }],
        };
        const lines = describeTestMeta(st);
        expect(lines.some((l) => l.includes('15 min'))).toBe(true);
        expect(lines.some((l) => l.includes('tab switch'))).toBe(true);
    });
});

const gradedSubmission: StudentTest = {
    id: 'st1',
    testId: 't1',
    studentId: 's1',
    answers: [{ questionId: 'q1', response: 'o1' }],
    status: 'graded',
    startedAt: '2024-01-02T00:00:00.000Z',
};

describe('buildTestStudentSummary', () => {
    it('shows only the condensed header fields and no per-question rows', () => {
        const out = buildTestStudentSummary(baseTest, gradedSubmission, student, baseTest.questions, {
            className: '3HAVO',
        });
        expect(out).toContain('Name: Jane');
        expect(out).toContain('Class: 3HAVO');
        expect(out).toContain('Score: 0% correct');
        expect(out).not.toContain('Given');
        expect(out).not.toContain('Correct:');
        expect(out).not.toContain('Q1.');
    });

    it('shows the supplied level', () => {
        const out = buildTestStudentSummary(baseTest, gradedSubmission, student, baseTest.questions, {
            level: 'HAVO',
        });
        expect(out).toContain('Level: HAVO');
    });

    it('omits the class and level lines when neither is supplied', () => {
        const out = buildTestStudentSummary(baseTest, gradedSubmission, student, baseTest.questions);
        expect(out).not.toContain('Class:');
        expect(out).not.toContain('Level:');
    });
});

describe('calcLinkedItemAccuracies', () => {
    const standard = {
        guid: 'g1',
        statementNotation: 'CCSS.1',
        description: 'Do the thing',
        standardSetTitle: 'CCSS',
        jurisdictionTitle: 'US',
    };
    const grammar = {
        descriptorId: 'gram-1',
        framework: 'grammar' as const,
        categoryId: 'c1',
        categoryLabelEn: 'Tense',
        categoryLabelNl: 'Tijd',
        categoryColor: '#000000',
        descriptionEn: 'Past simple',
        descriptionNl: 'Verleden tijd',
    };
    const linkedTest: Test = {
        ...baseTest,
        questions: [
            { ...mc, id: 'q1', points: 1, linkedStandards: [standard] },
            { ...mc, id: 'q2', prompt: 'Other', points: 2, frameworkDescriptors: [grammar] },
        ],
    };
    const answers: StudentTest = {
        ...gradedSubmission,
        answers: [
            { questionId: 'q1', response: 'o2' },
            { questionId: 'q2', response: 'o1' },
        ],
    };

    it("rolls the student's points up per linked item, strongest first", () => {
        const items = calcLinkedItemAccuracies(
            linkedTest.questions,
            buildAnswerRows(linkedTest, answers, linkedTest.questions)
        );
        expect(items.map((i) => i.label)).toEqual(['CCSS.1', 'Past simple']);
        expect(items.map((i) => i.accuracyPct)).toEqual([100, 0]);
    });

    it('renders the percentage overview in the summary', () => {
        const out = buildTestStudentSummary(linkedTest, answers, student, linkedTest.questions);
        expect(out).toContain('Linked frameworks & grammar');
        expect(out).toContain('\n  100%  CCSS.1\n');
        expect(out).toContain('\n    0%  Past simple');
    });

    it('counts a link listed twice on one question only once', () => {
        const duplicated: Test = {
            ...baseTest,
            questions: [
                { ...mc, id: 'q1', points: 1, linkedStandards: [standard, { ...standard }] },
                { ...mc, id: 'q2', prompt: 'Other', points: 1, linkedStandards: [standard] },
            ],
        };
        const submission: StudentTest = {
            ...gradedSubmission,
            answers: [
                { questionId: 'q1', response: 'o2' },
                { questionId: 'q2', response: 'o1' },
            ],
        };
        const items = calcLinkedItemAccuracies(
            duplicated.questions,
            buildAnswerRows(duplicated, submission, duplicated.questions)
        );
        expect(items).toHaveLength(1);
        expect(items[0].accuracyPct).toBe(50);
    });

    it('counts an unanswered linked question as zero credit', () => {
        const partial: StudentTest = { ...answers, answers: [{ questionId: 'q1', response: 'o2' }] };
        const items = calcLinkedItemAccuracies(
            linkedTest.questions,
            buildAnswerRows(linkedTest, partial, linkedTest.questions)
        );
        expect(items.find((i) => i.label === 'Past simple')?.accuracyPct).toBe(0);
    });
});

describe('matrix and cloze-bank answer text', () => {
    const matrix: TestQuestion = {
        id: 'qm',
        prompt: '',
        type: 'matrix',
        points: 2,
        matrixColumns: [
            { id: 'c1', text: 'True' },
            { id: 'c2', text: 'False' },
        ],
        matrixRows: [
            { id: 'r1', text: 'Sky is blue', correctColumnId: 'c1' },
            { id: 'r2', text: 'Fire is cold', correctColumnId: 'c2' },
        ],
    };
    const bank: TestQuestion = { id: 'qb', prompt: 'A {{cat}} sat.', type: 'cloze-bank', points: 1 };

    it('renders matrix given and correct answers', () => {
        const given = formatGivenAnswer(matrix, { questionId: 'qm', response: '{"r1":"c1"}' });
        expect(given).toBe('Sky is blue → True; Fire is cold → ___');
        expect(formatCorrectAnswer(matrix)).toBe('Sky is blue → True; Fire is cold → False');
    });

    it('renders cloze-bank like a cloze', () => {
        expect(formatGivenAnswer(bank, { questionId: 'qb', response: '{"0":"cat"}' })).toBe('A [cat] sat.');
        expect(formatCorrectAnswer(bank)).toBe('A [cat] sat.');
    });
});

describe('dictation answer text', () => {
    const dictation: TestQuestion = {
        id: 'qd',
        prompt: '',
        type: 'dictation',
        points: 2,
        dictationText: 'Hello there.',
    };
    it('uses the dictated text as the correct answer', () => {
        expect(formatCorrectAnswer(dictation)).toBe('Hello there.');
        expect(formatGivenAnswer(dictation, { questionId: 'qd', response: 'hello' })).toBe('hello');
    });
});

describe('key word transformation answer text', () => {
    it('shows each accepted answer with its marked parts', () => {
        const q: TestQuestion = {
            id: 'qk',
            prompt: '',
            type: 'key-word-transformation',
            points: 2,
            expectedAnswers: ['have worked // for years', 'have been working // for years'],
        };
        expect(formatCorrectAnswer(q)).toBe('have worked + for years / have been working + for years');
    });
});

describe('translation answer text', () => {
    it("shows each accepted translation chunk by chunk, with a chunk's alternatives", () => {
        const q: TestQuestion = {
            id: 'qt',
            prompt: '',
            type: 'translation',
            points: 3,
            expectedAnswers: ['I // [[read|finished]] the book // yesterday'],
        };
        expect(formatCorrectAnswer(q)).toBe('I + read the book/finished the book + yesterday');
    });
});

describe('marking-points answer text', () => {
    it('lists each point with its phrasings, and says how many count', () => {
        const q: TestQuestion = {
            id: 'qm',
            prompt: '',
            type: 'marking-points',
            points: 2,
            markingPoints: [
                { id: 'a', accept: ['light', 'sunlight'] },
                { id: 'b', accept: ['water'] },
                { id: 'c', accept: [] },
            ],
        };
        expect(formatCorrectAnswer(q)).toBe('light/sunlight + water');
        expect(formatCorrectAnswer({ ...q, markingMax: 1 })).toContain('light/sunlight + water');
        expect(formatCorrectAnswer({ ...q, markingMax: 1 })).not.toBe('light/sunlight + water');
    });
});

describe('error-correction and sentence-builder answer text', () => {
    const errors: TestQuestion = {
        id: 'qe',
        prompt: '',
        type: 'error-correction',
        points: 2,
        errorPassage: 'He [[go|goes]] to school [[every]] day.',
    };
    const builder: TestQuestion = {
        id: 'qs',
        prompt: '',
        type: 'sentence-builder',
        points: 2,
        sentenceTargets: ['I go home'],
    };
    it('formats picks with corrections and the correct key', () => {
        expect(formatGivenAnswer(errors, { questionId: 'qe', response: '{"0":"goes","1":""}' })).toBe(
            'go → goes; every'
        );
        expect(formatCorrectAnswer(errors)).toBe('go → goes');
    });
    it('formats the placed sentence and accepted sentences', () => {
        expect(formatGivenAnswer(builder, { questionId: 'qs', response: '["I","go"]' })).toBe('I go');
        expect(formatCorrectAnswer(builder)).toBe('I go home');
    });
});

describe('error-correction alternatives and bad responses', () => {
    const q: TestQuestion = {
        id: 'qe',
        prompt: '',
        type: 'error-correction',
        points: 2,
        errorPassage: 'He [[play|plays|is playing]] [[football]].',
    };
    it('lists every accepted correction', () => {
        expect(formatCorrectAnswer(q)).toBe('play → plays / is playing');
    });
    it('treats wrong-shaped responses as no answer', () => {
        const none = formatGivenAnswer({ ...q, type: 'sentence-builder' }, { questionId: 'qe', response: '{"0":"I"}' });
        expect(none).not.toContain('{');
        expect(formatGivenAnswer(q, { questionId: 'qe', response: '[1,2]' })).toBe(
            formatGivenAnswer(q, { questionId: 'qe', response: '' })
        );
    });
});

describe('dictogloss answer text', () => {
    beforeAll(async () => {
        await initTestI18n();
    });
    const dg: TestQuestion = {
        id: 'd',
        type: 'dictogloss',
        prompt: 'Write',
        points: 2,
        markingPoints: [
            { id: 'r', accept: ['rained', 'rain'] },
            { id: 'w', accept: ['weekend'] },
        ],
    };
    it('gives the written text, not the notes, and the ideas as the key', () => {
        expect(
            formatGivenAnswer(dg, { questionId: 'd', response: '{"notes":"rain","text":"It rained.","writing":true}' })
        ).toBe('It rained.');
        expect(formatGivenAnswer(dg, { questionId: 'd', response: '{"notes":"rain","text":"","writing":false}' })).toBe(
            '(no response)'
        );
        expect(formatCorrectAnswer(dg)).toBe('rained/rain + weekend');
    });
});

describe('read-aloud answer text', () => {
    beforeAll(async () => {
        await initTestI18n();
    });
    const reading: TestQuestion = {
        id: 'r',
        type: 'read-aloud',
        prompt: 'Read',
        points: 2,
        readAloudPassage: 'Sam walks his dog to the park before school starts.',
    };
    const response = JSON.stringify({ dataUri: 'data:audio/webm;base64,AA', mimeType: 'audio/webm', durationSec: 30 });

    it('adds accuracy and rate once the recording is marked', () => {
        expect(formatGivenAnswer(reading, { questionId: 'r', response })).toBe('(audio response)');
        expect(
            formatGivenAnswer(reading, {
                questionId: 'r',
                response,
                readingMarks: [{ wordIndex: 0, code: 'sub' }],
            })
        ).toBe('(audio response) · accuracy 90% · 18 WCPM');
        expect(formatGivenAnswer(reading, { questionId: 'r', response: 'not audio' })).toBe('(no response)');
        expect(formatCorrectAnswer(reading)).toBe('');
    });
});

describe('vocab-checklist answer text', () => {
    beforeAll(async () => {
        await initTestI18n();
    });
    const vocab: TestQuestion = {
        id: 'v',
        type: 'vocab-checklist',
        prompt: 'Words',
        points: 2,
        vocabChecklistItems: [
            { id: 'k', word: 'kitchen', band: 'A1' },
            { id: 'j', word: 'journey', band: 'A2' },
            { id: 'p', word: 'blorth', pseudo: true },
        ],
    };

    it('lists the words the student knows and does not know, and the pseudowords as the key', () => {
        expect(formatGivenAnswer(vocab, { questionId: 'v', response: '{"k":true,"p":false}' })).toBe(
            'Knows: kitchen · Does not know: blorth'
        );
        expect(formatGivenAnswer(vocab, { questionId: 'v', response: '{}' })).not.toContain('kitchen');
        expect(formatCorrectAnswer(vocab)).toBe('Made-up words: blorth');
    });
});
