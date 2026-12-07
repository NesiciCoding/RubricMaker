import { describe, it, expect } from 'vitest';
import {
    calcQuestionBreakdowns,
    calcSkillBreakdowns,
    calcTestStrongWeakSummary,
    mergeTestStrongWeakSummaries,
    bucketForAccuracy,
    calcTestItemAnalysis,
} from './testSummaryAggregator';
import type { Test, StudentTest, TestQuestion, LinkedFrameworkDescriptor } from '../types';

const mcQuestion: TestQuestion = {
    id: 'q-mc',
    prompt: 'Pick the correct option',
    type: 'multiple-choice',
    points: 4,
    options: [
        { id: 'a', text: 'Wrong', isCorrect: false },
        { id: 'b', text: 'Right', isCorrect: true },
    ],
    linkedStandards: [
        {
            guid: 'std-1',
            statementNotation: 'CCSS.A.1',
            description: 'Standard A1',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        },
    ],
};

const saQuestion: TestQuestion = {
    id: 'q-sa',
    prompt: 'Capital of France?',
    type: 'short-answer',
    points: 2,
    expectedAnswer: 'Paris',
    linkedStandards: [
        {
            guid: 'std-1',
            statementNotation: 'CCSS.A.1',
            description: 'Standard A1',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        },
    ],
};

const unlinkedQuestion: TestQuestion = {
    id: 'q-open',
    prompt: 'Explain your reasoning',
    type: 'open',
    points: 6,
};

const makeTest = (overrides: Partial<Test> = {}): Test => ({
    id: 't1',
    name: 'Unit test',
    questions: [mcQuestion, saQuestion, unlinkedQuestion],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
});

const makeStudentTest = (overrides: Partial<StudentTest> = {}): StudentTest => ({
    id: 'st1',
    testId: 't1',
    studentId: 's1',
    answers: [],
    status: 'submitted',
    startedAt: '2026-01-01T09:00:00.000Z',
    ...overrides,
});

describe('bucketForAccuracy', () => {
    it('matches the gradeColor thresholds from periodReportExport', () => {
        expect(bucketForAccuracy(75)).toBe('strong');
        expect(bucketForAccuracy(74.9)).toBe('developing');
        expect(bucketForAccuracy(55)).toBe('developing');
        expect(bucketForAccuracy(54.9)).toBe('weak');
    });
});

describe('calcQuestionBreakdowns — single student', () => {
    it('reports 100% for a correct answer and 0% for an incorrect one', () => {
        const test = makeTest();
        const studentTests = [
            makeStudentTest({
                answers: [
                    { questionId: 'q-mc', response: 'b' },
                    { questionId: 'q-sa', response: 'London' },
                ],
            }),
        ];
        const breakdowns = calcQuestionBreakdowns('s1', studentTests, test);

        const mc = breakdowns.find((b) => b.questionId === 'q-mc');
        const sa = breakdowns.find((b) => b.questionId === 'q-sa');

        expect(mc?.accuracyPct).toBe(100);
        expect(mc?.bucket).toBe('strong');
        expect(sa?.accuracyPct).toBe(0);
        expect(sa?.bucket).toBe('weak');
    });

    it('returns 0 samples for a question the student never answered', () => {
        const test = makeTest();
        const studentTests = [makeStudentTest({ answers: [] })];
        const breakdowns = calcQuestionBreakdowns('s1', studentTests, test);
        expect(breakdowns.every((b) => b.sampleSize === 0 && b.accuracyPct === 0)).toBe(true);
    });

    it('uses manual pointsEarned and scores zero-point questions as 0', () => {
        const zeroPoint: TestQuestion = { id: 'q-zero', prompt: 'Bonus', type: 'open', points: 0 };
        const test = makeTest({ questions: [zeroPoint] });
        const studentTests = [
            makeStudentTest({ answers: [{ questionId: 'q-zero', response: 'x', pointsEarned: 100 }] }),
        ];
        const [row] = calcQuestionBreakdowns('s1', studentTests, test);
        expect(row.sampleSize).toBe(1);
        expect(row.accuracyPct).toBe(0);
    });
});

