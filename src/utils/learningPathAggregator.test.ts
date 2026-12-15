import { describe, it, expect } from 'vitest';
import {
    getLearningPathRecommendations,
    buildCohortAverages,
    getCriterionInterventionFlags,
    getCefrSkillInterventionFlags,
    getGrammarRecommendations,
    DEFAULT_LEARNING_PATH_CONFIG,
} from './learningPathAggregator';
import type { CefrCellData } from './cefrStudentAggregator';
import type {
    Rubric,
    RubricCriterion,
    StudentRubric,
    LearningPathConfig,
    Test,
    StudentTest,
    FlashcardDeck,
} from '../types';

// ─── Builders ─────────────────────────────────────────────────────────────────

function mkCell(skill: CefrCellData['skill'], level: CefrCellData['level'], avgScore: number): CefrCellData {
    return {
        skill,
        level,
        rubricCount: 1,
        avgScore,
        threshold: 70,
        rubricAchieved: avgScore >= 70,
        evidence: [],
        totalDescriptors: 0,
        confidentCount: 0,
        confidenceRate: 0,
        state: avgScore >= 70 ? 'achieved' : 'developing',
        descriptors: [],
    };
}

function mkCriterion(id: string, maxPts = 10): RubricCriterion {
    return {
        id,
        title: `Criterion ${id}`,
        description: '',
        weight: 100,
        levels: [{ id: `${id}_lvl`, label: 'Level', minPoints: 0, maxPoints: maxPts, description: '', subItems: [] }],
    };
}

function mkRubric(id: string, criteria: RubricCriterion[], extra?: Partial<Rubric>): Rubric {
    return {
        id,
        name: `Rubric ${id}`,
        subject: 'Test',
        description: '',
        gradeScaleId: 'none',
        format: {} as never,
        attachmentIds: [],
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        totalMaxPoints: 0,
        scoringMode: 'weighted-percentage',
        criteria,
        ...extra,
    };
}

function mkSR(
    id: string,
    rubricId: string,
    studentId: string,
    scores: Record<string, number>,
    gradedAt: string
): StudentRubric {
    return {
        id,
        rubricId,
        studentId,
        overallComment: '',
        isPeerReview: false,
        gradedAt,
        entries: Object.entries(scores).map(([criterionId, selectedPoints]) => ({
            criterionId,
            levelId: `${criterionId}_lvl`,
            selectedPoints,
            checkedSubItems: [],
            comment: '',
        })),
    };
}

// ─── getLearningPathRecommendations ───────────────────────────────────────────

describe('getLearningPathRecommendations', () => {
    it('returns no recommendations with no data', () => {
        expect(() => getLearningPathRecommendations('s1', [], new Map(), [], new Set())).not.toThrow();
        expect(getLearningPathRecommendations('s1', [], new Map(), [], new Set())).toHaveLength(0);
    });

    it('recommends nothing when student is at or above cohort average', () => {
        const cells = [mkCell('writing', 'B1', 80)];
        const cohort = new Map([['writing__B1', 75]]);
        expect(getLearningPathRecommendations('s1', cells, cohort, [], new Set())).toHaveLength(0);
    });

    it('recommends nothing when gap is below threshold (e.g. 10pp < 15pp default)', () => {
        const cells = [mkCell('writing', 'B1', 65)];
        const cohort = new Map([['writing__B1', 75]]);
        expect(getLearningPathRecommendations('s1', cells, cohort, [], new Set())).toHaveLength(0);
    });

    it('recommends when gap exceeds threshold (15pp default)', () => {
        const cells = [mkCell('writing', 'B1', 50)];
        const cohort = new Map([['writing__B1', 75]]); // gap = -25
        const recs = getLearningPathRecommendations('s1', cells, cohort, [], new Set());
        expect(recs).toHaveLength(1);
        expect(recs[0].gap).toBeCloseTo(-25, 0);
    });

    it('handles tied cohort averages (gap = 0, no recommendation)', () => {
        const cells = [mkCell('writing', 'B1', 75)];
        const cohort = new Map([['writing__B1', 75]]);
        expect(getLearningPathRecommendations('s1', cells, cohort, [], new Set())).toHaveLength(0);
    });

    it('skips cells with no cohort average available', () => {
        const cells = [mkCell('writing', 'B1', 30)];
        const cohort = new Map<string, number>(); // no data for writing__B1
        expect(getLearningPathRecommendations('s1', cells, cohort, [], new Set())).toHaveLength(0);
    });

    it('skips cells with zero rubricCount (no data yet for that cell)', () => {
        const cell = { ...mkCell('writing', 'B1', 0), rubricCount: 0 };
        const cohort = new Map([['writing__B1', 75]]);
        expect(getLearningPathRecommendations('s1', [cell], cohort, [], new Set())).toHaveLength(0);
    });

    it('suggests rubrics matching the skill/level, excluding already-achieved ones', () => {
        const cells = [mkCell('writing', 'B1', 40)];
        const cohort = new Map([['writing__B1', 80]]);
        const rubrics = [
            mkRubric('r1', [mkCriterion('c1')], { cefrSkill: 'writing', cefrTargetLevel: 'B1' }),
            mkRubric('r2', [mkCriterion('c1')], { cefrSkill: 'writing', cefrTargetLevel: 'B1' }),
            mkRubric('r3', [mkCriterion('c1')], { cefrSkill: 'reading', cefrTargetLevel: 'B1' }), // wrong skill
            mkRubric('r4', [mkCriterion('c1')], { cefrSkill: 'writing', cefrTargetLevel: 'B2' }), // wrong level
        ];
        const recs = getLearningPathRecommendations('s1', cells, cohort, rubrics, new Set(['r2']));
        expect(recs).toHaveLength(1);
        expect(recs[0].suggestedRubricIds).toEqual(['r1']);
    });

    it('sorts recommendations by largest gap first', () => {
        const cells = [mkCell('writing', 'B1', 50), mkCell('reading', 'B1', 30)];
        const cohort = new Map([
            ['writing__B1', 80], // gap -30
            ['reading__B1', 90], // gap -60
        ]);
        const recs = getLearningPathRecommendations('s1', cells, cohort, [], new Set());
        expect(recs).toHaveLength(2);
        expect(recs[0].skill).toBe('reading');
        expect(recs[1].skill).toBe('writing');
    });
});

