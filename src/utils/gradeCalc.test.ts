import { describe, it, expect } from 'vitest';
import {
    calcEntryPoints,
    calcRawScore,
    calcMaxRawScore,
    calcWeightedScore,
    calcPercentage,
    applyModifier,
    calcLetterGrade,
    calcGradeColor,
    calcGradeSummary,
    calcClassStats,
    orderedLevels,
    patchScoreEntry,
    criterionMaxPointsOrOne,
    criterionPercentage,
    effectiveWeight,
    effectiveRangeBounds,
} from './gradeCalc';
import type { RubricCriterion, ScoreEntry, GradeScale, StudentRubric, Rubric } from '../types';
import type { GradeSummary } from './gradeCalc';

describe('gradeCalc utilities', () => {
    const mockCriteria: RubricCriterion[] = [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 50,
            levels: [
                { id: 'l1a', label: 'Excellent', minPoints: 4, maxPoints: 5, description: '', subItems: [] },
                { id: 'l1b', label: 'Good', minPoints: 2, maxPoints: 3, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Criterion 2',
            description: '',
            weight: 50,
            levels: [
                {
                    id: 'l2a',
                    label: 'Level A',
                    minPoints: 8,
                    maxPoints: 10,
                    description: '',
                    subItems: [
                        { id: 's1', label: 'Sub 1', points: 1 },
                        { id: 's2', label: 'Sub 2', points: 1 },
                    ],
                },
                { id: 'l2b', label: 'Level B', minPoints: 0, maxPoints: 7, description: '', subItems: [] },
            ],
        },
    ];

    describe('calcEntryPoints', () => {
        it('returns override points if specified', () => {
            const entry: ScoreEntry = {
                criterionId: 'c1',
                levelId: 'l1a',
                checkedSubItems: [],
                comment: '',
                overridePoints: 4.5,
            };
            expect(calcEntryPoints(entry, mockCriteria[0])).toBe(4.5);
        });

        it('returns 0 if no level is selected', () => {
            const entry: ScoreEntry = { criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '' };
            expect(calcEntryPoints(entry, mockCriteria[0])).toBe(0);
        });

        it('returns selected range points bounded by level min/max when no sub-items exist', () => {
            // No selectedPoints -> defaults to minPoints
            const entry1: ScoreEntry = { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '' };
            expect(calcEntryPoints(entry1, mockCriteria[0])).toBe(4);

            const entry2: ScoreEntry = {
                criterionId: 'c1',
                levelId: 'l1a',
                checkedSubItems: [],
                comment: '',
                selectedPoints: 4.5,
            };
            expect(calcEntryPoints(entry2, mockCriteria[0])).toBe(4.5);

            // Bounds check
            const entry3: ScoreEntry = {
                criterionId: 'c1',
                levelId: 'l1a',
                checkedSubItems: [],
                comment: '',
                selectedPoints: 10,
            };
            expect(calcEntryPoints(entry3, mockCriteria[0])).toBe(5); // Capped at max
        });

        it('calculates points with sub-items', () => {
            const entry: ScoreEntry = {
                criterionId: 'c2',
                levelId: 'l2a',
                checkedSubItems: ['s1'],
                comment: '',
                selectedPoints: 8,
            };
            expect(calcEntryPoints(entry, mockCriteria[1])).toBe(9); // 8 (min/selected) + 1 (subitem)
        });

        it('caps sub-item points to level maxPoints', () => {
            const entry: ScoreEntry = {
                criterionId: 'c2',
                levelId: 'l2a',
                checkedSubItems: ['s1', 's2'],
                comment: '',
                selectedPoints: 9,
            };
            // 9 + 2 = 11, should cap at 10
            expect(calcEntryPoints(entry, mockCriteria[1])).toBe(10);
        });

        it('does NOT count sub-item scores from levels other than the selected one', () => {
            // Student has stale subItemScores for s1/s2 (which belong to l2a),
            // but their current level is l2b (no sub-items).
            // The stale scores must be ignored entirely.
            const entry: ScoreEntry = {
                criterionId: 'c2',
                levelId: 'l2b',
                checkedSubItems: [],
                comment: '',
                selectedPoints: 5,
                subItemScores: { s1: 1, s2: 1 }, // stale scores from old level l2a
            };
            // l2b has no sub-items → subItemTotal = 0; hasAnySubItems = true (l2a has them)
            // result = Math.min(0 + 5, l2b.maxPoints=7) = 5
            expect(calcEntryPoints(entry, mockCriteria[1])).toBe(5);
        });

        it('does NOT inflate score when level changes and stale sub-items push total to cap', () => {
            // Simulates the comparative grading bug: student was at l2b (base score),
            // comparative grading bumped them to l2a (higher level). Any sub-item
            // scores from l2b (different level) must not count towards l2a.
            // Here: student at l2a, selectedPoints=8, subItemScores has keys
            // that do NOT belong to l2a's sub-items → should not add anything.
            const entry: ScoreEntry = {
                criterionId: 'c2',
                levelId: 'l2a',
                checkedSubItems: [],
                comment: '',
                selectedPoints: 8,
                subItemScores: { 'stale-id-from-another-level': 99 }, // must be ignored
            };
            // l2a.subItems = [s1, s2]; neither has an entry.subItemScores key → subItemTotal = 0
            // result = Math.min(0 + 8, l2a.maxPoints=10) = 8
            expect(calcEntryPoints(entry, mockCriteria[1])).toBe(8);
        });
    });

    describe('calcRawScore', () => {
        it('calculates total raw score for multiple entries', () => {
            const entries: ScoreEntry[] = [
                { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 5 },
                { criterionId: 'c2', levelId: 'l2b', checkedSubItems: [], comment: '', selectedPoints: 7 },
            ];
            expect(calcRawScore(entries, mockCriteria)).toBe(12);
        });
    });

    describe('calcMaxRawScore', () => {
        it('calculates maximum possible raw score across criteria', () => {
            expect(calcMaxRawScore(mockCriteria)).toBe(15); // c1 max: 5, c2 max: 10
        });
    });

    describe('calcPercentage', () => {
        it('calculates correct percentage of raw score over max raw score', () => {
            const entries: ScoreEntry[] = [
                { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 5 },
                { criterionId: 'c2', levelId: 'l2b', checkedSubItems: [], comment: '', selectedPoints: 7 },
            ];
            // sum = 12, max = 15 => (12/15) * 100 = 80
            expect(calcPercentage(entries, mockCriteria)).toBe(80);
        });

        it('returns 0 if max raw score is 0', () => {
            const zeroCriteria: RubricCriterion[] = [
                {
                    ...mockCriteria[0],
                    levels: [{ id: 'l1', label: '1', minPoints: 0, maxPoints: 0, description: '', subItems: [] }],
                },
            ];
            expect(calcPercentage([], zeroCriteria)).toBe(0);
        });
    });

    describe('calcWeightedScore', () => {
        it('calculates weighted score percentage correctly', () => {
            const criteria: RubricCriterion[] = [
                { ...mockCriteria[0], weight: 70 }, // max points: 5
                { ...mockCriteria[1], weight: 30 }, // max points: 10
            ];
            const entries: ScoreEntry[] = [
                { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 4 }, // 4/5 * 70 = 56
                { criterionId: 'c2', levelId: 'l2b', checkedSubItems: [], comment: '', selectedPoints: 5 }, // 5/10 * 30 = 15
            ];
            // Total weighted sum = 71
            expect(calcWeightedScore(entries, criteria)).toBe(71);
        });

        it('falls back to standard percentage if total weight is 0', () => {
            const criteriaZeroWeight: RubricCriterion[] = mockCriteria.map((c) => ({ ...c, weight: 0 }));
            const entries: ScoreEntry[] = [
                { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 5 },
                { criterionId: 'c2', levelId: 'l2b', checkedSubItems: [], comment: '', selectedPoints: 4 },
            ];
            // Raw: 9, Max raw: 15. Percentage: 60%
            expect(calcWeightedScore(entries, criteriaZeroWeight)).toBe(60);
        });
    });

    describe('applyModifier', () => {
        it('applies percentage modifiers', () => {
            expect(applyModifier(80, { type: 'percentage', value: 5, reason: '' })).toBe(85);
            expect(applyModifier(80, { type: 'percentage', value: -10, reason: '' })).toBe(70);
        });

        it('converts a points offset through the max points (#674)', () => {
            // 10 points on a 200-point rubric is +5 percentage points, not +10.
            expect(applyModifier(90, { type: 'points', value: 10, reason: '' }, 200)).toBe(95);
            expect(applyModifier(90, { type: 'points', value: -20, reason: '' }, 200)).toBe(80);
            expect(applyModifier(80, { type: 'points', value: 5, reason: '' }, 10)).toBe(100);
        });

        it('ignores a points offset when there is no positive max', () => {
            expect(applyModifier(80, { type: 'points', value: 5, reason: '' })).toBe(80);
            expect(applyModifier(80, { type: 'points', value: 5, reason: '' }, 0)).toBe(80);
        });

        it('applies level modifiers (value * 10)', () => {
            expect(applyModifier(80, { type: 'level', value: -1, reason: '' })).toBe(70); // 80 + (-1 * 10)
        });

        it('bounds modifiers securely between 0 and 100', () => {
            expect(applyModifier(95, { type: 'percentage', value: 20, reason: '' })).toBe(100);
            expect(applyModifier(5, { type: 'percentage', value: -20, reason: '' })).toBe(0);
        });

        it('returns unchanged score if modifier is undefined', () => {
            expect(applyModifier(80)).toBe(80);
        });
    });

    describe('Letter and Color Calculations', () => {
        const mockScale: GradeScale = {
            id: 'scale1',
            name: 'Standard',
            type: 'letter',
            ranges: [
                { min: 90, max: 100, label: 'A', color: '#A' },
                { min: 80, max: 89, label: 'B', color: '#B' },
                { min: 0, max: 79, label: 'F', color: '#F' },
            ],
        };

        it('calculates correct letter grade based on percentage', () => {
            expect(calcLetterGrade(95, mockScale)).toBe('A');
            expect(calcLetterGrade(85, mockScale)).toBe('B');
            expect(calcLetterGrade(50, mockScale)).toBe('F');
            expect(calcLetterGrade(-10, mockScale)).toBe('—'); // Below all ranges
        });

        it('describes the percentages each label really covers, up to the next band (#622)', () => {
            const [a, b, f] = mockScale.ranges;
            expect(effectiveRangeBounds(b, mockScale)).toEqual({ min: 80, max: 90, maxExclusive: true });
            expect(effectiveRangeBounds(f, mockScale)).toEqual({ min: 0, max: 80, maxExclusive: true });
            expect(effectiveRangeBounds(a, mockScale)).toEqual({ min: 90, max: 100, maxExclusive: false });
        });

        it('assigns float scores that fall on integer boundaries correctly', () => {
            // 89.7% must be B, not '—' (was broken with <= max integer check)
            expect(calcLetterGrade(89.7, mockScale)).toBe('B');
            expect(calcLetterGrade(79.9, mockScale)).toBe('F');
            expect(calcLetterGrade(90.0, mockScale)).toBe('A');
        });

        it('calculates correct grade color based on percentage', () => {
            expect(calcGradeColor(95, mockScale)).toBe('#A');
            expect(calcGradeColor(85, mockScale)).toBe('#B');
            expect(calcGradeColor(50, mockScale)).toBe('#F');
            expect(calcGradeColor(105, mockScale)).toBe('#A'); // Above top range → top grade color
        });
    });

    describe('calcGradeSummary', () => {
        const mockScale: GradeScale = {
            id: 's1',
            type: 'letter',
            name: 'Scale',
            ranges: [{ min: 0, max: 100, label: 'P', color: '#000' }],
        };

        it('returns summary for standard weighted mode', () => {
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                entries: [
                    { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 4 }, // 4/5 * 50 = 40
                    { criterionId: 'c2', levelId: 'l2b', checkedSubItems: [], comment: '', selectedPoints: 5 }, // 5/10 * 50 = 25
                ],
            };
            const summary = calcGradeSummary(studentRubric, mockCriteria, mockScale);

            expect(summary.rawScore).toBe(9);
            expect(summary.maxRawScore).toBe(15);
            expect(summary.percentage).toBe(65); // 40 + 25
            expect(summary.modifiedPercentage).toBe(65);
            expect(summary.gradedCount).toBe(2);
            expect(summary.totalCriteria).toBe(2);
        });

        it('handles total-points scoring mode', () => {
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                entries: [
                    { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 5 },
                    { criterionId: 'c2', levelId: 'l2a', checkedSubItems: [], comment: '', selectedPoints: 10 },
                ],
            };
            // Raw score: 15. Total points configured: 20
            const rubric: Pick<Rubric, 'scoringMode' | 'totalMaxPoints'> = {
                scoringMode: 'total-points',
                totalMaxPoints: 20,
            };
            const summary = calcGradeSummary(studentRubric, mockCriteria, mockScale, rubric);

            expect(summary.rawScore).toBe(15);
            expect(summary.configuredMaxPoints).toBe(20);
            expect(summary.percentage).toBe(75); // (15 / 20) * 100
        });

        it('applies modifiers to modifiedPercentage', () => {
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                globalModifier: { type: 'percentage', value: 10, reason: '' },
                entries: [
                    { criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 4 }, // 40
                    { criterionId: 'c2', levelId: 'l2b', checkedSubItems: [], comment: '', selectedPoints: 5 }, // 25
                ], // total 65%
            };
            const summary = calcGradeSummary(studentRubric, mockCriteria, mockScale);
            expect(summary.percentage).toBe(65);
            expect(summary.modifiedPercentage).toBe(75); // 65 + 10
        });
    });

    describe('calcClassStats', () => {
        const mockScale: GradeScale = {
            id: 's1',
            type: 'letter',
            name: 'Scale',
            ranges: [
                { min: 80, max: 100, label: 'High', color: '#1' },
                { min: 0, max: 79, label: 'Low', color: '#2' },
            ],
        };

        it('calculates class statistics', () => {
            const summaries = [
                { modifiedPercentage: 80 },
                { modifiedPercentage: 90 },
                { modifiedPercentage: 70 },
                { modifiedPercentage: 100 },
            ] as GradeSummary[];

            const stats = calcClassStats(summaries, mockScale);

            expect(stats.average).toBe(340 / 4); // 85
            expect(stats.highest).toBe(100);
            expect(stats.lowest).toBe(70);
            // median of 70, 80, 90, 100 is (80 + 90) / 2 = 85
            expect(stats.median).toBe(85);

            expect(stats.distribution).toEqual([
                { label: 'High', color: '#1', count: 3 },
                { label: 'Low', color: '#2', count: 1 },
            ]);
        });

        it('handles empty summaries', () => {
            const stats = calcClassStats([], mockScale);
            expect(stats.average).toBe(0);
            expect(stats.median).toBe(0);
            expect(stats.highest).toBe(0);
            expect(stats.lowest).toBe(0);
            expect(stats.distribution).toEqual([]);
        });
    });

    // ─── Additional edge cases for coverage ──────────────────────────────────

    describe('calcEntryPoints — singlePointOutcome', () => {
        it('returns 0 for not-yet outcome', () => {
            const criterion: RubricCriterion = {
                id: 'c1',
                title: '',
                description: '',
                weight: 100,
                levels: [{ id: 'l1', label: 'A', minPoints: 0, maxPoints: 10, description: '', subItems: [] }],
            };
            const entry: ScoreEntry = {
                criterionId: 'c1',
                levelId: null,
                checkedSubItems: [],
                comment: '',
                singlePointOutcome: 'not-yet',
            };
            expect(calcEntryPoints(entry, criterion)).toBe(0);
        });

        it('returns maxPoints for meets outcome', () => {
            const criterion: RubricCriterion = {
                id: 'c1',
                title: '',
                description: '',
                weight: 100,
                levels: [{ id: 'l1', label: 'A', minPoints: 0, maxPoints: 10, description: '', subItems: [] }],
            };
            const entry: ScoreEntry = {
                criterionId: 'c1',
                levelId: null,
                checkedSubItems: [],
                comment: '',
                singlePointOutcome: 'meets',
            };
            expect(calcEntryPoints(entry, criterion)).toBe(10);
        });
    });

    describe('calcEntryPoints — subItemScores', () => {
        it('uses subItemScores when present', () => {
            const criterion: RubricCriterion = {
                id: 'c2',
                title: '',
                description: '',
                weight: 100,
                levels: [
                    {
                        id: 'l1',
                        label: 'A',
                        minPoints: 5,
                        maxPoints: 10,
                        description: '',
                        subItems: [
                            { id: 's1', label: 'Sub 1', points: 2, maxPoints: 2 },
                            { id: 's2', label: 'Sub 2', points: 3, maxPoints: 3 },
                        ],
                    },
                ],
            };
            const entry: ScoreEntry = {
                criterionId: 'c2',
                levelId: 'l1',
                checkedSubItems: [],
                comment: '',
                selectedPoints: 5,
                subItemScores: { s1: 2, s2: 1 },
            };
            // 5 (selectedPoints) + 2 + 1 = 8, capped at 10
            expect(calcEntryPoints(entry, criterion)).toBe(8);
        });
    });

    describe('stale points after a level change (#628)', () => {
        const base: ScoreEntry = {
            criterionId: 'c1',
            levelId: 'good',
            checkedSubItems: [],
            comment: 'keep',
            selectedPoints: 85,
            subItemScores: { s1: 3 },
        };

        it('drops range points and sub-item scores when the level changes', () => {
            const next = patchScoreEntry(base, { levelId: 'excellent' });
            expect(next.levelId).toBe('excellent');
            expect(next.selectedPoints).toBeUndefined();
            expect(next.subItemScores).toBeUndefined();
            expect(next.comment).toBe('keep');
        });

        it('drops ticked sub-item checkboxes so switching back does not restore their points', () => {
            const ticked: ScoreEntry = { ...base, checkedSubItems: ['s1'] };
            const away = patchScoreEntry(ticked, { levelId: 'excellent' });
            expect(away.checkedSubItems).toEqual([]);
            expect(patchScoreEntry(away, { levelId: 'good' }).checkedSubItems).toEqual([]);
            expect(patchScoreEntry(ticked, { levelId: 'good' }).checkedSubItems).toEqual(['s1']);
            expect(patchScoreEntry(ticked, { levelId: 'excellent', checkedSubItems: ['s2'] }).checkedSubItems).toEqual([
                's2',
            ]);
        });

        it('keeps points when the level is unchanged or the patch sets them', () => {
            expect(patchScoreEntry(base, { levelId: 'good' }).selectedPoints).toBe(85);
            expect(patchScoreEntry(base, { selectedPoints: 80 }).selectedPoints).toBe(80);
            expect(patchScoreEntry(base, { levelId: 'excellent', selectedPoints: 95 }).selectedPoints).toBe(95);
        });

        it('never scores a sub-item criterion below the selected level minimum', () => {
            const criterion: RubricCriterion = {
                id: 'c1',
                title: 'C',
                description: '',
                weight: 1,
                levels: [
                    { id: 'good', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
                    {
                        id: 'exc',
                        label: 'Excellent',
                        minPoints: 90,
                        maxPoints: 100,
                        description: '',
                        subItems: [{ id: 's1', label: 'S', maxPoints: 5 }],
                    },
                ],
            };
            expect(calcEntryPoints({ ...base, levelId: 'exc', selectedPoints: 75, subItemScores: {} }, criterion)).toBe(
                90
            );
        });
    });

    describe('applyModifier — unknown type fallback', () => {
        it('returns unchanged score for unknown modifier type', () => {
            expect(applyModifier(80, { type: 'unknown' as never, value: 5, reason: '' })).toBe(80);
        });
    });

    describe('calcWeightedScore — maxPoints === 0 branch', () => {
        it('excludes criteria where all level maxPoints are 0 from score and weight', () => {
            const criteria: RubricCriterion[] = [
                {
                    id: 'c1',
                    title: 'Normal',
                    description: '',
                    weight: 50,
                    levels: [{ id: 'l1', label: 'A', minPoints: 0, maxPoints: 10, description: '', subItems: [] }],
                },
                {
                    id: 'c2',
                    title: 'Zero-max',
                    description: '',
                    weight: 50,
                    // All levels have maxPoints: 0 — this criterion must be skipped
                    levels: [{ id: 'l2', label: 'B', minPoints: 0, maxPoints: 0, description: '', subItems: [] }],
                },
            ];
            const entries: ScoreEntry[] = [
                { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', selectedPoints: 5 },
                { criterionId: 'c2', levelId: 'l2', checkedSubItems: [], comment: '' },
            ];
            // c2's weight must not dilute c1: 5/10 on the only scorable criterion is 50% (#647).
            expect(calcWeightedScore(entries, criteria)).toBe(50);
        });
    });

    describe('calcClassStats — additional branches', () => {
        const mockScale: GradeScale = {
            id: 's1',
            type: 'letter',
            name: 'Scale',
            ranges: [
                { min: 80, max: 100, label: 'High', color: '#1' },
                { min: 0, max: 79, label: 'Low', color: '#2' },
            ],
        };

        it('returns empty distribution when scale is null', () => {
            const summaries = [{ modifiedPercentage: 80 }, { modifiedPercentage: 90 }] as GradeSummary[];
            const stats = calcClassStats(summaries, null);
            expect(stats.distribution).toEqual([]);
            expect(stats.average).toBe(85);
        });

        it('calculates median correctly for an odd number of scores', () => {
            const summaries = [
                { modifiedPercentage: 70 },
                { modifiedPercentage: 80 },
                { modifiedPercentage: 90 },
            ] as GradeSummary[];
            const stats = calcClassStats(summaries, mockScale);
            // Sorted: [70, 80, 90], mid = 1 → median = scores[1] = 80
            expect(stats.median).toBe(80);
        });
    });

    describe('calcGradeSummary — total-points mode with 0 max', () => {
        const mockScale: GradeScale = {
            id: 's1',
            type: 'letter',
            name: 'Scale',
            ranges: [{ min: 0, max: 100, label: 'P', color: '#000' }],
        };

        it('falls back to calculatedMax when totalMaxPoints is 0', () => {
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                entries: [{ criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 5 }],
            };
            const rubric: Pick<Rubric, 'scoringMode' | 'totalMaxPoints'> = {
                scoringMode: 'total-points',
                totalMaxPoints: 0, // 0 → falls back to calculatedMax
            };
            const summary = calcGradeSummary(studentRubric, mockCriteria, mockScale, rubric);
            // totalMaxPoints === 0 → uses calculatedMax (15 for mockCriteria)
            expect(summary.configuredMaxPoints).toBe(15);
        });

        it('returns 0 percentage when calculated max is also 0', () => {
            const zeroCriteria: RubricCriterion[] = [
                {
                    id: 'c1',
                    title: '',
                    description: '',
                    weight: 0,
                    levels: [{ id: 'l1', label: '', minPoints: 0, maxPoints: 0, description: '', subItems: [] }],
                },
            ];
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                entries: [],
            };
            const summary = calcGradeSummary(studentRubric, zeroCriteria, mockScale);
            expect(summary.percentage).toBe(0);
        });
    });

    describe('calcClassStats — null scale', () => {
        it('returns empty distribution when scale is null', () => {
            const summaries = [{ modifiedPercentage: 80 }, { modifiedPercentage: 60 }] as GradeSummary[];
            const stats = calcClassStats(summaries, null);
            expect(stats.distribution).toEqual([]);
            expect(stats.average).toBe(70);
            expect(stats.highest).toBe(80);
            expect(stats.lowest).toBe(60);
        });

        it('calculates odd-length median (single element)', () => {
            const summaries = [{ modifiedPercentage: 55 }] as GradeSummary[];
            const stats = calcClassStats(summaries, null);
            expect(stats.median).toBe(55);
            expect(stats.average).toBe(55);
        });
    });

    // ─── Coverage: orderedLevels / max-points helpers ───────────────────────

    describe('orderedLevels', () => {
        const criterion: RubricCriterion = {
            id: 'c1',
            title: '',
            description: '',
            weight: 1,
            levels: [
                { id: 'l1', label: 'Low', minPoints: 0, maxPoints: 1, description: '', subItems: [] },
                { id: 'l2', label: 'High', minPoints: 2, maxPoints: 3, description: '', subItems: [] },
            ],
        };

        it('keeps the original order for a best-first format', () => {
            expect(orderedLevels(criterion, { levelOrder: 'best-first' }).map((l) => l.id)).toEqual(['l1', 'l2']);
        });

        it('reverses the levels for a worst-first format', () => {
            expect(orderedLevels(criterion, { levelOrder: 'worst-first' }).map((l) => l.id)).toEqual(['l2', 'l1']);
        });
    });

    describe('criterionMaxPointsOrOne / criterionPercentage', () => {
        it('floors at 1 when the criterion has no points', () => {
            const zero: RubricCriterion = {
                id: 'c1',
                title: '',
                description: '',
                weight: 1,
                levels: [{ id: 'l1', label: '', minPoints: 0, maxPoints: 0, description: '', subItems: [] }],
            };
            expect(criterionMaxPointsOrOne(zero)).toBe(1);
        });

        it('returns 0 when the criterion has no assignable points', () => {
            const zero: RubricCriterion = {
                id: 'c1',
                title: '',
                description: '',
                weight: 1,
                levels: [{ id: 'l1', label: '', minPoints: 0, maxPoints: 0, description: '', subItems: [] }],
            };
            expect(criterionPercentage(undefined, zero)).toBe(0);
            expect(
                criterionPercentage({ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }, zero)
            ).toBe(0);
        });
    });

    describe('calcEntryPoints — level not found', () => {
        it('returns 0 when the entry references a level that no longer exists', () => {
            const entry: ScoreEntry = {
                criterionId: 'c1',
                levelId: 'deleted-level',
                checkedSubItems: [],
                comment: '',
            };
            expect(calcEntryPoints(entry, mockCriteria[0])).toBe(0);
        });
    });

    describe('calcEntryPoints — sub-item fallback without points', () => {
        it('adds 0 for a checked legacy sub-item that has no maxPoints or points', () => {
            const criterion: RubricCriterion = {
                id: 'c1',
                title: '',
                description: '',
                weight: 1,
                levels: [
                    {
                        id: 'l1',
                        label: '',
                        minPoints: 0,
                        maxPoints: 10,
                        description: '',
                        subItems: [{ id: 'si-no-points', label: 'Unweighted checkbox' }],
                    },
                ],
            };
            const entry: ScoreEntry = {
                criterionId: 'c1',
                levelId: 'l1',
                checkedSubItems: ['si-no-points'],
                comment: '',
                selectedPoints: 4,
            };
            // 4 + 0 (no points on the sub-item) = 4, capped at level maxPoints (10)
            expect(calcEntryPoints(entry, criterion)).toBe(4);
        });
    });

    describe('calcGradeSummary — total-points mode with zero max', () => {
        it('returns 0 percentage when total-points max and calculated max are both 0', () => {
            const zeroCriteria: RubricCriterion[] = [
                {
                    id: 'c1',
                    title: '',
                    description: '',
                    weight: 0,
                    levels: [{ id: 'l1', label: '', minPoints: 0, maxPoints: 0, description: '', subItems: [] }],
                },
            ];
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                entries: [],
            };
            const rubric: Pick<Rubric, 'scoringMode' | 'totalMaxPoints'> = {
                scoringMode: 'total-points',
                totalMaxPoints: 0,
            };
            const scale: GradeScale = {
                id: 's1',
                type: 'letter',
                name: 'Scale',
                ranges: [{ min: 0, max: 100, label: 'P', color: '#000' }],
            };
            const summary = calcGradeSummary(studentRubric, zeroCriteria, scale, rubric);
            expect(summary.percentage).toBe(0);
            expect(summary.configuredMaxPoints).toBe(0);
        });
    });

    describe('calcClassStats — score below the lowest range', () => {
        it('omits a score that matches no range from the distribution', () => {
            const scale: GradeScale = {
                id: 's1',
                type: 'letter',
                name: 'Scale',
                ranges: [
                    { min: 80, max: 100, label: 'High', color: '#1' },
                    { min: 0, max: 79, label: 'Low', color: '#2' },
                ],
            };
            // -5 is below every range min → matchRange returns undefined → not counted anywhere
            const stats = calcClassStats([{ modifiedPercentage: -5 } as GradeSummary], scale);
            expect(stats.distribution).toEqual([
                { label: 'High', color: '#1', count: 0 },
                { label: 'Low', color: '#2', count: 0 },
            ]);
        });
    });

    describe('calcGradeColor — percentage below the lowest range', () => {
        it('falls back to the neutral color when no range matches', () => {
            const scale: GradeScale = {
                id: 's1',
                type: 'letter',
                name: 'Scale',
                ranges: [{ min: 50, max: 100, label: 'P', color: '#0f0' }],
            };
            expect(calcGradeColor(-5, scale)).toBe('#6b7280');
            expect(calcLetterGrade(-5, scale)).toBe('—');
        });
    });

    describe('calcRawScore — unknown criterion', () => {
        it('skips entries whose criterion no longer exists', () => {
            const entry: ScoreEntry = { criterionId: 'deleted', levelId: 'l1a', checkedSubItems: [], comment: '' };
            expect(calcRawScore([entry], mockCriteria)).toBe(0);
        });
    });

    describe('criterionPercentage — missing entry', () => {
        it('returns 0 when there is no entry at all', () => {
            expect(criterionPercentage(undefined, mockCriteria[0])).toBe(0);
        });
    });

    describe('calcWeightedScore — missing entry for a criterion', () => {
        it('contributes 0 for a criterion with no matching entry', () => {
            const criteria: RubricCriterion[] = [
                {
                    id: 'c1',
                    title: '',
                    description: '',
                    weight: 50,
                    levels: [{ id: 'l1', label: '', minPoints: 0, maxPoints: 10, description: '', subItems: [] }],
                },
                {
                    id: 'c2',
                    title: '',
                    description: '',
                    weight: 50,
                    levels: [{ id: 'l1', label: '', minPoints: 0, maxPoints: 10, description: '', subItems: [] }],
                },
            ];
            const entries: ScoreEntry[] = [
                { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', selectedPoints: 10 },
            ];
            // c1 = 100% * 50; c2 = 0% * 50 → 50%
            expect(calcWeightedScore(entries, criteria)).toBe(50);
        });
    });

    describe('calcGradeSummary — points modifier (#674)', () => {
        const criteria: RubricCriterion[] = [100, 100].map((max, i) => ({
            id: `c${i}`,
            title: `C${i}`,
            description: '',
            weight: 50,
            levels: [{ id: `l${i}`, label: 'Top', minPoints: 90, maxPoints: max, description: '', subItems: [] }],
        }));
        const sr = (modifier?: StudentRubric['globalModifier']): StudentRubric => ({
            id: 'sr',
            rubricId: 'r',
            studentId: 's',
            entries: criteria.map((c) => ({
                criterionId: c.id,
                levelId: null,
                overridePoints: 90,
                checkedSubItems: [],
                comment: '',
            })),
            overallComment: '',
            isPeerReview: false,
            globalModifier: modifier,
        });

        it('reconciles footer points and percentage on a 200-point rubric', () => {
            const s = calcGradeSummary(sr({ type: 'points', value: 10, reason: '' }), criteria, null, {
                scoringMode: 'total-points',
                totalMaxPoints: 200,
            });
            expect(s.rawScore).toBe(180);
            expect(s.modifiedPoints).toBe(190);
            expect(s.modifiedPercentage).toBeCloseTo(95);
            expect((s.modifiedPoints / s.configuredMaxPoints) * 100).toBeCloseTo(s.modifiedPercentage);
        });

        it('uses the calculated max in weighted mode and leaves points alone for percentage modifiers', () => {
            const pts = calcGradeSummary(sr({ type: 'points', value: -20, reason: '' }), criteria, null);
            expect(pts.modifiedPercentage).toBeCloseTo(80);
            expect(pts.modifiedPoints).toBe(160);
            const pct = calcGradeSummary(sr({ type: 'percentage', value: 5, reason: '' }), criteria, null);
            expect(pct.modifiedPercentage).toBeCloseTo(95);
            expect(pct.modifiedPoints).toBe(180);
        });

        it('moves points and percentage by the same share of the max on an unevenly weighted rubric', () => {
            const weighted = criteria.map((c, i) => ({ ...c, weight: i === 0 ? 90 : 10 }));
            const entries = sr().entries.map((e, i) => ({ ...e, overridePoints: i === 0 ? 90 : 0 }));
            const s = calcGradeSummary({ ...sr({ type: 'points', value: 10, reason: '' }), entries }, weighted, null);
            expect(s.percentage).toBeCloseTo(81);
            expect(s.modifiedPercentage).toBeCloseTo(86);
            expect(s.modifiedPoints - s.rawScore).toBe(10);
            expect(((s.modifiedPoints - s.rawScore) / s.configuredMaxPoints) * 100).toBeCloseTo(
                s.modifiedPercentage - s.percentage
            );
        });

        it('clamps modified points to 0…max', () => {
            expect(calcGradeSummary(sr({ type: 'points', value: 50, reason: '' }), criteria, null).modifiedPoints).toBe(
                200
            );
            expect(
                calcGradeSummary(sr({ type: 'points', value: -500, reason: '' }), criteria, null).modifiedPoints
            ).toBe(0);
        });
    });

    describe('calcGradeSummary — ungraded entry and null scale', () => {
        const scale: GradeScale = {
            id: 's1',
            type: 'letter',
            name: 'Scale',
            ranges: [{ min: 0, max: 100, label: 'P', color: '#000' }],
        };

        it('does not count an entry with no level, override, or single-point outcome as graded', () => {
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                entries: [{ criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '' }],
            };
            const summary = calcGradeSummary(studentRubric, mockCriteria, scale);
            expect(summary.gradedCount).toBe(0);
        });

        it('returns placeholder letter grade and neutral color when no scale is given', () => {
            const studentRubric: StudentRubric = {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 'stu1',
                isPeerReview: false,
                overallComment: '',
                entries: [{ criterionId: 'c1', levelId: 'l1a', checkedSubItems: [], comment: '', selectedPoints: 5 }],
            };
            const summary = calcGradeSummary(studentRubric, mockCriteria, null);
            expect(summary.letterGrade).toBe('—');
            expect(summary.gradeColor).toBe('#6b7280');
        });
    });

    describe('robustness against out-of-range data (#651)', () => {
        const tenPoint: RubricCriterion = {
            id: 'c1',
            title: 'Ten',
            description: '',
            weight: 1,
            levels: [
                { id: 'lo', label: 'Low', minPoints: 0, maxPoints: 4, description: '', subItems: [] },
                { id: 'hi', label: 'High', minPoints: 5, maxPoints: 10, description: '', subItems: [] },
            ],
        };
        const entry = (patch: Partial<ScoreEntry>): ScoreEntry => ({
            criterionId: 'c1',
            levelId: null,
            checkedSubItems: [],
            comment: '',
            ...patch,
        });

        it('clamps override points to [0, criterion max]', () => {
            expect(calcEntryPoints(entry({ overridePoints: 25 }), tenPoint)).toBe(10);
            expect(calcEntryPoints(entry({ overridePoints: -5 }), tenPoint)).toBe(0);
            expect(calcEntryPoints(entry({ overridePoints: NaN }), tenPoint)).toBe(0);
        });

        it('leaves overrides on criteria without point levels uncapped above 0', () => {
            const freePoints: RubricCriterion = { ...tenPoint, levels: [] };
            expect(calcEntryPoints(entry({ overridePoints: 20 }), freePoints)).toBe(20);
            expect(calcEntryPoints(entry({ overridePoints: -5 }), freePoints)).toBe(0);
        });

        it('treats NaN and negative weights as 0', () => {
            expect(effectiveWeight({ ...tenPoint, weight: NaN })).toBe(0);
            expect(effectiveWeight({ ...tenPoint, weight: -3 })).toBe(0);
            const other: RubricCriterion = { ...tenPoint, id: 'c2', weight: 1 };
            const entries = [
                entry({ levelId: 'hi', selectedPoints: 10 }),
                { ...entry({ levelId: 'lo', selectedPoints: 0 }), criterionId: 'c2' },
            ];
            expect(calcWeightedScore(entries, [{ ...tenPoint, weight: -1 }, other])).toBe(0);
            const score = calcWeightedScore(entries, [{ ...tenPoint, weight: NaN }, other]);
            expect(Number.isNaN(score)).toBe(false);
        });

        it('clamps the total-points percentage when totalMaxPoints is below the raw maximum', () => {
            const sr: StudentRubric = {
                id: 'sr',
                rubricId: 'r',
                studentId: 's',
                isPeerReview: false,
                overallComment: '',
                entries: [entry({ levelId: 'hi', selectedPoints: 10 })],
            };
            const summary = calcGradeSummary(sr, [tenPoint], null, { scoringMode: 'total-points', totalMaxPoints: 5 });
            expect(summary.percentage).toBe(100);
        });

        it('does not count an entry with an undefined levelId as graded', () => {
            const legacy = { criterionId: 'c1', checkedSubItems: [], comment: '' } as unknown as ScoreEntry;
            const sr: StudentRubric = {
                id: 'sr',
                rubricId: 'r',
                studentId: 's',
                isPeerReview: false,
                overallComment: '',
                entries: [legacy],
            };
            expect(calcGradeSummary(sr, [tenPoint], null).gradedCount).toBe(0);
            expect(
                calcGradeSummary({ ...sr, entries: [entry({ overridePoints: 0 })] }, [tenPoint], null).gradedCount
            ).toBe(1);
        });
    });
});