describe('calcQuestionBreakdowns — cohort mode', () => {
    it('aggregates accuracy across all students when studentId is null', () => {
        const test = makeTest();
        const studentTests = [
            makeStudentTest({ id: 'st1', studentId: 's1', answers: [{ questionId: 'q-mc', response: 'b' }] }),
            makeStudentTest({ id: 'st2', studentId: 's2', answers: [{ questionId: 'q-mc', response: 'a' }] }),
        ];
        const breakdowns = calcQuestionBreakdowns(null, studentTests, test);
        const mc = breakdowns.find((b) => b.questionId === 'q-mc');

        expect(mc?.sampleSize).toBe(2);
        expect(mc?.accuracyPct).toBe(50);
        expect(mc?.bucket).toBe('weak');
    });

    it('ignores StudentTest rows for a different test', () => {
        const test = makeTest();
        const studentTests = [
            makeStudentTest({ id: 'st1', studentId: 's1', answers: [{ questionId: 'q-mc', response: 'b' }] }),
            makeStudentTest({
                id: 'st2',
                testId: 'other-test',
                studentId: 's2',
                answers: [{ questionId: 'q-mc', response: 'a' }],
            }),
        ];
        const breakdowns = calcQuestionBreakdowns(null, studentTests, test);
        const mc = breakdowns.find((b) => b.questionId === 'q-mc');
        expect(mc?.sampleSize).toBe(1);
        expect(mc?.accuracyPct).toBe(100);
    });
});