// ─── buildCohortAverages ──────────────────────────────────────────────────────

describe('buildCohortAverages', () => {
    it('returns empty map with no data', () => {
        expect(buildCohortAverages([]).size).toBe(0);
    });

    it('averages a single skill/level across multiple students', () => {
        const allCells = [[mkCell('writing', 'B1', 60)], [mkCell('writing', 'B1', 80)]];
        const averages = buildCohortAverages(allCells);
        expect(averages.get('writing__B1')).toBeCloseTo(70, 0);
    });

    it('ignores cells with zero rubricCount', () => {
        const allCells = [[{ ...mkCell('writing', 'B1', 60), rubricCount: 0 }], [mkCell('writing', 'B1', 80)]];
        const averages = buildCohortAverages(allCells);
        expect(averages.get('writing__B1')).toBeCloseTo(80, 0);
    });

    it('produces tied averages when all students score identically', () => {
        const allCells = [[mkCell('writing', 'B1', 70)], [mkCell('writing', 'B1', 70)], [mkCell('writing', 'B1', 70)]];
        const averages = buildCohortAverages(allCells);
        expect(averages.get('writing__B1')).toBe(70);
    });
});

// ─── getCriterionInterventionFlags ────────────────────────────────────────────

describe('getCriterionInterventionFlags', () => {
    const c1 = mkCriterion('c1', 10);
    const rubric = mkRubric('r1', [c1]);

    it('returns no flags with no data', () => {
        expect(() => getCriterionInterventionFlags('s1', [], [])).not.toThrow();
        expect(getCriterionInterventionFlags('s1', [], [])).toHaveLength(0);
    });

    it('does not flag exactly N-1 (2) consecutive low scores', () => {
        // low = score <= 60%; using 2/10 = 20% (low) twice
        const srs = [mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'), mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02')];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(0);
    });

    it('flags exactly N (3) consecutive low scores', () => {
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 2 }, '2024-01-03'),
        ];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(1);
        expect(flags[0].streakLength).toBe(3);
        expect(flags[0].targetId).toBe('c1');
        expect(flags[0].kind).toBe('criterion');
    });

    it('a streak of N-1 lows broken by one good score then more lows does not produce a false flag', () => {
        // 2 lows, then a good score (9/10=90%), then 2 more lows → no single streak reaches 3
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 9 }, '2024-01-03'),
            mkSR('d', 'r1', 's1', { c1: 2 }, '2024-01-04'),
            mkSR('e', 'r1', 's1', { c1: 2 }, '2024-01-05'),
        ];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(0);
    });

    it('flags a streak longer than the threshold with the correct length', () => {
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 1 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 1 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 1 }, '2024-01-03'),
            mkSR('d', 'r1', 's1', { c1: 1 }, '2024-01-04'),
        ];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(1);
        expect(flags[0].streakLength).toBe(4);
    });

    it('respects a custom consecutiveLowThreshold config', () => {
        const config: LearningPathConfig = { ...DEFAULT_LEARNING_PATH_CONFIG, consecutiveLowThreshold: 2 };
        const srs = [mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'), mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02')];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric], config);
        expect(flags).toHaveLength(1);
    });

    it('ignores other students entries', () => {
        const srs = [
            mkSR('a', 'r1', 's2', { c1: 1 }, '2024-01-01'),
            mkSR('b', 'r1', 's2', { c1: 1 }, '2024-01-02'),
            mkSR('c', 'r1', 's2', { c1: 1 }, '2024-01-03'),
        ];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(0);
    });

    it('ignores ungraded submissions (no gradedAt)', () => {
        const srs = [
            { ...mkSR('a', 'r1', 's1', { c1: 1 }, '2024-01-01'), gradedAt: undefined },
            { ...mkSR('b', 'r1', 's1', { c1: 1 }, '2024-01-02'), gradedAt: undefined },
            { ...mkSR('c', 'r1', 's1', { c1: 1 }, '2024-01-03'), gradedAt: undefined },
        ];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(0);
    });

    it('sorts by gradedAt rather than array order', () => {
        const srs = [
            mkSR('c', 'r1', 's1', { c1: 1 }, '2024-01-03'),
            mkSR('a', 'r1', 's1', { c1: 1 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 1 }, '2024-01-02'),
        ];
        const flags = getCriterionInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(1);
        expect(flags[0].triggeredAt).toBe('2024-01-03');
    });
});

// ─── getCefrSkillInterventionFlags ────────────────────────────────────────────