describe('calcSkillBreakdowns', () => {
    it('rolls up accuracy per linked standard across grouped questions', () => {
        const test = makeTest();
        const studentTests = [
            makeStudentTest({
                answers: [
                    { questionId: 'q-mc', response: 'b' },
                    { questionId: 'q-sa', response: 'Paris' },
                ],
            }),
        ];
        const skills = calcSkillBreakdowns('s1', studentTests, test);
        expect(skills).toHaveLength(1);
        expect(skills[0].groupId).toBe('std-1');
        expect(skills[0].questionIds).toEqual(['q-mc', 'q-sa']);
        expect(skills[0].accuracyPct).toBe(100);
        expect(skills[0].bucket).toBe('strong');
    });

    it('excludes questions with no linked standard or CEFR descriptor from the rollup', () => {
        const test = makeTest();
        const studentTests = [makeStudentTest({ answers: [{ questionId: 'q-open', response: 'anything' }] })];
        const skills = calcSkillBreakdowns('s1', studentTests, test);
        expect(skills.some((s) => s.questionIds.includes('q-open'))).toBe(false);
    });

    it('produces a tie when two groups have identical accuracy', () => {
        const tieTest = makeTest({
            questions: [
                { ...mcQuestion, id: 'q-a', linkedStandards: [{ ...mcQuestion.linkedStandards![0], guid: 'std-a' }] },
                { ...mcQuestion, id: 'q-b', linkedStandards: [{ ...mcQuestion.linkedStandards![0], guid: 'std-b' }] },
            ],
        });
        const studentTests = [
            makeStudentTest({
                answers: [
                    { questionId: 'q-a', response: 'b' },
                    { questionId: 'q-b', response: 'b' },
                ],
            }),
        ];
        const skills = calcSkillBreakdowns('s1', studentTests, tieTest);
        expect(skills).toHaveLength(2);
        expect(skills[0].accuracyPct).toBe(skills[1].accuracyPct);
        expect(skills[0].bucket).toBe(skills[1].bucket);
    });

    it('groups by CEFR descriptor when a question has one instead of a standard', () => {
        const cefrQuestion: TestQuestion = {
            id: 'q-cefr',
            prompt: 'Listening task',
            type: 'multiple-choice',
            points: 2,
            options: [
                { id: 'x', text: 'Wrong', isCorrect: false },
                { id: 'y', text: 'Right', isCorrect: true },
            ],
            linkedCefrDescriptors: [
                {
                    descriptorId: 'cefr-1',
                    level: 'B1',
                    skill: 'listening',
                    descriptionEn: 'Can understand routine info',
                    descriptionNl: 'Kan routine-info begrijpen',
                },
            ],
        };
        const test = makeTest({ questions: [cefrQuestion] });
        const studentTests = [makeStudentTest({ answers: [{ questionId: 'q-cefr', response: 'y' }] })];
        const skills = calcSkillBreakdowns('s1', studentTests, test);
        expect(skills).toHaveLength(1);
        expect(skills[0].groupId).toBe('cefr-1');
        expect(skills[0].label).toBe('Can understand routine info');
    });

    it('rolls up framework descriptors such as grammar items alongside standards', () => {
        const grammar: LinkedFrameworkDescriptor = {
            descriptorId: 'past-simple-irregular',
            framework: 'grammar',
            categoryId: 'verbs',
            categoryLabelEn: 'Verbs',
            categoryLabelNl: 'Werkwoorden',
            categoryColor: '#0ea5e9',
            descriptionEn: 'Past simple — irregular verbs',
            descriptionNl: 'Verleden tijd — onregelmatige werkwoorden',
            level: 'A2',
        };
        const grammarQuestion: TestQuestion = {
            id: 'q-grammar',
            prompt: 'Past tense of "go"?',
            type: 'short-answer',
            points: 2,
            expectedAnswer: 'went',
            linkedStandards: mcQuestion.linkedStandards,
            frameworkDescriptors: [grammar],
        };
        const test = makeTest({ questions: [grammarQuestion] });
        const studentTests = [makeStudentTest({ answers: [{ questionId: 'q-grammar', response: 'went' }] })];

        const skills = calcSkillBreakdowns('s1', studentTests, test);
        expect(skills.map((s) => s.groupId)).toEqual(['std-1', 'framework:grammar:past-simple-irregular']);
        const grammarGroup = skills[1];
        expect(grammarGroup.label).toBe('Past simple — irregular verbs');
        expect(grammarGroup.questionIds).toEqual(['q-grammar']);
        expect(grammarGroup.accuracyPct).toBe(100);
        expect(grammarGroup.bucket).toBe('strong');
    });

    it('keeps the same descriptorId from two frameworks in separate groups', () => {
        const descriptor = (framework: LinkedFrameworkDescriptor['framework']): LinkedFrameworkDescriptor => ({
            descriptorId: 'shared-id',
            framework,
            categoryId: 'cat',
            categoryLabelEn: 'Category',
            categoryLabelNl: 'Categorie',
            categoryColor: '#0ea5e9',
            descriptionEn: `${framework} descriptor`,
            descriptionNl: `${framework} descriptor`,
        });
        const test = makeTest({
            questions: [
                {
                    id: 'q-g',
                    prompt: 'Grammar',
                    type: 'open',
                    points: 1,
                    frameworkDescriptors: [descriptor('grammar')],
                },
                { id: 'q-ib', prompt: 'IB', type: 'open', points: 1, frameworkDescriptors: [descriptor('ib')] },
            ],
        });
        const studentTests = [makeStudentTest({ answers: [{ questionId: 'q-g', response: 'x', pointsEarned: 1 }] })];

        const skills = calcSkillBreakdowns('s1', studentTests, test);
        expect(skills.map((s) => s.groupId)).toEqual(['framework:grammar:shared-id', 'framework:ib:shared-id']);
        expect(skills.map((s) => s.accuracyPct)).toEqual([100, 0]);
    });

    it('falls back to the standard description without statementNotation, and handles zero-point questions', () => {
        const zeroPoint: TestQuestion = {
            id: 'q-zero',
            prompt: 'Bonus',
            type: 'open',
            points: 0,
            linkedStandards: [
                { guid: 'std-nn', description: 'No notation', standardSetTitle: 'CCSS', jurisdictionTitle: 'US' },
            ],
        };
        const test = makeTest({ questions: [zeroPoint] });
        const studentTests = [makeStudentTest({ answers: [{ questionId: 'q-zero', response: 'x' }] })];
        const skills = calcSkillBreakdowns('s1', studentTests, test);
        expect(skills).toHaveLength(1);
        expect(skills[0].label).toBe('No notation');
        expect(skills[0].sampleSize).toBe(1);
        expect(skills[0].accuracyPct).toBe(0);
    });
});