describe('getCefrSkillInterventionFlags', () => {
    const c1 = mkCriterion('c1', 10);
    const rubric = mkRubric('r1', [c1], { cefrSkill: 'speaking_production', cefrTargetLevel: 'B1' });

    it('returns no flags with no data', () => {
        expect(getCefrSkillInterventionFlags('s1', [], [])).toHaveLength(0);
    });

    it('ignores rubrics without a cefrTargetLevel', () => {
        const plainRubric = mkRubric('r2', [c1]);
        const srs = [
            mkSR('a', 'r2', 's1', { c1: 1 }, '2024-01-01'),
            mkSR('b', 'r2', 's1', { c1: 1 }, '2024-01-02'),
            mkSR('c', 'r2', 's1', { c1: 1 }, '2024-01-03'),
        ];
        expect(getCefrSkillInterventionFlags('s1', srs, [plainRubric])).toHaveLength(0);
    });

    it('does not flag N-1 consecutive lows', () => {
        const srs = [mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'), mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02')];
        expect(getCefrSkillInterventionFlags('s1', srs, [rubric])).toHaveLength(0);
    });

    it('flags exactly N consecutive lows on the same CEFR skill', () => {
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 2 }, '2024-01-03'),
        ];
        const flags = getCefrSkillInterventionFlags('s1', srs, [rubric]);
        expect(flags).toHaveLength(1);
        expect(flags[0].kind).toBe('cefrSkill');
        expect(flags[0].targetId).toBe('speaking_production');
    });

    it('a broken streak (low, low, good, low, low) produces no flag', () => {
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 9 }, '2024-01-03'),
            mkSR('d', 'r1', 's1', { c1: 2 }, '2024-01-04'),
            mkSR('e', 'r1', 's1', { c1: 2 }, '2024-01-05'),
        ];
        expect(getCefrSkillInterventionFlags('s1', srs, [rubric])).toHaveLength(0);
    });

    it('flags 3 consecutive lows on a multi-criterion rubric (#696)', () => {
        // 3 criteria at 40/100 each = 40% overall. Dividing by one criterion's max reported 120%.
        const multi = mkRubric('rm', [mkCriterion('m1', 100), mkCriterion('m2', 100), mkCriterion('m3', 100)], {
            cefrSkill: 'writing',
            cefrTargetLevel: 'B1',
        });
        const low = { m1: 40, m2: 40, m3: 40 };
        const srs = [
            mkSR('a', 'rm', 's1', low, '2024-01-01'),
            mkSR('b', 'rm', 's1', low, '2024-01-02'),
            mkSR('c', 'rm', 's1', low, '2024-01-03'),
        ];
        const flags = getCefrSkillInterventionFlags('s1', srs, [multi]);
        expect(flags).toHaveLength(1);
        expect(flags[0].scores.map((p) => Math.round(p))).toEqual([40, 40, 40]);
        // Matches the per-criterion flags for the same data.
        expect(getCriterionInterventionFlags('s1', srs, [multi])).toHaveLength(3);
    });

    it('never reports a score above 100% (#696)', () => {
        const multi = mkRubric('rm', [mkCriterion('m1', 100), mkCriterion('m2', 100)], {
            cefrTargetLevel: 'B1',
        });
        const srs = ['a', 'b', 'c'].map((id, i) => mkSR(id, 'rm', 's1', { m1: 20, m2: 20 }, `2024-01-0${i + 1}`));
        const flags = getCefrSkillInterventionFlags('s1', srs, [multi]);
        expect(flags[0].scores.every((p) => p <= 100)).toBe(true);
        expect(Math.round(flags[0].scores[0])).toBe(20);
    });

    it('skips rubrics whose criteria have no points', () => {
        const zero = mkRubric('rz', [mkCriterion('z1', 0)], { cefrTargetLevel: 'B1' });
        const srs = ['a', 'b', 'c'].map((id, i) => mkSR(id, 'rz', 's1', { z1: 0 }, `2024-01-0${i + 1}`));
        expect(getCefrSkillInterventionFlags('s1', srs, [zero])).toHaveLength(0);
    });

    it('scores a total-points rubric against its configured maximum even when criteria have no points', () => {
        const total = mkRubric('rt', [mkCriterion('t1', 0)], {
            cefrTargetLevel: 'B1',
            scoringMode: 'total-points',
            totalMaxPoints: 100,
        });
        const srs = ['a', 'b', 'c'].map((id, i) => ({
            ...mkSR(id, 'rt', 's1', {}, `2024-01-0${i + 1}`),
            entries: [{ criterionId: 't1', levelId: null, overridePoints: 20, checkedSubItems: [], comment: '' }],
        }));
        const flags = getCefrSkillInterventionFlags('s1', srs, [total]);
        expect(flags).toHaveLength(1);
        expect(flags[0].scores.map((p) => Math.round(p))).toEqual([20, 20, 20]);
    });

    it('defaults skill to writing when rubric.cefrSkill is unset', () => {
        const noSkillRubric = mkRubric('r3', [c1], { cefrTargetLevel: 'B1' });
        const srs = [
            mkSR('a', 'r3', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r3', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r3', 's1', { c1: 2 }, '2024-01-03'),
        ];
        const flags = getCefrSkillInterventionFlags('s1', srs, [noSkillRubric]);
        expect(flags[0].targetId).toBe('writing');
    });
});

// ─── Stress test ──────────────────────────────────────────────────────────────

describe('stress test — large dataset', () => {
    it('handles many students and submissions without throwing', () => {
        const c1 = mkCriterion('c1', 10);
        const rubric = mkRubric('r1', [c1], { cefrSkill: 'writing', cefrTargetLevel: 'B1' });
        const srs: StudentRubric[] = [];
        for (let s = 0; s < 50; s++) {
            for (let g = 0; g < 10; g++) {
                srs.push(
                    mkSR(
                        `sr_${s}_${g}`,
                        'r1',
                        `s${s}`,
                        { c1: (g % 10) + 1 },
                        `2024-01-${String(g + 1).padStart(2, '0')}`
                    )
                );
            }
        }
        expect(() => getCriterionInterventionFlags('s0', srs, [rubric])).not.toThrow();
        expect(() => getCefrSkillInterventionFlags('s0', srs, [rubric])).not.toThrow();
    });
});

// ─── getGrammarRecommendations ─────────────────────────────────────────────────

function mkGrammarCriterion(id: string, grammarItemId: string, maxPts = 10): RubricCriterion {
    return {
        ...mkCriterion(id, maxPts),
        frameworkDescriptors: [
            {
                descriptorId: grammarItemId,
                framework: 'grammar',
                categoryId: 'cat',
                categoryLabelEn: 'Category',
                categoryLabelNl: 'Categorie',
                categoryColor: '#000',
                descriptionEn: '',
                descriptionNl: '',
            },
        ],
    };
}

function mkQuestion(id: string, points: number, linkedGrammarItemId?: string): Test['questions'][number] {
    return { id, prompt: `Question ${id}`, type: 'short-answer', points, expectedAnswer: 'x', linkedGrammarItemId };
}

function mkTest(id: string, questions: Test['questions'], extra?: Partial<Test>): Test {
    return {
        id,
        name: `Test ${id}`,
        questions,
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: '2024-01-01',
        ...extra,
    };
}

function mkStudentTest(
    id: string,
    testId: string,
    studentId: string,
    answers: { questionId: string; response: string; pointsEarned?: number }[],
    submittedAt: string
): StudentTest {
    return { id, testId, studentId, answers, status: 'submitted', startedAt: submittedAt, submittedAt };
}

function mkDeck(id: string, deckKind: 'vocabulary' | 'grammar', linkedGrammarItemIds: string[] = []): FlashcardDeck {
    return {
        id,
        name: `Deck ${id}`,
        cards: linkedGrammarItemIds.map((gid, i) => ({
            id: `${id}_c${i}`,
            front: 'f',
            back: 'b',
            linkedGrammarItemId: gid,
        })),
        createdAt: '2024-01-01',
        deckKind,
    };
}