describe('calcTestStrongWeakSummary', () => {
    it('combines question and skill breakdowns under the requested studentId', () => {
        const test = makeTest();
        const studentTests = [makeStudentTest({ answers: [{ questionId: 'q-mc', response: 'b' }] })];
        const summary = calcTestStrongWeakSummary('s1', studentTests, test);
        expect(summary.studentId).toBe('s1');
        expect(summary.questions).toHaveLength(3);
        expect(summary.skills.length).toBeGreaterThan(0);
    });

    it('uses studentId null for cohort-wide summaries', () => {
        const test = makeTest();
        const studentTests = [
            makeStudentTest({ id: 'st1', studentId: 's1', answers: [{ questionId: 'q-mc', response: 'b' }] }),
            makeStudentTest({ id: 'st2', studentId: 's2', answers: [{ questionId: 'q-mc', response: 'a' }] }),
        ];
        const summary = calcTestStrongWeakSummary(null, studentTests, test);
        expect(summary.studentId).toBeNull();
        const mc = summary.questions.find((q) => q.questionId === 'q-mc');
        expect(mc?.sampleSize).toBe(2);
    });
});

describe('mergeTestStrongWeakSummaries', () => {
    it('returns an empty summary for no inputs', () => {
        expect(mergeTestStrongWeakSummaries([])).toEqual({ studentId: null, questions: [], skills: [] });
    });

    it('concatenates questions and weight-averages skill accuracy across tests', () => {
        const a = {
            studentId: 's1',
            questions: [{ questionId: 'q1', accuracyPct: 100, bucket: 'strong' as const, sampleSize: 1 }],
            skills: [
                {
                    groupId: 'std-1',
                    label: 'Standard A1',
                    questionIds: ['q1'],
                    accuracyPct: 100,
                    bucket: 'strong' as const,
                    sampleSize: 1,
                },
            ],
        };
        const b = {
            studentId: 's1',
            questions: [{ questionId: 'q2', accuracyPct: 0, bucket: 'weak' as const, sampleSize: 1 }],
            skills: [
                {
                    groupId: 'std-1',
                    label: 'Standard A1',
                    questionIds: ['q2'],
                    accuracyPct: 0,
                    bucket: 'weak' as const,
                    sampleSize: 1,
                },
            ],
        };

        const merged = mergeTestStrongWeakSummaries([a, b]);
        expect(merged.studentId).toBe('s1');
        expect(merged.questions).toHaveLength(2);
        expect(merged.skills).toHaveLength(1);
        expect(merged.skills[0].accuracyPct).toBe(50);
        expect(merged.skills[0].bucket).toBe('weak');
        expect(merged.skills[0].sampleSize).toBe(2);
        expect(merged.skills[0].questionIds).toEqual(['q1', 'q2']);
    });

    it('keeps a zero accuracy for a skill group with no samples', () => {
        const summary = {
            studentId: 's1',
            questions: [],
            skills: [
                {
                    groupId: 'std-empty',
                    label: 'Empty',
                    questionIds: ['q1'],
                    accuracyPct: 0,
                    bucket: 'weak' as const,
                    sampleSize: 0,
                },
            ],
        };
        const merged = mergeTestStrongWeakSummaries([summary]);
        expect(merged.skills[0].accuracyPct).toBe(0);
        expect(merged.skills[0].sampleSize).toBe(0);
    });
});