describe('getGrammarRecommendations', () => {
    it('returns no recommendations with no data', () => {
        expect(() => getGrammarRecommendations('s1', [], [], [], [], [])).not.toThrow();
        expect(getGrammarRecommendations('s1', [], [], [], [], [])).toHaveLength(0);
    });

    it('flags 3 consecutive low scores on a grammar-linked rubric criterion', () => {
        const c1 = mkGrammarCriterion('c1', 'gr-past-simple-irregular', 10);
        const rubric = mkRubric('r1', [c1]);
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 2 }, '2024-01-03'),
        ];
        const recs = getGrammarRecommendations('s1', srs, [rubric], [], [], []);
        expect(recs).toHaveLength(1);
        expect(recs[0].grammarItemId).toBe('gr-past-simple-irregular');
        expect(recs[0].streakLength).toBe(3);
    });

    it('does not flag a rubric criterion with no grammar framework descriptor', () => {
        const c1 = mkCriterion('c1', 10);
        const rubric = mkRubric('r1', [c1]);
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 2 }, '2024-01-03'),
        ];
        expect(getGrammarRecommendations('s1', srs, [rubric], [], [], [])).toHaveLength(0);
    });

    it('flags 3 consecutive low scores on a grammar-linked test question', () => {
        const q1 = mkQuestion('q1', 10, 'gr-past-simple-irregular');
        const test = mkTest('t1', [q1]);
        const sts = [
            mkStudentTest('st1', 't1', 's1', [{ questionId: 'q1', response: 'wrong', pointsEarned: 0 }], '2024-01-01'),
            mkStudentTest('st2', 't1', 's1', [{ questionId: 'q1', response: 'wrong', pointsEarned: 0 }], '2024-01-02'),
            mkStudentTest('st3', 't1', 's1', [{ questionId: 'q1', response: 'wrong', pointsEarned: 0 }], '2024-01-03'),
        ];
        const recs = getGrammarRecommendations('s1', [], [], sts, [test], []);
        expect(recs).toHaveLength(1);
        expect(recs[0].grammarItemId).toBe('gr-past-simple-irregular');
    });

    it('ignores a zero-point grammar-linked question', () => {
        const q1 = mkQuestion('q1', 0, 'gr-past-simple-irregular');
        const test = mkTest('t1', [q1]);
        const sts = [
            mkStudentTest('st1', 't1', 's1', [{ questionId: 'q1', response: 'x', pointsEarned: 0 }], '2024-01-01'),
            mkStudentTest('st2', 't1', 's1', [{ questionId: 'q1', response: 'x', pointsEarned: 0 }], '2024-01-02'),
            mkStudentTest('st3', 't1', 's1', [{ questionId: 'q1', response: 'x', pointsEarned: 0 }], '2024-01-03'),
        ];
        expect(getGrammarRecommendations('s1', [], [], sts, [test], [])).toHaveLength(0);
    });

    it('suggests only matching grammar decks (by linked item), not vocabulary decks or unrelated grammar decks', () => {
        const c1 = mkGrammarCriterion('c1', 'gr-past-simple-irregular', 10);
        const rubric = mkRubric('r1', [c1]);
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 2 }, '2024-01-03'),
        ];
        const matchingDeck = mkDeck('d1', 'grammar', ['gr-past-simple-irregular']);
        const vocabDeck = mkDeck('d2', 'vocabulary', ['gr-past-simple-irregular']);
        const unrelatedGrammarDeck = mkDeck('d3', 'grammar', ['gr-present-simple-affirmative']);
        const recs = getGrammarRecommendations(
            's1',
            srs,
            [rubric],
            [],
            [],
            [matchingDeck, vocabDeck, unrelatedGrammarDeck]
        );
        expect(recs[0].suggestedGrammarDeckIds).toEqual(['d1']);
    });

    it('suggests a grammar deck whose card is tagged with the item as its second grammar point', () => {
        const c1 = mkGrammarCriterion('c1', 'gr-past-simple-irregular', 10);
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 2 }, '2024-01-03'),
        ];
        const deck = mkDeck('d1', 'grammar');
        deck.cards = [
            {
                id: 'card',
                front: 'f',
                back: 'b',
                linkedGrammarItemIds: ['gr-present-simple-affirmative', 'gr-past-simple-irregular'],
                linkedGrammarItemId: 'gr-present-simple-affirmative',
            },
        ];
        const recs = getGrammarRecommendations('s1', srs, [mkRubric('r1', [c1])], [], [], [deck]);
        expect(recs[0].suggestedGrammarDeckIds).toEqual(['d1']);
    });

    it('suggests only matching practice-mode, grammar-contentArea tests, not assessment-mode or other-area tests', () => {
        const c1 = mkGrammarCriterion('c1', 'gr-past-simple-irregular', 10);
        const rubric = mkRubric('r1', [c1]);
        const srs = [
            mkSR('a', 'r1', 's1', { c1: 2 }, '2024-01-01'),
            mkSR('b', 'r1', 's1', { c1: 2 }, '2024-01-02'),
            mkSR('c', 'r1', 's1', { c1: 2 }, '2024-01-03'),
        ];
        const matchingTest = mkTest('t1', [mkQuestion('q1', 5, 'gr-past-simple-irregular')], {
            mode: 'practice',
            contentArea: 'grammar',
        });
        const assessmentTest = mkTest('t2', [mkQuestion('q2', 5, 'gr-past-simple-irregular')], {
            mode: 'assessment',
            contentArea: 'grammar',
        });
        const listeningTest = mkTest('t3', [mkQuestion('q3', 5, 'gr-past-simple-irregular')], {
            mode: 'practice',
            contentArea: 'listening',
        });
        const recs = getGrammarRecommendations(
            's1',
            srs,
            [rubric],
            [],
            [matchingTest, assessmentTest, listeningTest],
            []
        );
        expect(recs[0].suggestedGrammarTestIds).toEqual(['t1']);
    });
});

function level(id: string, maxPoints: number) {
    return { id, label: id, minPoints: 0, maxPoints, description: '', subItems: [] };
}

function criterion(id: string, maxPoints: number, frameworkDescriptors?: unknown[]) {
    return {
        id,
        title: id,
        description: '',
        weight: 50,
        levels: [level(`${id}-l`, maxPoints)],
        ...(frameworkDescriptors ? { frameworkDescriptors } : {}),
    } as Rubric['criteria'][number];
}

function rubric(id: string, criteria: Rubric['criteria'], opts: Partial<Rubric> = {}) {
    return {
        id,
        name: id,
        subject: '',
        description: '',
        criteria,
        gradeScaleId: 'gs',
        format: {} as Rubric['format'],
        attachmentIds: [],
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
        totalMaxPoints: 100,
        scoringMode: 'weighted-percentage',
        ...opts,
    } as Rubric;
}

function studentRubric(
    id: string,
    studentId: string,
    rubricId: string,
    gradedAt: string | undefined,
    entries: StudentRubric['entries'],
    rubricSnapshot?: Rubric
) {
    return {
        id,
        studentId,
        rubricId,
        entries,
        ...(gradedAt ? { gradedAt } : {}),
        ...(rubricSnapshot ? { rubricSnapshot } : {}),
    } as StudentRubric;
}

function entry(criterionId: string, overridePoints: number): StudentRubric['entries'][number] {
    return {
        criterionId,
        levelId: null,
        overridePoints,
        checkedSubItems: [],
        comment: '',
    } as StudentRubric['entries'][number];
}

function cell(
    skill: CefrCellData['skill'],
    level: CefrCellData['level'],
    rubricCount: number,
    avgScore: number
): CefrCellData {
    return {
        skill,
        level,
        rubricCount,
        avgScore,
        threshold: 70,
        rubricAchieved: false,
        evidence: [],
        state: 'not-started',
        descriptors: [],
        totalDescriptors: 0,
        confidentCount: 0,
        confidenceRate: 0,
    };
}

const grammarDesc = (descriptorId: string) => ({
    descriptorId,
    framework: 'grammar',
    categoryId: 'g',
    categoryLabelEn: 'Grammar',
    categoryLabelNl: 'Grammatica',
    categoryColor: '#fff',
    descriptionEn: 'Uses past tense',
    descriptionNl: 'Gebruikt verleden tijd',
});