describe('calcTestItemAnalysis', () => {
    const q: TestQuestion = {
        id: 'q1',
        prompt: 'Pick one',
        type: 'multiple-choice',
        points: 4,
        options: [
            { id: 'a', text: 'Distractor A', isCorrect: false },
            { id: 'b', text: 'Right', isCorrect: true },
            { id: 'c', text: 'Distractor C', isCorrect: false },
        ],
    };
    const test: Test = {
        id: 't1',
        name: 'Item analysis test',
        questions: [q],
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: '2026-01-01T00:00:00.000Z',
    };

    function submission(id: string, response: string, rawTotalPoints: number): StudentTest {
        return {
            id: `st-${id}`,
            testId: 't1',
            studentId: id,
            answers: [{ questionId: 'q1', response }],
            status: 'submitted',
            startedAt: '2026-01-01T09:00:00.000Z',
            rawTotalPoints,
        };
    }

    it('returns sampleSize 0, null discrimination, and no distractor for a question nobody answered', () => {
        const [row] = calcTestItemAnalysis([], test);
        expect(row).toEqual({
            questionId: 'q1',
            sampleSize: 0,
            pValue: null,
            discrimination: null,
            topDistractor: null,
            partAccuracy: null,
        });
    });

    it('returns null discrimination when the class is too small to split reliably', () => {
        const studentTests = [submission('s1', 'b', 4), submission('s2', 'a', 0)];
        const [row] = calcTestItemAnalysis(studentTests, test);
        expect(row.discrimination).toBeNull();
        expect(row.sampleSize).toBe(2);
        // one of two students correct on q1 (4/4 vs 0/4) → p-value 0.5
        expect(row.pValue).toBeCloseTo(0.5);
    });

    it('computes a positive discrimination index when high scorers get the item right more often', () => {
        // 8 students: top 2 (by total score) answer correctly, bottom 2 answer wrong (option a).
        const studentTests = [
            submission('top1', 'b', 20),
            submission('top2', 'b', 19),
            submission('mid1', 'b', 15),
            submission('mid2', 'a', 14),
            submission('mid3', 'b', 12),
            submission('mid4', 'a', 11),
            submission('bot1', 'a', 3),
            submission('bot2', 'a', 2),
        ];
        const [row] = calcTestItemAnalysis(studentTests, test);
        expect(row.sampleSize).toBe(8);
        expect(row.discrimination).not.toBeNull();
        expect(row.discrimination!).toBeGreaterThan(0);
    });

    it('identifies the most commonly chosen wrong option as the top distractor', () => {
        const studentTests = [
            submission('s1', 'a', 4),
            submission('s2', 'a', 4),
            submission('s3', 'a', 4),
            submission('s4', 'c', 4),
            submission('s5', 'b', 4),
        ];
        const [row] = calcTestItemAnalysis(studentTests, test);
        expect(row.topDistractor).toEqual({ optionId: 'a', text: 'Distractor A', count: 3, isCorrect: false });
    });

    it('ignores submissions with no answers and submissions for other tests', () => {
        const studentTests: StudentTest[] = [
            {
                id: 'empty',
                testId: 't1',
                studentId: 's1',
                answers: [],
                status: 'in_progress',
                startedAt: '2026-01-01T00:00:00.000Z',
            },
            submission('s2', 'a', 4),
            { ...submission('s3', 'b', 4), testId: 'other' },
        ];
        const [row] = calcTestItemAnalysis(studentTests, test);
        expect(row.sampleSize).toBe(1);
    });

    it('handles multiple-response, open, and zero-point questions, skipping unanswered ones', () => {
        const mrQ: TestQuestion = {
            id: 'q-mr',
            prompt: 'Pick all',
            type: 'multiple-response',
            points: 4,
            options: [
                { id: 'x', text: 'X', isCorrect: true },
                { id: 'y', text: 'Y', isCorrect: false },
            ],
        };
        const openQ: TestQuestion = { id: 'q-open2', prompt: 'Explain', type: 'open', points: 6 };
        const zeroQ: TestQuestion = {
            id: 'q-zero',
            prompt: 'Bonus',
            type: 'multiple-choice',
            points: 0,
            options: [
                { id: 'a', text: 'A', isCorrect: false },
                { id: 'b', text: 'B', isCorrect: true },
            ],
        };
        const itemTest: Test = {
            id: 't2',
            name: 'Mixed item test',
            questions: [mrQ, openQ, zeroQ],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2026-01-01T00:00:00.000Z',
        };
        const studentTests: StudentTest[] = [
            {
                id: 'st1',
                testId: 't2',
                studentId: 's1',
                answers: [
                    { questionId: 'q-mr', response: '["x","y"]' },
                    { questionId: 'q-open2', response: 'text' },
                    { questionId: 'q-zero', response: 'b' },
                ],
                status: 'submitted',
                startedAt: '2026-01-01T09:00:00.000Z',
                rawTotalPoints: 10,
            },
            {
                id: 'st2',
                testId: 't2',
                studentId: 's2',
                answers: [{ questionId: 'q-mr', response: 'not json' }],
                status: 'submitted',
                startedAt: '2026-01-01T09:00:00.000Z',
                rawTotalPoints: 0,
            },
            {
                id: 'st3',
                testId: 't2',
                studentId: 's3',
                answers: [{ questionId: 'q-mr', response: '["y"]' }],
                status: 'submitted',
                startedAt: '2026-01-01T09:00:00.000Z',
                rawTotalPoints: 0,
            },
        ];
        const rows = calcTestItemAnalysis(studentTests, itemTest);

        const mr = rows.find((r) => r.questionId === 'q-mr')!;
        expect(mr.sampleSize).toBe(3);
        expect(mr.topDistractor).toEqual({ optionId: 'y', text: 'Y', count: 2, isCorrect: false });

        const open = rows.find((r) => r.questionId === 'q-open2')!;
        expect(open.sampleSize).toBe(1);
        expect(open.topDistractor).toBeNull();

        const zero = rows.find((r) => r.questionId === 'q-zero')!;
        expect(zero.sampleSize).toBe(1);
        expect(zero.discrimination).toBeNull();
        expect(zero.topDistractor).toBeNull();
    });
});

describe('generator-placement fallback (empty test.questions)', () => {
    // A generator-engine placement run stores its live-pulled questions only on the
    // submission's askedQuestionSnapshots — test.questions is empty. The aggregators must
    // fall back to those snapshots so the summary export isn't blank.
    const genQ = (id: string, correct: string): TestQuestion => ({
        id,
        prompt: `Generated ${id}`,
        type: 'multiple-choice',
        points: 1,
        options: [
            { id: 'right', text: 'Right', isCorrect: true },
            { id: 'wrong', text: 'Wrong', isCorrect: false },
        ],
        linkedCefrDescriptors: [
            {
                descriptorId: `d-${id}`,
                descriptionEn: `Descriptor ${id}`,
                descriptionNl: `Descriptor ${id}`,
                skill: 'reading',
                level: 'B1',
            },
        ],
        expectedAnswer: correct,
    });

    const placementTest = makeTest({ mode: 'placement', placementEngine: 'generator', questions: [] });

    it('builds per-question breakdowns from askedQuestionSnapshots', () => {
        const studentTests = [
            makeStudentTest({
                studentId: 's1',
                answers: [
                    { questionId: 'g1', response: 'right' },
                    { questionId: 'g2', response: 'wrong' },
                ],
                askedQuestionSnapshots: [genQ('g1', 'right'), genQ('g2', 'right')],
            }),
        ];
        const breakdowns = calcQuestionBreakdowns('s1', studentTests, placementTest);
        expect(breakdowns.map((b) => b.questionId).sort()).toEqual(['g1', 'g2']);
        expect(breakdowns.find((b) => b.questionId === 'g1')?.accuracyPct).toBe(100);
        expect(breakdowns.find((b) => b.questionId === 'g2')?.accuracyPct).toBe(0);
    });

    it('rolls skills up by linked descriptor from the snapshots', () => {
        const studentTests = [
            makeStudentTest({
                studentId: 's1',
                answers: [{ questionId: 'g1', response: 'right' }],
                askedQuestionSnapshots: [genQ('g1', 'right')],
            }),
        ];
        const skills = calcSkillBreakdowns('s1', studentTests, placementTest);
        expect(skills.find((s) => s.groupId === 'd-g1')?.accuracyPct).toBe(100);
    });

    it('leaves an authored test untouched (no snapshot fallback)', () => {
        const test = makeTest();
        const studentTests = [makeStudentTest({ answers: [{ questionId: 'q-mc', response: 'b' }] })];
        const breakdowns = calcQuestionBreakdowns('s1', studentTests, test);
        expect(breakdowns.map((b) => b.questionId)).toEqual(['q-mc', 'q-sa', 'q-open']);
    });
});