const DEFAULT = DEFAULT_LEARNING_PATH_CONFIG;

describe('learningPathAggregator', () => {
    it('ranks cohort-gap recommendations across all rubric filters', () => {
        const cells: CefrCellData[] = [
            cell('writing', 'B1', 2, 50), // gap -30 → recommended
            cell('reading', 'B1', 0, 70), // rubricCount 0 → skipped
            cell('speaking_production', 'A2', 1, 70), // gap -10 → within threshold → skipped
            cell('listening', 'A1', 1, 40), // no cohort entry → skipped
            cell('writing', 'A1', 1, 20), // gap -45 → recommended, no matching rubrics
        ];
        const cohort = new Map([
            ['writing__B1', 80],
            ['speaking__A2', 80],
            ['writing__A1', 65],
        ]);
        const rubrics: Rubric[] = [
            rubric('r1', [criterion('c1', 10)], { cefrSkill: 'writing', cefrTargetLevel: 'B1' }),
            rubric('r2', [criterion('c1', 10)], { cefrSkill: 'writing', cefrTargetLevel: 'B1' }),
            rubric('r3', [criterion('c1', 10)], { cefrTargetLevel: 'B1' }), // skill fallback 'writing'
            rubric('r4', [criterion('c1', 10)], { cefrSkill: 'writing', cefrTargetLevel: 'C1' }),
            rubric('r5', [criterion('c1', 10)], { cefrSkill: 'reading', cefrTargetLevel: 'B1' }),
        ];
        const achieved = new Set(['r2']);

        const recs = getLearningPathRecommendations('s1', cells, cohort, rubrics, achieved);

        expect(recs).toHaveLength(2);
        // sorted by gap ascending — writing__A1 gap -45 first
        expect(recs[0].level).toBe('A1');
        expect(recs[0].gap).toBe(-45);
        expect(recs[0].suggestedRubricIds).toEqual([]);
        expect(recs[1].level).toBe('B1');
        expect(recs[1].gap).toBe(-30);
        expect(recs[1].studentScore).toBe(50);
        expect(recs[1].cohortAverage).toBe(80);
        expect(recs[1].suggestedRubricIds).toEqual(['r1', 'r3']);

        // custom config — threshold 50 suppresses both gaps
        const suppressed = getLearningPathRecommendations('s1', cells, cohort, rubrics, achieved, {
            ...DEFAULT,
            cohortGapThreshold: 50,
        });
        expect(suppressed).toEqual([]);
    });

    it('averages cohort cells and skips empty cells', () => {
        const averages = buildCohortAverages([
            [cell('writing', 'B1', 2, 60), cell('reading', 'B1', 1, 80)],
            [cell('writing', 'B1', 1, 40), cell('speaking_production', 'A1', 0, 99)],
        ]);
        expect(averages.get('writing__B1')).toBe(50);
        expect(averages.get('reading__B1')).toBe(80);
        expect(averages.has('speaking__A1')).toBe(false);
    });

    it('detects criterion intervention streaks across snapshots and skips unscorable entries', () => {
        const rc1 = rubric('rc1', [criterion('cA', 10)]);
        const rc2 = rubric('rc2', [criterion('cB', 0)]);
        const rc3 = rubric('rc3', [criterion('cC', 10)]);
        const rubrics = [rc1, rc2, rc3];

        const srs: StudentRubric[] = [
            studentRubric('sr1', 's1', 'rc1', '2025-01-01T00:00:00Z', [entry('cA', 4)]), // 40%
            studentRubric('sr2', 's1', 'rc1', '2025-01-02T00:00:00Z', [entry('cA', 9)]), // 90% — breaks streak
            studentRubric('sr3', 's1', 'rc1', '2025-01-03T00:00:00Z', [entry('cA', 5)]), // 50%
            studentRubric('sr4', 's1', 'rc1', '2025-01-04T00:00:00Z', [entry('cA', 3)]), // 30%
            studentRubric('sr5', 's1', 'rc1', '2025-01-05T00:00:00Z', [entry('cA', 2)]), // 20%
            studentRubric('srBad', 's1', 'rc1', '2025-01-06T00:00:00Z', [entry('nope', 2)]), // unknown criterion
            studentRubric('srZero', 's1', 'rc2', '2025-01-07T00:00:00Z', [entry('cB', 2)]), // maxPoints 0
            studentRubric('srNoRubric', 's1', 'missing', '2025-01-08T00:00:00Z', [entry('cA', 2)]), // no rubric
            studentRubric('srOther', 's2', 'rc1', '2025-01-09T00:00:00Z', [entry('cA', 2)]), // other student
            studentRubric('srNoGrade', 's1', 'rc1', undefined, [entry('cA', 2)]), // no gradedAt
            studentRubric('srSnap', 's1', 'whatever', '2025-01-10T00:00:00Z', [entry('cC', 3)], rc3), // snapshot path, single low
        ];

        const flags = getCriterionInterventionFlags('s1', srs, rubrics);

        expect(flags).toHaveLength(1);
        expect(flags[0]).toEqual({
            studentId: 's1',
            kind: 'criterion',
            targetId: 'cA',
            streakLength: 3,
            scores: [50, 30, 20],
            triggeredAt: '2025-01-05T00:00:00Z',
        });
    });

    it('detects CEFR-skill streaks with skill fallback and unscorable skips', () => {
        const rcA = rubric('rcA', [criterion('cA', 10)], { cefrSkill: 'writing', cefrTargetLevel: 'B1' });
        const rcB = rubric('rcB', [criterion('cB', 10)], { cefrTargetLevel: 'B2' }); // skill fallback 'writing'
        const rcC = rubric('rcC', [criterion('cC', 10)], { cefrSkill: 'reading' }); // no target level
        const rcD = rubric('rcD', [criterion('cD', 0)], { cefrSkill: 'speaking_production', cefrTargetLevel: 'A2' }); // maxPoints 0
        const rcE = rubric('rcE', [criterion('cE', 10)], { cefrSkill: 'reading', cefrTargetLevel: 'A1' });
        const rubrics = [rcA, rcB, rcC, rcD, rcE];

        const srs: StudentRubric[] = [
            studentRubric('s1', 's1', 'rcA', '2025-01-01T00:00:00Z', [entry('cA', 4)]), // 40%
            studentRubric('s2', 's1', 'rcA', '2025-01-02T00:00:00Z', [entry('cA', 9)]), // 90% — break
            studentRubric('s3', 's1', 'rcA', '2025-01-03T00:00:00Z', [entry('cA', 5)]), // 50%
            studentRubric('s4', 's1', 'rcA', '2025-01-04T00:00:00Z', [entry('cA', 3)]), // 30%
            studentRubric('s5', 's1', 'rcA', '2025-01-05T00:00:00Z', [entry('cA', 2)]), // 20%
            studentRubric('s6', 's1', 'rcB', '2025-01-06T00:00:00Z', [entry('cB', 4)]), // 40% — extends writing streak
            studentRubric('s7', 's1', 'rcC', '2025-01-07T00:00:00Z', [entry('cC', 2)]), // no target → skip
            studentRubric('s8', 's1', 'rcD', '2025-01-08T00:00:00Z', [entry('cD', 2)]), // maxPoints 0 → skip
            studentRubric('s9', 's1', 'rcE', '2025-01-09T00:00:00Z', [entry('nope', 2)]), // unknown criterion → earned 0
        ];

        const flags = getCefrSkillInterventionFlags('s1', srs, rubrics);

        expect(flags).toHaveLength(1);
        expect(flags[0]).toEqual({
            studentId: 's1',
            kind: 'cefrSkill',
            targetId: 'writing',
            streakLength: 4,
            scores: [50, 30, 20, 40],
            triggeredAt: '2025-01-06T00:00:00Z',
        });
    });

    it('builds grammar recommendations from rubric descriptors and test questions with deck/test indexing', () => {
        const rc1 = rubric('rc1', [
            criterion('cG1', 10, [grammarDesc('g1')]),
            criterion('cG2', 10, [grammarDesc('g2')]),
            criterion('cG3', 10, [{ ...grammarDesc('g3'), framework: 'ib' }]), // no grammar framework
            criterion('cG4', 0, [grammarDesc('g4')]), // maxPoints 0
        ]);

        const srs: StudentRubric[] = [
            studentRubric('g1a', 's1', 'rc1', '2025-01-01T00:00:00Z', [entry('cG1', 4)]), // g1 40%
            studentRubric('g1b', 's1', 'rc1', '2025-01-02T00:00:00Z', [entry('cG1', 5)]), // 50%
            studentRubric('g1c', 's1', 'rc1', '2025-01-03T00:00:00Z', [entry('cG1', 3)]), // 30%
            studentRubric('g1d', 's1', 'rc1', '2025-01-04T00:00:00Z', [entry('cG1', 9)]), // 90% — break → flush [40,50,30]
            studentRubric('g1e', 's1', 'rc1', '2025-01-05T00:00:00Z', [entry('cG1', 2)]), // 20%
            studentRubric('g1f', 's1', 'rc1', '2025-01-06T00:00:00Z', [entry('cG1', 1)]), // 10%
            studentRubric('g1g', 's1', 'rc1', '2025-01-07T00:00:00Z', [entry('cG1', 1)]), // 10% → trailing flush [20,10,10]
            studentRubric('g2a', 's1', 'rc1', '2025-01-08T00:00:00Z', [entry('cG2', 3)]), // g2 single low
            studentRubric('g3a', 's1', 'rc1', '2025-01-09T00:00:00Z', [entry('cG3', 2)]), // ib framework → skip
            studentRubric('g4a', 's1', 'rc1', '2025-01-10T00:00:00Z', [entry('cG4', 2)]), // maxPoints 0 → skip
            studentRubric('gNoCriterion', 's1', 'rc1', '2025-01-11T00:00:00Z', [entry('nope', 2)]), // unknown criterion
            studentRubric('gNoRubric', 's1', 'missingR', '2025-01-12T00:00:00Z', [entry('cG1', 2)]), // no rubric
        ];

        const q1 = {
            id: 'q1',
            prompt: 'p',
            type: 'short-answer',
            points: 4,
            linkedGrammarItemId: 'gq1',
        } as Test['questions'][number];
        const t1 = {
            id: 't1',
            name: 'grammar practice',
            mode: 'practice',
            contentArea: 'grammar',
            questions: [q1],
        } as Test;
        const t2 = {
            id: 't2',
            name: 'mc',
            mode: 'practice',
            contentArea: 'grammar',
            questions: [
                {
                    id: 'q2',
                    prompt: 'p',
                    type: 'multiple-choice',
                    points: 4,
                    linkedGrammarItemId: 'gq2',
                    options: [
                        { id: 'optA', text: 'A', isCorrect: true },
                        { id: 'optB', text: 'B', isCorrect: false },
                    ],
                } as Test['questions'][number],
            ],
        } as Test;
        const t4 = {
            id: 't4',
            name: 'no answer',
            mode: 'practice',
            contentArea: 'grammar',
            questions: [{ ...q1, id: 'q4', linkedGrammarItemId: 'gq4' }],
        } as Test;
        const t5 = {
            id: 't5',
            name: 'skipped',
            mode: 'practice',
            contentArea: 'grammar',
            questions: [
                { ...q1, id: 'qNoLink', linkedGrammarItemId: undefined as string | undefined },
                { ...q1, id: 'qZero', points: 0, linkedGrammarItemId: 'gq5' },
            ],
        } as Test;
        const t6 = {
            id: 't6',
            name: 'exam mode',
            mode: 'assessment',
            contentArea: 'grammar',
            questions: [{ ...q1, id: 'q6' }],
        } as Test;
        const t7 = {
            id: 't7',
            name: 'reading practice',
            mode: 'practice',
            contentArea: 'reading',
            questions: [{ ...q1, id: 'q7' }],
        } as Test;
        const tests = [t1, t2, t4, t5, t6, t7];

        const st1 = (id: string, submittedAt: string, pointsEarned: number): StudentTest =>
            ({
                id,
                testId: 't1',
                studentId: 's1',
                status: 'submitted',
                submittedAt,
                startedAt: submittedAt,
                answers: [{ questionId: 'q1', response: 'x', pointsEarned }],
            }) as StudentTest;
        const studentTests: StudentTest[] = [
            st1('st1a', '2025-01-10T00:00:00Z', 2), // 50%
            st1('st1b', '2025-01-11T00:00:00Z', 1), // 25%
            st1('st1c', '2025-01-12T00:00:00Z', 1), // 25% → gq1 streak [50,25,25]
            {
                id: 'st2',
                testId: 't2',
                studentId: 's1',
                status: 'graded',
                startedAt: '2025-01-13T00:00:00Z', // no submittedAt — startedAt fallback
                answers: [{ questionId: 'q2', response: 'optA' }], // auto-scored → 4/4 = 100%
            } as StudentTest,
            {
                id: 'st3',
                testId: 't3',
                studentId: 's1',
                status: 'in_progress',
                startedAt: '2025-01-14T00:00:00Z',
                answers: [],
            } as StudentTest,
            {
                id: 'st4',
                testId: 'missing',
                studentId: 's1',
                status: 'submitted',
                submittedAt: '2025-01-15T00:00:00Z',
                startedAt: '2025-01-15T00:00:00Z',
                answers: [],
            } as StudentTest,
            {
                id: 'st5',
                testId: 't4',
                studentId: 's1',
                status: 'submitted',
                submittedAt: '2025-01-16T00:00:00Z',
                startedAt: '2025-01-16T00:00:00Z',
                answers: [], // no answer for q4
            } as StudentTest,
            {
                id: 'st6',
                testId: 't5',
                studentId: 's1',
                status: 'submitted',
                submittedAt: '2025-01-17T00:00:00Z',
                startedAt: '2025-01-17T00:00:00Z',
                answers: [], // questions skipped: no link / zero points
            } as StudentTest,
        ];

        const decks: FlashcardDeck[] = [
            {
                id: 'd1',
                name: 'grammar deck',
                deckKind: 'grammar',
                cards: [
                    { id: 'c1', front: 'f', back: 'b', linkedGrammarItemId: 'gq1' },
                    { id: 'c2', front: 'f', back: 'b', linkedGrammarItemId: 'gq1' }, // duplicate → seen skip
                    { id: 'c3', front: 'f', back: 'b' }, // no link → skip
                ],
            } as FlashcardDeck,
            {
                id: 'd2',
                name: 'vocab deck',
                deckKind: 'vocabulary',
                cards: [{ id: 'c4', front: 'f', back: 'b', linkedGrammarItemId: 'gq1' }],
            } as FlashcardDeck,
        ];

        const recs = getGrammarRecommendations('s1', srs, [rc1], studentTests, tests, decks);

        // gq1 streak (test-sourced, with deck + test suggestions) sorts first by triggeredAt desc
        expect(recs).toHaveLength(3);
        expect(recs[0].grammarItemId).toBe('gq1');
        expect(recs[0].streakLength).toBe(3);
        expect(recs[0].scores).toEqual([50, 25, 25]);
        expect(recs[0].triggeredAt).toBe('2025-01-12T00:00:00Z');
        expect(recs[0].suggestedGrammarDeckIds).toEqual(['d1']);
        expect(recs[0].suggestedGrammarTestIds).toEqual(['t1']);
        // g1 trailing streak (findStreaks end flush, no matching content → empty suggestions)
        expect(recs[1].grammarItemId).toBe('g1');
        expect(recs[1].streakLength).toBe(3);
        expect(recs[1].scores).toEqual([20, 10, 10]);
        expect(recs[1].triggeredAt).toBe('2025-01-07T00:00:00Z');
        expect(recs[1].suggestedGrammarDeckIds).toEqual([]);
        expect(recs[1].suggestedGrammarTestIds).toEqual([]);
        // g1 interrupt-flush streak (findStreaks else arm)
        expect(recs[2].grammarItemId).toBe('g1');
        expect(recs[2].scores).toEqual([40, 50, 30]);
        expect(recs[2].triggeredAt).toBe('2025-01-03T00:00:00Z');
    });
});