describe('calcTestItemAnalysis per-part accuracy', () => {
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
    const bank: TestQuestion = { id: 'qb', prompt: 'A {{cat}} and a {{dog}}', type: 'cloze-bank', points: 2 };
    const test = makeTest({ id: 't1', questions: [matrix, bank, mcQuestion] });
    const sub = (studentId: string, m: Record<string, string>, b: Record<string, string>) =>
        makeStudentTest({
            testId: 't1',
            studentId,
            answers: [
                { questionId: 'qm', response: JSON.stringify(m) },
                { questionId: 'qb', response: JSON.stringify(b) },
            ],
        });

    it('reports the share of students getting each matrix row and cloze gap right', () => {
        const rows = calcTestItemAnalysis(
            [
                sub('s1', { r1: 'c1', r2: 'c2' }, { 0: 'cat', 1: 'dog' }),
                sub('s2', { r1: 'c1', r2: 'c1' }, { 0: 'cat' }),
            ],
            test
        );
        expect(rows[0].partAccuracy).toEqual([
            { label: 'Sky is blue', accuracy: 1 },
            { label: 'Fire is cold', accuracy: 0.5 },
        ]);
        expect(rows[1].partAccuracy).toEqual([
            { label: '#1 cat', accuracy: 1 },
            { label: '#2 dog', accuracy: 0.5 },
        ]);
        expect(rows[2].partAccuracy).toBeNull();
    });
});

describe('calcTestItemAnalysis marking points', () => {
    it('reports how often each marking point was made', () => {
        const reasons: TestQuestion = {
            id: 'qr',
            prompt: 'Why?',
            type: 'marking-points',
            points: 2,
            markingPoints: [
                { id: 'a', accept: ['soldiers'], label: 'Army' },
                { id: 'b', accept: ['trade', 'goods'] },
            ],
        };
        const test = makeTest({ id: 't3', questions: [reasons] });
        const sub = (studentId: string, response: string) =>
            makeStudentTest({ testId: 't3', studentId, answers: [{ questionId: 'qr', response }] });
        const rows = calcTestItemAnalysis(
            [sub('s1', 'Soldiers marched. Goods moved.'), sub('s2', 'Soldiers marched.')],
            test
        );
        expect(rows[0].partAccuracy).toEqual([
            { label: '#1 Army', accuracy: 1 },
            { label: '#2 trade / goods', accuracy: 0.5 },
        ]);
    });
});

describe('calcTestItemAnalysis certainty ratings', () => {
    const tf: TestQuestion = { id: 'qt', prompt: 'True?', type: 'true-false', points: 1, correctBoolean: true };
    const sub = (studentId: string, response: string, confidence?: 1 | 2 | 3) =>
        makeStudentTest({
            testId: 't4',
            studentId,
            answers: [{ questionId: 'qt', response, ...(confidence ? { confidence } : {}) }],
        });
    const subs = [sub('s1', 'false', 3), sub('s2', 'false', 1), sub('s3', 'true', 3)];

    it('reports the sure-but-wrong share on a test that asks how sure', () => {
        const test = makeTest({ id: 't4', questions: [tf], confidenceMode: 'report' });
        expect(calcTestItemAnalysis(subs, test)[0].sureWrong).toEqual({ sureWrong: 1, rated: 3 });
    });

    it('leaves it out when the test asks no certainty', () => {
        const test = makeTest({ id: 't4', questions: [tf] });
        expect(calcTestItemAnalysis(subs, test)[0].sureWrong).toBeUndefined();
    });
});

describe('calcTestItemAnalysis two-part questions', () => {
    it('counts each combination of right and wrong parts, guesses apart', () => {
        const q: TestQuestion = {
            id: 'q2p',
            prompt: 'Claim',
            type: 'two-part',
            points: 2,
            twoPart: {
                a: {
                    prompt: 'True?',
                    options: [
                        { id: 'y', text: 'Yes', isCorrect: true },
                        { id: 'n', text: 'No', isCorrect: false },
                    ],
                },
                b: {
                    prompt: 'Why?',
                    mode: 'reason',
                    options: [
                        { id: 'r', text: 'Reason', isCorrect: true },
                        { id: 'x', text: 'Other', isCorrect: false },
                    ],
                },
            },
        };
        const test = makeTest({ id: 't5', questions: [q] });
        const sub = (studentId: string, response: string) =>
            makeStudentTest({ testId: 't5', studentId, answers: [{ questionId: 'q2p', response }] });
        const rows = calcTestItemAnalysis(
            [
                sub('s1', '{"a":"y","b":"r"}'),
                sub('s2', '{"a":"y","b":"x"}'),
                sub('s3', '{"a":"y","b":"x"}'),
                sub('s4', '{"a":"n","b":"r"}'),
                sub('s5', '{"a":"n"}'),
            ],
            test
        );
        expect(rows[0].twoPartTable).toEqual({ both: 1, aOnly: 2, bOnly: 1, neither: 1 });
    });
});

describe('calcTestItemAnalysis paradigm tables', () => {
    const table: TestQuestion = {
        id: 'qp',
        prompt: 'Verbs',
        type: 'paradigm-table',
        points: 2,
        paradigmColumns: [
            { id: 'inf', label: 'Infinitive' },
            { id: 'past', label: 'Past' },
            { id: 'pp', label: 'Participle' },
        ],
        paradigmRows: [
            { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] }, pp: { accept: ['gone'] } } },
            { id: 'lie', cells: { inf: { given: 'lie' }, past: { accept: ['lay'] }, pp: { accept: ['lain'] } } },
        ],
    };
    const test = makeTest({ id: 't2', questions: [table] });
    const sub = (studentId: string, response: Record<string, string>) =>
        makeStudentTest({
            testId: 't2',
            studentId,
            answers: [{ questionId: 'qp', response: JSON.stringify(response) }],
        });

    it('shows how often each form and each word was right', () => {
        const [row] = calcTestItemAnalysis(
            [
                sub('s1', { 'go:past': 'went', 'go:pp': 'gone', 'lie:past': 'lay', 'lie:pp': 'laid' }),
                sub('s2', { 'go:past': 'went', 'go:pp': 'went', 'lie:past': 'lied' }),
            ],
            test
        );
        expect(row.partAccuracy).toBeNull();
        expect(row.paradigmAccuracy).toEqual({
            columns: [
                { label: 'Past', accuracy: 0.75 },
                { label: 'Participle', accuracy: 0.25 },
            ],
            rows: [
                { label: 'go', accuracy: 0.75 },
                { label: 'lie', accuracy: 0.25 },
            ],
        });
    });
});
