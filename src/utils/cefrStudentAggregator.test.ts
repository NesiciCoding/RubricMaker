import { describe, it, expect } from 'vitest';
import {
    getCefrStudentOverview,
    highestLevelForSkill,
    skillLevelStatus,
    overallLevelStatus,
    overallLevel,
    modeSkillLevel,
    aggregateCefrProgress,
} from './cefrStudentAggregator';
import type { CefrCellData } from './cefrStudentAggregator';
import type { Rubric, StudentRubric, SelfAssessment, DocumentAnalysisResult, Test, StudentTest } from '../types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeRubric(overrides: Partial<Rubric> = {}): Rubric {
    return {
        id: 'r1',
        name: 'Test Rubric',
        subject: 'English',
        description: '',
        gradeScaleId: 'gs1',
        format: {} as Rubric['format'],
        attachmentIds: [],
        createdAt: '',
        updatedAt: '',
        totalMaxPoints: 100,
        scoringMode: 'weighted-percentage',
        criteria: [
            {
                id: 'c1',
                title: 'Writing Quality',
                description: '',
                weight: 100,
                levels: [
                    { id: 'l1', label: 'Good', minPoints: 80, maxPoints: 100, description: '', subItems: [] },
                    { id: 'l2', label: 'Poor', minPoints: 0, maxPoints: 50, description: '', subItems: [] },
                ],
            },
        ],
        ...overrides,
    };
}

function makeSr(overrides: Partial<StudentRubric> = {}): StudentRubric {
    return {
        id: 'sr1',
        rubricId: 'r1',
        studentId: 's1',
        overallComment: '',
        gradedAt: '2024-01-15',
        isPeerReview: false,
        entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 85, checkedSubItems: [], comment: '' }],
        ...overrides,
    };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('getCefrStudentOverview', () => {
    it('returns zero stats and empty collections when inputs are empty', () => {
        const result = getCefrStudentOverview('s1', [], [], []);
        expect(result.cells).toHaveLength(0);
        expect(result.cellMap.size).toBe(0);
        expect(result.standardSets).toHaveLength(0);
        expect(result.skillsWithRubricData).toBe(0);
        expect(result.overallConfidenceRate).toBe(0);
        expect(result.standardsCovered).toBe(0);
    });

    it('produces an achieved cell when rubric score meets threshold', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 });
        const sr = makeSr(); // selectedPoints: 85 → 85% ≥ 70
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);

        expect(result.cells).toHaveLength(1);
        const cell = result.cells[0];
        expect(cell.skill).toBe('writing');
        expect(cell.level).toBe('B1');
        expect(cell.rubricCount).toBe(1);
        expect(cell.avgScore).toBeCloseTo(85, 0);
        expect(cell.rubricAchieved).toBe(true);
        expect(cell.state).toBe('achieved');
    });

    it('produces a developing cell when rubric score is below threshold', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B2', cefrSkill: 'reading', cefrAchieveThreshold: 70 });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l2', selectedPoints: 40, checkedSubItems: [], comment: '' }],
        }); // 40% < 70
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);

        const cell = result.cells[0];
        expect(cell.state).toBe('developing');
        expect(cell.rubricAchieved).toBe(false);
    });

    it('averages scores correctly across multiple rubrics for the same cell', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'A2', cefrSkill: 'listening', cefrAchieveThreshold: 70 });
        const sr1 = makeSr({
            id: 'sr1',
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 90, checkedSubItems: [], comment: '' }],
        });
        const sr2 = makeSr({
            id: 'sr2',
            entries: [{ criterionId: 'c1', levelId: 'l2', selectedPoints: 50, checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr1, sr2], [rubric], []);

        expect(result.cells).toHaveLength(1);
        // avgScore ≈ average of the two modifiedPercentages
        expect(result.cells[0].rubricCount).toBe(2);
        expect(result.cells[0].avgScore).toBeGreaterThan(0);
    });

    it('populates self-assessment confidence from ratings', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [
                { descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: true },
                { descriptorId: 'w-b1-2', level: 'B1', skill: 'writing', confident: false },
            ],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);

        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.totalDescriptors).toBe(2);
        expect(cell!.confidentCount).toBe(1);
        expect(cell!.confidenceRate).toBeCloseTo(50, 0);
        expect(cell!.state).toBe('not-started');
    });

    it('combines rubric achievement and self-assessment in the same cell', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 });
        const sr = makeSr();
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [{ descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: true }],
        };
        const result = getCefrStudentOverview('s1', [sr], [rubric], [sa]);

        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.rubricCount).toBe(1);
        expect(cell!.rubricAchieved).toBe(true);
        expect(cell!.totalDescriptors).toBe(1);
        expect(cell!.confidentCount).toBe(1);
        expect(cell!.state).toBe('achieved');
    });

    it('skips rubric gracefully when snapshot is missing and live rubric not found', () => {
        const sr = makeSr({ rubricId: 'missing-rubric' });
        const result = getCefrStudentOverview('s1', [sr], [], []);
        expect(result.cells).toHaveLength(0);
    });

    it('defaults cefrSkill to writing when rubric has cefrTargetLevel but no cefrSkill', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'A1', cefrSkill: undefined });
        const sr = makeSr();
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);

        expect(result.cells).toHaveLength(1);
        expect(result.cells[0].skill).toBe('writing');
        expect(result.cells[0].level).toBe('A1');
    });

    it('groups standards by standardSetTitle', () => {
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandards: [
                        {
                            guid: 'std1',
                            description: 'Read closely',
                            standardSetTitle: 'CCSS',
                            jurisdictionTitle: 'US',
                        },
                        {
                            guid: 'std2',
                            description: 'Cite evidence',
                            standardSetTitle: 'NGSS',
                            jurisdictionTitle: 'US',
                        },
                    ],
                    levels: [{ id: 'l1', label: 'Good', minPoints: 80, maxPoints: 100, description: '', subItems: [] }],
                },
            ],
        });
        const sr = makeSr();
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);

        expect(result.standardSets).toHaveLength(2);
        const titles = result.standardSets.map((g) => g.setTitle).sort();
        expect(titles).toEqual(['CCSS', 'NGSS']);
        expect(result.standardsCovered).toBe(2);
    });

    it('deduplicates descriptors across multiple self-assessments (last-write wins)', () => {
        const sa1: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-01',
            ratings: [{ descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: false }],
        };
        const sa2: SelfAssessment = {
            id: 'sa2',
            rubricId: 'r2',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [{ descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: true }],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa1, sa2]);

        const cell = result.cellMap.get('writing__B1')!;
        expect(cell.totalDescriptors).toBe(1);
        expect(cell.confidentCount).toBe(1); // last-write (sa2) wins
    });

    it('does not crash when max points are zero (division-by-zero guard)', () => {
        const rubric = makeRubric({
            cefrTargetLevel: 'C1',
            cefrSkill: 'reading',
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandards: [
                        { guid: 'std-zero', description: 'zero', standardSetTitle: 'Test', jurisdictionTitle: 'X' },
                    ],
                    levels: [{ id: 'l1', label: 'L1', minPoints: 0, maxPoints: 0, description: '', subItems: [] }],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 0, checkedSubItems: [], comment: '' }],
        });
        expect(() => getCefrStudentOverview('s1', [sr], [rubric], [])).not.toThrow();
    });

    it('marks a cell as directly achieved when the selected level carries a cefrLevel tag', () => {
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'Reading',
                    description: '',
                    weight: 100,
                    cefrSkill: 'reading',
                    levels: [
                        {
                            id: 'l1',
                            label: 'Strong',
                            minPoints: 80,
                            maxPoints: 100,
                            description: '',
                            subItems: [],
                            cefrLevel: 'B1',
                        },
                        { id: 'l2', label: 'Weak', minPoints: 0, maxPoints: 50, description: '', subItems: [] },
                    ],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 85, checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);

        const cell = result.cellMap.get('reading__B1')!;
        expect(cell).toBeDefined();
        expect(cell.rubricAchieved).toBe(true);
        expect(cell.state).toBe('achieved');
    });

    it('falls back to rubric.cefrSkill, then "writing", for cefrLevel-tagged cells without a criterion cefrSkill', () => {
        const rubric = makeRubric({
            cefrSkill: 'listening',
            criteria: [
                {
                    id: 'c1',
                    title: 'Listening',
                    description: '',
                    weight: 100,
                    levels: [
                        {
                            id: 'l1',
                            label: 'Strong',
                            minPoints: 80,
                            maxPoints: 100,
                            description: '',
                            subItems: [],
                            cefrLevel: 'A2',
                        },
                    ],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 85, checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        expect(result.cellMap.get('listening__A2')?.rubricAchieved).toBe(true);

        const rubricNoSkill = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'Untagged',
                    description: '',
                    weight: 100,
                    levels: [
                        {
                            id: 'l1',
                            label: 'Strong',
                            minPoints: 80,
                            maxPoints: 100,
                            description: '',
                            subItems: [],
                            cefrLevel: 'A2',
                        },
                    ],
                },
            ],
        });
        const result2 = getCefrStudentOverview('s1', [makeSr()], [rubricNoSkill], []);
        expect(result2.cellMap.get('writing__A2')?.rubricAchieved).toBe(true);
    });

    it('skips per-criterion CEFR tagging when entry has no levelId, references a missing criterion, or the level has no cefrLevel', () => {
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'Writing Quality',
                    description: '',
                    weight: 50,
                    levels: [
                        { id: 'l1', label: 'Untagged', minPoints: 80, maxPoints: 100, description: '', subItems: [] },
                    ],
                },
                {
                    id: 'c2',
                    title: 'Other',
                    description: '',
                    weight: 50,
                    levels: [{ id: 'l3', label: 'L3', minPoints: 0, maxPoints: 50, description: '', subItems: [] }],
                },
            ],
        });
        const sr = makeSr({
            entries: [
                { criterionId: 'c1', levelId: '', selectedPoints: 85, checkedSubItems: [], comment: '' },
                {
                    criterionId: 'missing-criterion',
                    levelId: 'l1',
                    selectedPoints: 85,
                    checkedSubItems: [],
                    comment: '',
                },
                { criterionId: 'c1', levelId: 'l1', selectedPoints: 85, checkedSubItems: [], comment: '' },
            ],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        // None of the entries reference a cefrLevel-tagged level, so no CEFR cells are created
        expect(result.cellMap.size).toBe(0);
    });

    it('reports graded work that maps to no CEFR cell through gradedRubricCount', () => {
        // A graded rubric whose criteria carry no CEFR tag: the empty state must not tell the student
        // they have no graded work when they plainly do.
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'Untagged',
                    description: '',
                    weight: 100,
                    levels: [{ id: 'l1', label: 'L1', minPoints: 0, maxPoints: 100, description: '', subItems: [] }],
                },
            ],
        });
        const result = getCefrStudentOverview('s1', [makeSr()], [rubric], []);
        expect(result.skillsWithRubricData).toBe(0);
        expect(result.gradedRubricCount).toBe(1);
    });

    it('aggregates standards via overridePoints across multiple linked standards', () => {
        const std1: import('../types').LinkedStandard = {
            guid: 'std1',
            description: 'Std 1',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const std2: import('../types').LinkedStandard = {
            guid: 'std2',
            description: 'Std 2',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std1,
                    linkedStandards: [std2],
                    levels: [
                        { id: 'l1', label: 'A', minPoints: 0, maxPoints: 80, description: '', subItems: [] },
                        { id: 'l2', label: 'B', minPoints: 0, maxPoints: 100, description: '', subItems: [] },
                    ],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', overridePoints: 60, checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);

        expect(result.standardsCovered).toBe(2);
        const set = result.standardSets.find((g) => g.setTitle === 'CCSS')!;
        expect(set.standards).toHaveLength(2);
        for (const s of set.standards) {
            // overridePoints (60) earned against the max of the criterion's level points (100)
            expect(s.avgScore).toBe(60);
        }
    });

    it('aggregates standards via sub-item scores, splitting between sub-item-linked and criterion-linked standards', () => {
        const stdSub: import('../types').LinkedStandard = {
            guid: 'std-sub',
            description: 'Sub-item standard',
            standardSetTitle: 'NGSS',
            jurisdictionTitle: 'US',
        };
        const stdCriterion: import('../types').LinkedStandard = {
            guid: 'std-criterion',
            description: 'Criterion standard',
            standardSetTitle: 'NGSS',
            jurisdictionTitle: 'US',
        };
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: stdCriterion,
                    levels: [
                        {
                            id: 'l1',
                            label: 'A',
                            minPoints: 0,
                            maxPoints: 100,
                            description: '',
                            subItems: [
                                { id: 'si1', label: 'Sub 1', points: 10, maxPoints: 10, linkedStandards: [stdSub] },
                                { id: 'si2', label: 'Sub 2', points: 5, maxPoints: 5 },
                            ],
                        },
                    ],
                },
            ],
        });
        const sr = makeSr({
            entries: [
                {
                    criterionId: 'c1',
                    levelId: 'l1',
                    checkedSubItems: ['si2'],
                    subItemScores: { si1: 8 },
                    comment: '',
                },
            ],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);

        const set = result.standardSets.find((g) => g.setTitle === 'NGSS')!;
        const sub = set.standards.find((s) => s.guid === 'std-sub')!;
        const criterionLinked = set.standards.find((s) => s.guid === 'std-criterion')!;
        // si1 uses the explicit subItemScore (8/10 = 80%); si2 falls back to checked points (5/5 = 100%) on the criterion-linked standard
        expect(sub.avgScore).toBe(80);
        expect(criterionLinked.avgScore).toBe(100);
    });

    it('gives zero points for unchecked sub-items without explicit scores', () => {
        const std: import('../types').LinkedStandard = {
            guid: 'std-unchecked',
            description: 'Unchecked',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std,
                    levels: [
                        {
                            id: 'l1',
                            label: 'A',
                            minPoints: 0,
                            maxPoints: 10,
                            description: '',
                            subItems: [{ id: 'si1', label: 'Sub 1', points: 10, maxPoints: 10 }],
                        },
                    ],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        const set = result.standardSets.find((g) => g.setTitle === 'CCSS')!;
        expect(set.standards[0].avgScore).toBe(0);
    });

    it('aggregates standards from selectedLevel points when the level has no sub-items', () => {
        const std: import('../types').LinkedStandard = {
            guid: 'std-level',
            description: 'Level standard',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std,
                    levels: [{ id: 'l1', label: 'A', minPoints: 40, maxPoints: 100, description: '', subItems: [] }],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 90, checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        const set = result.standardSets.find((g) => g.setTitle === 'CCSS')!;
        expect(set.standards[0].avgScore).toBe(90);
    });

    it('falls back to selectedLevel.minPoints when entry has no selectedPoints', () => {
        const std: import('../types').LinkedStandard = {
            guid: 'std-min',
            description: 'Min points standard',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std,
                    levels: [{ id: 'l1', label: 'A', minPoints: 40, maxPoints: 100, description: '', subItems: [] }],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        const set = result.standardSets.find((g) => g.setTitle === 'CCSS')!;
        // earned falls back to selectedLevel.minPoints (40) over a max of 100
        expect(set.standards[0].avgScore).toBe(40);
    });

    it('does not aggregate standards when the entry references no level and has no override points', () => {
        const std: import('../types').LinkedStandard = {
            guid: 'std-none',
            description: 'No level',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std,
                    levels: [{ id: 'l1', label: 'A', minPoints: 40, maxPoints: 100, description: '', subItems: [] }],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'unknown-level', checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        expect(result.standardsCovered).toBe(0);
    });

    it('cellMap provides O(1) lookup for any skill+level key', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [{ descriptorId: 'r-a1-1', level: 'A1', skill: 'reading', confident: true }],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);
        expect(result.cellMap.get('reading__A1')).toBeDefined();
        expect(result.cellMap.get('writing__B2')).toBeUndefined();
    });
});

// ─── Text profiling integration (Step 2b) ────────────────────────────────────

function makeAnalysisResult(overrides: Partial<DocumentAnalysisResult> = {}): DocumentAnalysisResult {
    return {
        id: 'ar1',
        studentId: 's1',
        rubricId: 'r1',
        attachmentId: 'att1',
        extractedText: 'She has written an excellent essay about the environment and its consequences.',
        analyzedAt: '2024-01-15',
        detectedItems: [],
        grammarErrors: [],
        grammarCheckerUsed: 'none',
        // Levels are precomputed at analysis time (DocumentAnalysisPanel) and stored on the record;
        // the aggregator reads these rather than re-running the NLP profilers.
        vocabEstimatedLevel: 'B1',
        grammarEstimatedLevel: 'B1',
        ...overrides,
    };
}

describe('getCefrStudentOverview — text profiling from analysisResults', () => {
    it('populates textVocabEstimate and textGrammarEstimate when analysisResult matches', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 });
        const sr = makeSr();
        const ar = makeAnalysisResult();

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [ar]);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.textVocabEstimate).toBeDefined();
        expect(cell!.textGrammarEstimate).toBeDefined();
    });

    it('sets no text estimates when analysisResults is undefined', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const sr = makeSr();

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], undefined);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.textVocabEstimate).toBeUndefined();
        expect(cell!.textGrammarEstimate).toBeUndefined();
    });

    it('sets no text estimates when analysisResults is empty', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const sr = makeSr();

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], []);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.textVocabEstimate).toBeUndefined();
        expect(cell!.textGrammarEstimate).toBeUndefined();
    });

    it('ignores analysisResult belonging to a different student', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const sr = makeSr();
        const ar = makeAnalysisResult({ studentId: 'other-student' });

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [ar]);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.textVocabEstimate).toBeUndefined();
        expect(cell!.textGrammarEstimate).toBeUndefined();
    });

    it('ignores analysisResult with no precomputed estimate (e.g. analysed before the fields existed)', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const sr = makeSr();
        const ar = makeAnalysisResult({ vocabEstimatedLevel: undefined, grammarEstimatedLevel: undefined });

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [ar]);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.textVocabEstimate).toBeUndefined();
        expect(cell!.textGrammarEstimate).toBeUndefined();
    });

    it('ignores analysisResult when there is no matching graded StudentRubric', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const sr = makeSr();
        // analysisResult refers to a different rubricId than the graded sr
        const ar = makeAnalysisResult({ rubricId: 'different-rubric' });

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [ar]);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        // No text estimates because the rubricId didn't match
        expect(cell!.textVocabEstimate).toBeUndefined();
        expect(cell!.textGrammarEstimate).toBeUndefined();
    });

    it('ignores analysisResult when matched rubric has no cefrTargetLevel', () => {
        // Rubric has no cefrTargetLevel — should not produce a text estimate
        const rubric = makeRubric({ cefrTargetLevel: undefined, cefrSkill: undefined });
        const sr = makeSr();
        const ar = makeAnalysisResult();

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [ar]);
        // No CEFR cell is created because rubric has no cefrTargetLevel
        expect(result.cells).toHaveLength(0);
    });

    it('uses the highest vocab AND grammar level across multiple analyses for the same cell', () => {
        const rubric = makeRubric({ id: 'r1', cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 });
        const sr1 = makeSr({ id: 'sr1', rubricId: 'r1' });
        const sr2 = makeSr({ id: 'sr2', rubricId: 'r2' });
        const rubric2 = makeRubric({ id: 'r2', cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 });

        // The two analyses estimate low/high differently for vocab and for grammar — the cell should
        // keep the higher of each independently (the max is taken per skill, not per analysis).
        const ar1 = makeAnalysisResult({
            id: 'ar1',
            rubricId: 'r1',
            vocabEstimatedLevel: 'A1',
            grammarEstimatedLevel: 'B2',
        });
        const ar2 = makeAnalysisResult({
            id: 'ar2',
            rubricId: 'r2',
            vocabEstimatedLevel: 'C1',
            grammarEstimatedLevel: 'A2',
        });

        const result = getCefrStudentOverview('s1', [sr1, sr2], [rubric, rubric2], [], [ar1, ar2]);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        expect(cell!.textVocabEstimate).toBe('C1');
        expect(cell!.textGrammarEstimate).toBe('B2');
    });

    it('textVocabEstimate is a valid CefrLevel', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const sr = makeSr();
        const ar = makeAnalysisResult({
            extractedText:
                'Students should understand the consequences of their actions and the implications for society.',
        });

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [ar]);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        const validLevels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
        if (cell!.textVocabEstimate !== undefined) {
            expect(validLevels).toContain(cell!.textVocabEstimate);
        }
        if (cell!.textGrammarEstimate !== undefined) {
            expect(validLevels).toContain(cell!.textGrammarEstimate);
        }
    });

    it('defaults cefrSkill to writing for text estimate cell key when rubric has no cefrSkill', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'A2', cefrSkill: undefined });
        const sr = makeSr();
        const ar = makeAnalysisResult({ extractedText: 'I like apples and bananas very much.' });

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [ar]);
        // Cell key should be writing__A2 (default skill)
        const cell = result.cellMap.get('writing__A2');
        expect(cell).toBeDefined();
        // Whether textVocabEstimate is set depends on vocabulary matching — just assert no crash
        expect(cell!.skill).toBe('writing');
    });
});

// ─── Additional edge-case and regression tests ────────────────────────────────

describe('getCefrStudentOverview — summary statistics', () => {
    it('overallConfidenceRate is 100 when all descriptors are confident', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [
                { descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: true },
                { descriptorId: 'w-b1-2', level: 'B1', skill: 'writing', confident: true },
                { descriptorId: 'w-b1-3', level: 'B1', skill: 'writing', confident: true },
            ],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);
        expect(result.overallConfidenceRate).toBeCloseTo(100, 0);
    });

    it('overallConfidenceRate is 0 when no descriptors are confident', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [
                { descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: false },
                { descriptorId: 'w-b1-2', level: 'B1', skill: 'writing', confident: false },
            ],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);
        expect(result.overallConfidenceRate).toBeCloseTo(0, 0);
    });

    it('skillsWithRubricData counts cells that have rubric data across different skills', () => {
        const rubricWriting = makeRubric({ id: 'r1', cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const rubricReading = makeRubric({ id: 'r2', cefrTargetLevel: 'B1', cefrSkill: 'reading' });
        const srWriting = makeSr({ id: 'sr1', rubricId: 'r1' });
        const srReading = makeSr({ id: 'sr2', rubricId: 'r2' });

        const result = getCefrStudentOverview('s1', [srWriting, srReading], [rubricWriting, rubricReading], []);
        expect(result.skillsWithRubricData).toBe(2);
    });

    it('skillsWithRubricData is 0 when there are only self-assessments', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [{ descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: true }],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);
        expect(result.skillsWithRubricData).toBe(0);
    });

    it('standardsCovered is 0 when criteria have no linked standards', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const sr = makeSr();
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        expect(result.standardsCovered).toBe(0);
    });

    it('filters out StudentRubric entries for other students', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const srOther = makeSr({ studentId: 'other-student' });
        const result = getCefrStudentOverview('s1', [srOther], [rubric], []);
        expect(result.cells).toHaveLength(0);
    });

    it('filters out self-assessments for other students', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 'other-student',
            submittedAt: '2024-01-10',
            ratings: [{ descriptorId: 'w-b1-1', level: 'B1', skill: 'writing', confident: true }],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);
        expect(result.cells).toHaveLength(0);
    });

    it('uses rubricSnapshot over live rubric lookup when snapshot is present', () => {
        const liveRubric = makeRubric({ id: 'r1', cefrTargetLevel: 'B1', cefrSkill: 'writing' });
        const snapshotRubric = makeRubric({ id: 'r1', cefrTargetLevel: 'C1', cefrSkill: 'reading' });
        // sr has a snapshot that differs from the live rubric
        const sr = makeSr({ rubricSnapshot: snapshotRubric });

        const result = getCefrStudentOverview('s1', [sr], [liveRubric], []);
        // Should use snapshot (C1/reading), not live rubric (B1/writing)
        expect(result.cellMap.get('reading__C1')).toBeDefined();
        expect(result.cellMap.get('writing__B1')).toBeUndefined();
    });

    it('default threshold is 70 when rubric cefrAchieveThreshold is not set', () => {
        // Use a level with minPoints:0 so selectedPoints:65 is not clamped up — yields 65% score
        const rubric = makeRubric({
            cefrTargetLevel: 'B1',
            cefrSkill: 'writing',
            cefrAchieveThreshold: undefined,
            criteria: [
                {
                    id: 'c1',
                    title: 'Writing Quality',
                    description: '',
                    weight: 100,
                    levels: [
                        { id: 'l1', label: 'Partial', minPoints: 0, maxPoints: 100, description: '', subItems: [] },
                    ],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 65, checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        const cell = result.cellMap.get('writing__B1');
        expect(cell).toBeDefined();
        // 65% < 70 (default threshold) → developing
        expect(cell!.state).toBe('developing');
        expect(cell!.threshold).toBe(70);
    });

    it('cell state is not-started when only self-assessment data exists (no rubric)', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [{ descriptorId: 'r-a2-1', level: 'A2', skill: 'reading', confident: true }],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);
        const cell = result.cellMap.get('reading__A2');
        expect(cell).toBeDefined();
        expect(cell!.state).toBe('not-started');
        expect(cell!.rubricCount).toBe(0);
    });
});

function makeCell(overrides: Partial<CefrCellData> = {}): CefrCellData {
    return {
        skill: 'reading',
        level: 'A2',
        rubricCount: 1,
        avgScore: 80,
        threshold: 70,
        rubricAchieved: true,
        evidence: [],
        totalDescriptors: 0,
        confidentCount: 0,
        confidenceRate: 0,
        state: 'achieved',
        descriptors: [],
        ...overrides,
    };
}

describe('highestLevelForSkill', () => {
    it('ignores cells for other skills and cells with no data', () => {
        const cells = [
            makeCell({ skill: 'writing', level: 'C1' }),
            makeCell({ skill: 'reading', level: 'A1', rubricCount: 0, totalDescriptors: 0 }),
        ];
        expect(highestLevelForSkill(cells, 'reading')).toBeNull();
    });

    it('prefers achieved cells over developing cells for the same skill', () => {
        const cells = [
            makeCell({ skill: 'reading', level: 'B2', state: 'developing' }),
            makeCell({ skill: 'reading', level: 'A2', state: 'achieved' }),
        ];
        // A2 is achieved (weaker but confirmed); B2 is only developing (unconfirmed) — achieved wins.
        expect(highestLevelForSkill(cells, 'reading')).toBe('A2');
    });

    it('picks the highest level among achieved cells when several are achieved', () => {
        const cells = [
            makeCell({ skill: 'reading', level: 'A1', state: 'achieved' }),
            makeCell({ skill: 'reading', level: 'B1', state: 'achieved' }),
        ];
        expect(highestLevelForSkill(cells, 'reading')).toBe('B1');
    });

    it('returns null when nothing is achieved — an attempted level is not an achieved one (#691)', () => {
        const cells = [
            makeCell({ skill: 'reading', level: 'A2', state: 'developing' }),
            makeCell({ skill: 'reading', level: 'B1', state: 'developing' }),
        ];
        expect(highestLevelForSkill(cells, 'reading')).toBeNull();
    });
});

describe('skillLevelStatus (#691)', () => {
    it('reports the highest achieved level as achieved', () => {
        const cells = [
            makeCell({ skill: 'writing', level: 'A2', state: 'achieved' }),
            makeCell({ skill: 'writing', level: 'B1', state: 'developing' }),
        ];
        expect(skillLevelStatus(cells, 'writing')).toEqual({ level: 'A2', achieved: true });
    });

    it('reports the highest attempted level as working-toward when nothing is achieved', () => {
        const cells = [
            makeCell({ skill: 'writing', level: 'A2', state: 'developing' }),
            makeCell({ skill: 'writing', level: 'B1', state: 'not-started' }),
        ];
        expect(skillLevelStatus(cells, 'writing')).toEqual({ level: 'B1', achieved: false });
    });

    it('returns null without data', () => {
        expect(skillLevelStatus([], 'writing')).toBeNull();
    });
});

describe('overallLevelStatus (#691)', () => {
    it('is achieved at the weakest skill when every skill with data has an achieved level', () => {
        const cells = [
            makeCell({ skill: 'reading', level: 'B2', state: 'achieved' }),
            makeCell({ skill: 'writing', level: 'A2', state: 'achieved' }),
        ];
        expect(overallLevelStatus(cells, ['reading', 'writing'])).toEqual({ level: 'A2', achieved: true });
    });

    it('is only working toward a level when a skill has nothing achieved', () => {
        const cells = [
            makeCell({ skill: 'reading', level: 'B2', state: 'achieved' }),
            makeCell({ skill: 'writing', level: 'B1', state: 'developing' }),
        ];
        expect(overallLevelStatus(cells, ['reading', 'writing'])).toEqual({ level: 'B1', achieved: false });
        expect(overallLevel(cells, ['reading', 'writing'])).toBeNull();
    });
});

describe('modeSkillLevel', () => {
    it('returns null for empty input', () => {
        expect(modeSkillLevel([], 'reading')).toBeNull();
    });

    it('returns null when no student has data for the skill', () => {
        const cellsList = [[makeCell({ skill: 'reading', rubricCount: 0, totalDescriptors: 0 })]];
        expect(modeSkillLevel(cellsList, 'reading')).toBeNull();
    });

    it('returns the most common highest level across students', () => {
        const cellsList = [
            [makeCell({ skill: 'reading', level: 'B1', state: 'achieved' })],
            [makeCell({ skill: 'reading', level: 'B1', state: 'achieved' })],
            [makeCell({ skill: 'reading', level: 'A2', state: 'achieved' })],
        ];
        expect(modeSkillLevel(cellsList, 'reading')).toBe('B1');
    });

    it('breaks ties toward the higher CEFR level', () => {
        const cellsList = [
            [makeCell({ skill: 'reading', level: 'A2', state: 'achieved' })],
            [makeCell({ skill: 'reading', level: 'B1', state: 'achieved' })],
        ];
        // 1 each — tie resolves to the higher level.
        expect(modeSkillLevel(cellsList, 'reading')).toBe('B1');
    });
});

describe('overallLevel', () => {
    it('returns null when no skill has any data', () => {
        expect(overallLevel([], ['reading', 'writing'])).toBeNull();
    });

    it('reduces to the weakest per-skill level, not the average or strongest', () => {
        const cells = [
            makeCell({ skill: 'reading', level: 'C1', state: 'achieved' }),
            makeCell({ skill: 'writing', level: 'A2', state: 'achieved' }),
        ];
        expect(overallLevel(cells, ['reading', 'writing'])).toBe('A2');
    });

    it('ignores skills with no data rather than treating them as zero', () => {
        const cells = [makeCell({ skill: 'reading', level: 'B1', state: 'achieved' })];
        // 'listening' has no cells at all — should not drag the result down.
        expect(overallLevel(cells, ['reading', 'listening'])).toBe('B1');
    });
});

describe('getCefrStudentOverview — trackYearProgress', () => {
    it('is omitted entirely when no schoolYear is passed', () => {
        const result = getCefrStudentOverview('s1', [], [], []);
        expect(result.trackYearProgress).toBeUndefined();
    });

    it('reports no-data status when the year has no achieved level yet', () => {
        const result = getCefrStudentOverview('s1', [], [], [], undefined, 'jaar-3', 'havo');
        expect(result.trackYearProgress).toEqual({
            year: 'jaar-3',
            voTrack: 'havo',
            expectedRange: { min: 'b1', max: 'b1' },
            achievedLevel: null,
            status: 'no-data',
        });
    });

    it('reports behind when the achieved level falls under the expected range', () => {
        const rubric = makeRubric({ cefrTargetLevel: 'A2', cefrSkill: 'reading', cefrAchieveThreshold: 70 });
        const sr = makeSr(); // selectedPoints: 85 → 85% ≥ 70 → achieved at A2
        // jaar-3/havo expects B1 (see CEFR_TRACK_YEAR_TARGETS) — A2 achieved is behind that.
        const result = getCefrStudentOverview('s1', [sr], [rubric], [], undefined, 'jaar-3', 'havo');
        expect(result.trackYearProgress?.expectedRange).toEqual({ min: 'b1', max: 'b1' });
        expect(result.trackYearProgress?.achievedLevel).toBe('A2');
        expect(result.trackYearProgress?.status).toBe('behind');
    });

    it('uses the uniform track-agnostic range for years without a VO track', () => {
        const result = getCefrStudentOverview('s1', [], [], [], undefined, 'groep-8', undefined);
        expect(result.trackYearProgress?.expectedRange).toEqual({ min: 'a1', max: 'a1' });
    });
});

// ─── Test-score aggregation (Step 1b: assessment vs. practice tests) ──────────

function makeTest(overrides: Partial<Test> = {}): Test {
    return {
        id: 't1',
        name: 'Listening check',
        // calcTestMaxPoints sums question points; a test with no points is skipped entirely
        // by the aggregator (maxPoints <= 0 guard), so every test needs a non-zero baseline
        // unless a case is specifically about that guard.
        questions: [{ id: 'q0', prompt: 'Baseline question', type: 'open', points: 10 }],
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        cefrTargetLevel: 'B1',
        cefrSkill: 'listening',
        mode: 'assessment',
        ...overrides,
    };
}

function makeStudentTest(overrides: Partial<StudentTest> = {}): StudentTest {
    return {
        id: 'st1',
        testId: 't1',
        studentId: 's1',
        answers: [],
        status: 'submitted',
        startedAt: '2026-01-10T09:00:00.000Z',
        submittedAt: '2026-01-10T09:10:00.000Z',
        rawTotalPoints: 8,
        ...overrides,
    };
}

describe('getCefrStudentOverview — assessment-mode test scores', () => {
    it('feeds the graded CEFR cell using the test’s cefrTargetLevel/cefrSkill', () => {
        const test = makeTest({ questions: [{ id: 'q1', prompt: 'Q', type: 'open', points: 10 }] });
        const st = makeStudentTest({ rawTotalPoints: 8 });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        const cell = result.cellMap.get('listening__B1');
        expect(cell).toBeDefined();
        expect(cell?.rubricCount).toBe(1);
        expect(cell?.avgScore).toBe(80);
        expect(cell?.state).toBe('achieved'); // 80% >= default 70% threshold
    });

    it('honours a configurable achieve threshold for test cells', () => {
        const test = makeTest({ questions: [{ id: 'q1', prompt: 'Q', type: 'open', points: 10 }] });
        const st = makeStudentTest({ rawTotalPoints: 8 }); // 80%
        const strict = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st], 90);
        expect(strict.cellMap.get('listening__B1')?.state).not.toBe('achieved'); // 80% < 90%
        const lenient = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st], 50);
        expect(lenient.cellMap.get('listening__B1')?.state).toBe('achieved'); // 80% >= 50%
    });

    it('ignores tests with no cefrTargetLevel/cefrSkill set', () => {
        const test = makeTest({ cefrTargetLevel: undefined, cefrSkill: undefined });
        const st = makeStudentTest();
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cells).toHaveLength(0);
        expect(result.practiceCefrProgress).toHaveLength(0);
    });

    it('directly achieves a linked descriptor’s own cell when the question is answered fully correct', () => {
        const test = makeTest({
            questions: [
                {
                    id: 'q1',
                    prompt: 'Q',
                    type: 'short-answer',
                    points: 5,
                    expectedAnswer: 'Paris',
                    linkedCefrDescriptors: [
                        { descriptorId: 'd1', level: 'A2', skill: 'reading', descriptionEn: '', descriptionNl: '' },
                    ],
                },
            ],
        });
        const st = makeStudentTest({
            rawTotalPoints: 5,
            answers: [{ questionId: 'q1', response: 'Paris' }],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cellMap.get('reading__A2')?.state).toBe('achieved');
    });

    it('does not directly achieve a linked descriptor for a zero-point question, even with an answer on record', () => {
        const test = makeTest({
            questions: [
                // Non-zero filler so calcTestMaxPoints > 0 and the test isn't skipped entirely —
                // the zero-point question below is the one under test.
                { id: 'q0', prompt: 'Filler', type: 'open', points: 10 },
                {
                    id: 'q1',
                    prompt: 'Ungraded warm-up',
                    type: 'short-answer',
                    points: 0,
                    linkedCefrDescriptors: [
                        { descriptorId: 'd1', level: 'A2', skill: 'reading', descriptionEn: '', descriptionNl: '' },
                    ],
                },
            ],
        });
        const st = makeStudentTest({
            rawTotalPoints: 0,
            answers: [{ questionId: 'q1', response: 'anything' }],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cellMap.get('reading__A2')).toBeUndefined();
    });
});

describe('getCefrStudentOverview — rubric-scored test answers', () => {
    const rubric = {
        id: 'r1',
        name: 'Writing task',
        createdAt: '2026-01-01T00:00:00.000Z',
        scoringMode: 'weighted-percentage',
        totalMaxPoints: 0,
        criteria: [
            {
                id: 'c1',
                title: 'Range',
                description: '',
                weight: 100,
                cefrSkill: 'writing',
                levels: [
                    {
                        id: 'hi',
                        label: 'Strong',
                        minPoints: 4,
                        maxPoints: 4,
                        description: '',
                        subItems: [],
                        cefrLevel: 'C1',
                    },
                    { id: 'lo', label: 'Weak', minPoints: 1, maxPoints: 1, description: '', subItems: [] },
                ],
            },
        ],
    } as unknown as Rubric;
    const test = makeTest({
        questions: [{ id: 'q1', prompt: 'Write', type: 'open', points: 10, rubricId: 'r1' }],
    });
    const entry = (levelId: string) => ({ criterionId: 'c1', levelId, checkedSubItems: [], comment: '' });

    it('tags the criterion’s CEFR cell from the rubric entries on the answer', () => {
        const st = makeStudentTest({
            rawTotalPoints: 9,
            answers: [{ questionId: 'q1', response: 'text', pointsEarned: 9, rubricEntries: [entry('hi')] }],
        });
        const result = getCefrStudentOverview('s1', [], [rubric], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cellMap.get('writing__C1')?.state).toBe('achieved');
    });

    it('prefers the snapshot taken at scoring time and ignores levels without a CEFR tag', () => {
        const st = makeStudentTest({
            rawTotalPoints: 2,
            answers: [
                {
                    questionId: 'q1',
                    response: 'text',
                    pointsEarned: 2,
                    rubricEntries: [entry('lo')],
                    rubricSnapshot: rubric,
                },
            ],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cellMap.get('writing__C1')).toBeUndefined();
    });
});

describe('getCefrStudentOverview — practice-mode test scores', () => {
    it('feeds practiceCefrProgress instead of the graded cells', () => {
        const test = makeTest({ mode: 'practice' });
        const st = makeStudentTest({ rawTotalPoints: 8 });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cells).toHaveLength(0);
        expect(result.practiceCefrProgress).toEqual([
            {
                skill: 'listening',
                level: 'B1',
                attemptCount: 1,
                avgScore: 80,
                bestScore: 80,
                lastAttemptAt: st.submittedAt,
            },
        ]);
    });

    it('averages multiple attempts and tracks the best score independently', () => {
        const test = makeTest({ mode: 'practice' });
        const attempt1 = makeStudentTest({ id: 'st1', rawTotalPoints: 5, submittedAt: '2026-01-10T09:00:00.000Z' });
        const attempt2 = makeStudentTest({ id: 'st2', rawTotalPoints: 9, submittedAt: '2026-01-11T09:00:00.000Z' });
        const result = getCefrStudentOverview(
            's1',
            [],
            [],
            [],
            undefined,
            undefined,
            undefined,
            [test],
            [attempt1, attempt2]
        );
        const progress = result.practiceCefrProgress[0];
        expect(progress.attemptCount).toBe(2);
        expect(progress.avgScore).toBe(70); // (50 + 90) / 2
        expect(progress.bestScore).toBe(90);
        expect(progress.lastAttemptAt).toBe('2026-01-11T09:00:00.000Z');
    });

    it('never blends into the graded cells even when an assessment-mode test targets the same skill/level', () => {
        const assessmentTest = makeTest({ id: 't-assess', mode: 'assessment' });
        const practiceTest = makeTest({ id: 't-practice', mode: 'practice' });
        const assessmentAttempt = makeStudentTest({ id: 'st-assess', testId: 't-assess', rawTotalPoints: 10 });
        const practiceAttempt = makeStudentTest({ id: 'st-practice', testId: 't-practice', rawTotalPoints: 2 });
        const result = getCefrStudentOverview(
            's1',
            [],
            [],
            [],
            undefined,
            undefined,
            undefined,
            [assessmentTest, practiceTest],
            [assessmentAttempt, practiceAttempt]
        );
        // Graded cell reflects only the assessment attempt's score, unaffected by the low practice score.
        expect(result.cellMap.get('listening__B1')?.avgScore).toBe(100);
        expect(result.practiceCefrProgress).toEqual([
            expect.objectContaining({ skill: 'listening', level: 'B1', avgScore: 20 }),
        ]);
    });
});

describe('getCefrStudentOverview — placement-mode test scores', () => {
    function makePlacementTest(overrides: Partial<Test> = {}): Test {
        return makeTest({
            id: 't-placement',
            mode: 'placement',
            cefrTargetLevel: undefined,
            cefrSkill: undefined,
            questions: [
                {
                    id: 'q-routing',
                    prompt: 'Routing question',
                    type: 'multiple-choice',
                    points: 10,
                    sectionId: 'routing',
                    options: [
                        { id: 'right', text: 'Right', isCorrect: true },
                        { id: 'wrong', text: 'Wrong', isCorrect: false },
                    ],
                },
                {
                    id: 'q-hard',
                    prompt: 'Hard question',
                    type: 'multiple-choice',
                    points: 10,
                    sectionId: 'hard',
                    options: [
                        { id: 'right', text: 'Right', isCorrect: true },
                        { id: 'wrong', text: 'Wrong', isCorrect: false },
                    ],
                },
            ],
            sections: [
                {
                    id: 'routing',
                    title: 'Routing',
                    cefrLevel: 'A2',
                    routing: { thresholdPct: 60, passSectionId: 'hard', failSectionId: 'easy' },
                },
                { id: 'easy', title: 'Easy', cefrLevel: 'A1' },
                { id: 'hard', title: 'Hard', cefrLevel: 'B1' },
            ],
            ...overrides,
        });
    }

    it('does not feed the graded cells or practiceCefrProgress', () => {
        const test = makePlacementTest();
        const st = makeStudentTest({
            testId: 't-placement',
            sectionPath: ['routing', 'hard'],
            answers: [
                { questionId: 'q-routing', response: 'right' },
                { questionId: 'q-hard', response: 'right' },
            ],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cells).toHaveLength(0);
        expect(result.practiceCefrProgress).toHaveLength(0);
    });

    it('surfaces the most recent placement estimate', () => {
        const test = makePlacementTest();
        const st = makeStudentTest({
            testId: 't-placement',
            sectionPath: ['routing', 'hard'],
            answers: [
                { questionId: 'q-routing', response: 'right' },
                { questionId: 'q-hard', response: 'right' },
            ],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.placement).toEqual(
            expect.objectContaining({ level: 'B1', testId: 't-placement', testName: test.name })
        );
    });

    it('keeps only the most recently submitted placement result when multiple exist', () => {
        const test = makePlacementTest();
        const older = makeStudentTest({
            id: 'st-old',
            testId: 't-placement',
            sectionPath: ['routing', 'easy'],
            submittedAt: '2026-01-01T09:00:00.000Z',
            answers: [{ questionId: 'q-routing', response: 'wrong' }],
        });
        const newer = makeStudentTest({
            id: 'st-new',
            testId: 't-placement',
            sectionPath: ['routing', 'hard'],
            submittedAt: '2026-02-01T09:00:00.000Z',
            answers: [
                { questionId: 'q-routing', response: 'right' },
                { questionId: 'q-hard', response: 'right' },
            ],
        });
        const result = getCefrStudentOverview(
            's1',
            [],
            [],
            [],
            undefined,
            undefined,
            undefined,
            [test],
            [older, newer]
        );
        expect(result.placement?.level).toBe('B1');
        expect(result.placement?.assessedAt).toBe(newer.submittedAt);
    });

    it('ignores a placement test even if it accidentally carries a top-level cefrTargetLevel/cefrSkill', () => {
        const test = makePlacementTest({ cefrTargetLevel: 'B1', cefrSkill: 'listening' });
        const st = makeStudentTest({
            testId: 't-placement',
            sectionPath: ['routing', 'hard'],
            answers: [
                { questionId: 'q-routing', response: 'right' },
                { questionId: 'q-hard', response: 'right' },
            ],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cells).toHaveLength(0);
        expect(result.practiceCefrProgress).toHaveLength(0);
        expect(result.placement?.level).toBe('B1');
    });

    it('skips a placement submission that cannot produce an estimate (no routing path)', () => {
        const test = makePlacementTest();
        const st = makeStudentTest({ testId: 't-placement', sectionPath: [] });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.placement).toBeUndefined();
    });
});

// ─── Remaining branch coverage (aggregateCefrProgress + step guards) ─────────

describe('aggregateCefrProgress', () => {
    it('groups history by skill+level and averages scores and thresholds', () => {
        const result = aggregateCefrProgress([
            {
                rubric: { cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 },
                score: 80,
                dateStr: '2024-01-01',
            },
            {
                rubric: { cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 },
                score: 60,
                dateStr: '2024-02-01',
            },
            { rubric: { cefrTargetLevel: 'A2', cefrSkill: 'reading' }, score: 50 },
        ]);
        expect(result).toHaveLength(2);
        const writing = result.find((r) => r.skill === 'writing' && r.level === 'B1')!;
        expect(writing.avgScore).toBe(70);
        expect(writing.threshold).toBe(70);
        expect(writing.count).toBe(2);
        expect(writing.achieved).toBe(true);
        expect(writing.lastDate).toBe('2024-02-01');
        const reading = result.find((r) => r.skill === 'reading')!;
        expect(reading.avgScore).toBe(50);
        expect(reading.threshold).toBe(70); // default threshold
        expect(reading.achieved).toBe(false);
        expect(reading.lastDate).toBeUndefined();
    });

    it('drops entries without a cefrTargetLevel', () => {
        const result = aggregateCefrProgress([{ rubric: { cefrSkill: 'writing' }, score: 80 }]);
        expect(result).toHaveLength(0);
    });

    it('defaults the skill to writing and sorts ascending by level ordinal', () => {
        const result = aggregateCefrProgress([
            { rubric: { cefrTargetLevel: 'C1' }, score: 90 },
            { rubric: { cefrTargetLevel: 'A1' }, score: 90 },
        ]);
        expect(result.map((r) => r.level)).toEqual(['A1', 'C1']);
        expect(result.every((r) => r.skill === 'writing')).toBe(true);
    });
});

describe('getCefrStudentOverview — remaining step guards', () => {
    it('skips a test whose questions sum to zero points (maxPoints guard)', () => {
        const test = makeTest({ questions: [{ id: 'q0', prompt: 'Zero', type: 'open', points: 0 }] });
        const st = makeStudentTest();
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cells).toHaveLength(0);
        expect(result.practiceCefrProgress).toHaveLength(0);
    });

    it('ignores in-progress submissions entirely (neither graded cells nor practice)', () => {
        const test = makeTest({ mode: 'practice' });
        const st = makeStudentTest({ status: 'in_progress' });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cells).toHaveLength(0);
        expect(result.practiceCefrProgress).toHaveLength(0);
    });

    it('auto-computes raw points and falls back to startedAt when submittedAt is missing', () => {
        const test = makeTest({
            questions: [
                {
                    id: 'q1',
                    prompt: 'Q',
                    type: 'multiple-choice',
                    points: 10,
                    options: [
                        { id: 'right', text: 'Right', isCorrect: true },
                        { id: 'wrong', text: 'Wrong', isCorrect: false },
                    ],
                },
            ],
        });
        const st = makeStudentTest({
            rawTotalPoints: undefined, // no stored total → recomputed from answers
            submittedAt: undefined, // falls back to startedAt for the evidence date
            answers: [{ questionId: 'q1', response: 'right' }],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        const cell = result.cellMap.get('listening__B1')!;
        expect(cell.avgScore).toBe(100);
        expect(cell.evidence[0].gradedAt).toBe(st.startedAt);
    });

    it('skips a linked descriptor question the student did not answer', () => {
        const test = makeTest({
            questions: [
                {
                    id: 'q1',
                    prompt: 'Q',
                    type: 'open',
                    points: 10,
                    linkedCefrDescriptors: [
                        { descriptorId: 'd1', level: 'A2', skill: 'reading', descriptionEn: '', descriptionNl: '' },
                    ],
                },
            ],
        });
        const st = makeStudentTest({ answers: [] }); // no answer for q1
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cellMap.get('reading__A2')).toBeUndefined();
        // The test's own cell still gets the overall score evidence.
        expect(result.cellMap.get('listening__B1')?.rubricCount).toBe(1);
    });

    it('falls back to startedAt for practice attempt timestamps when submittedAt is missing', () => {
        const test = makeTest({ mode: 'practice' });
        const st = makeStudentTest({ submittedAt: undefined, rawTotalPoints: 8 });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.practiceCefrProgress[0].lastAttemptAt).toBe(st.startedAt);
    });

    it('falls back to the descriptor id when a self-assessment references an unknown descriptor', () => {
        const sa: SelfAssessment = {
            id: 'sa1',
            rubricId: 'r1',
            studentId: 's1',
            submittedAt: '2024-01-10',
            ratings: [{ descriptorId: 'unknown-desc-xyz', level: 'B1', skill: 'writing', confident: true }],
        };
        const result = getCefrStudentOverview('s1', [], [], [sa]);
        const cell = result.cellMap.get('writing__B1')!;
        expect(cell.descriptors[0]).toEqual({
            descriptorId: 'unknown-desc-xyz',
            descriptionEn: 'unknown-desc-xyz',
            descriptionNl: 'unknown-desc-xyz',
            confidentInSelfAssess: true,
        });
    });

    it('reports no-data when a track-based year has no track selected', () => {
        const result = getCefrStudentOverview('s1', [], [], [], undefined, 'jaar-3', undefined);
        expect(result.trackYearProgress?.expectedRange).toBeUndefined();
        expect(result.trackYearProgress?.status).toBe('no-data');
    });

    it('walks the sub-item max fallback chain (points-only, neither, maxPoints-only)', () => {
        const std: import('../types').LinkedStandard = {
            guid: 'std-chain',
            description: 'Chain standard',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const rubric = makeRubric({
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std,
                    levels: [
                        {
                            id: 'l1',
                            label: 'A',
                            minPoints: 0,
                            maxPoints: 100,
                            description: '',
                            subItems: [
                                { id: 'siA', label: 'A', points: 10 }, // maxPoints missing → points used
                                { id: 'siB', label: 'B' }, // neither → 0
                                { id: 'siC', label: 'C', maxPoints: 5 }, // points missing → maxPoints used as earned
                            ],
                        },
                    ],
                },
            ],
        });
        const sr = makeSr({
            entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: ['siA', 'siB', 'siC'], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [sr], [rubric], []);
        const set = result.standardSets.find((g) => g.setTitle === 'CCSS')!;
        expect(set.standards[0].guid).toBe('std-chain');
        // earned: 10 + 0 + 5 over max: 10 + 0 + 5 → 100%
        expect(set.standards[0].avgScore).toBe(100);
    });

    it('accumulates a shared standard across multiple graded rubrics into one entry', () => {
        const std: import('../types').LinkedStandard = {
            guid: 'std-shared',
            description: 'Shared standard',
            standardSetTitle: 'CCSS',
            jurisdictionTitle: 'US',
        };
        const rubricA = makeRubric({
            id: 'ra',
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std,
                    levels: [{ id: 'l1', label: 'A', minPoints: 0, maxPoints: 100, description: '', subItems: [] }],
                },
            ],
        });
        const rubricB = makeRubric({
            id: 'rb',
            criteria: [
                {
                    id: 'c1',
                    title: 'C1',
                    description: '',
                    weight: 100,
                    linkedStandard: std,
                    levels: [{ id: 'l1', label: 'A', minPoints: 0, maxPoints: 100, description: '', subItems: [] }],
                },
            ],
        });
        const srA = makeSr({
            id: 'srA',
            rubricId: 'ra',
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 80, checkedSubItems: [], comment: '' }],
        });
        const srB = makeSr({
            id: 'srB',
            rubricId: 'rb',
            entries: [{ criterionId: 'c1', levelId: 'l1', selectedPoints: 60, checkedSubItems: [], comment: '' }],
        });
        const result = getCefrStudentOverview('s1', [srA, srB], [rubricA, rubricB], []);
        const set = result.standardSets.find((g) => g.setTitle === 'CCSS')!;
        expect(set.standards[0]).toEqual(expect.objectContaining({ guid: 'std-shared', rubricCount: 2, avgScore: 70 }));
    });

    it('merges multiple assessment tests targeting the same skill/level into one graded cell', () => {
        const testA = makeTest({ id: 'tA' });
        const testB = makeTest({ id: 'tB' });
        const stA = makeStudentTest({ id: 'stA', testId: 'tA', rawTotalPoints: 8 });
        const stB = makeStudentTest({ id: 'stB', testId: 'tB', rawTotalPoints: 5 });
        const result = getCefrStudentOverview(
            's1',
            [],
            [],
            [],
            undefined,
            undefined,
            undefined,
            [testA, testB],
            [stA, stB]
        );
        const cell = result.cellMap.get('listening__B1')!;
        expect(cell.rubricCount).toBe(2);
        expect(cell.avgScore).toBe(65); // (80 + 50) / 2
    });

    it('marks a descriptor cell achieved once even when two questions target the same descriptor', () => {
        const test = makeTest({
            questions: [
                {
                    id: 'q1',
                    prompt: 'Q1',
                    type: 'short-answer',
                    points: 5,
                    expectedAnswer: 'Paris',
                    linkedCefrDescriptors: [
                        { descriptorId: 'd1', level: 'A2', skill: 'reading', descriptionEn: '', descriptionNl: '' },
                    ],
                },
                {
                    id: 'q2',
                    prompt: 'Q2',
                    type: 'short-answer',
                    points: 5,
                    expectedAnswer: 'Rome',
                    linkedCefrDescriptors: [
                        { descriptorId: 'd1', level: 'A2', skill: 'reading', descriptionEn: '', descriptionNl: '' },
                    ],
                },
            ],
        });
        const st = makeStudentTest({
            rawTotalPoints: 10,
            answers: [
                { questionId: 'q1', response: 'Paris' },
                { questionId: 'q2', response: 'Rome' },
            ],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.cellMap.get('reading__A2')?.rubricAchieved).toBe(true);
    });

    it('falls back to startedAt for the placement estimate date when submittedAt is missing', () => {
        const test = makeTest({
            id: 't-placement',
            mode: 'placement',
            cefrTargetLevel: undefined,
            cefrSkill: undefined,
            questions: [
                {
                    id: 'q-routing',
                    prompt: 'Routing question',
                    type: 'multiple-choice',
                    points: 10,
                    sectionId: 'routing',
                    options: [
                        { id: 'right', text: 'Right', isCorrect: true },
                        { id: 'wrong', text: 'Wrong', isCorrect: false },
                    ],
                },
                {
                    id: 'q-hard',
                    prompt: 'Hard question',
                    type: 'multiple-choice',
                    points: 10,
                    sectionId: 'hard',
                    options: [
                        { id: 'right', text: 'Right', isCorrect: true },
                        { id: 'wrong', text: 'Wrong', isCorrect: false },
                    ],
                },
            ],
            sections: [
                {
                    id: 'routing',
                    title: 'Routing',
                    cefrLevel: 'A2',
                    routing: { thresholdPct: 60, passSectionId: 'hard', failSectionId: 'easy' },
                },
                { id: 'easy', title: 'Easy', cefrLevel: 'A1' },
                { id: 'hard', title: 'Hard', cefrLevel: 'B1' },
            ],
        });
        const st = makeStudentTest({
            testId: 't-placement',
            sectionPath: ['routing', 'hard'],
            submittedAt: undefined,
            answers: [
                { questionId: 'q-routing', response: 'right' },
                { questionId: 'q-hard', response: 'right' },
            ],
        });
        const result = getCefrStudentOverview('s1', [], [], [], undefined, undefined, undefined, [test], [st]);
        expect(result.placement?.assessedAt).toBe(st.startedAt);
    });

    it('keeps the higher of two vocab estimates for the same cell, ignoring a lower later one', () => {
        const rubric = makeRubric({ id: 'r1', cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 });
        const sr = makeSr();
        const high = makeAnalysisResult({ id: 'ar-high', vocabEstimatedLevel: 'C1', grammarEstimatedLevel: undefined });
        const lower = makeAnalysisResult({
            id: 'ar-lower',
            vocabEstimatedLevel: 'A2',
            grammarEstimatedLevel: undefined,
        });

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [high, lower]);
        const cell = result.cellMap.get('writing__B1')!;
        expect(cell.textVocabEstimate).toBe('C1');
    });

    it('keeps the higher of two grammar estimates for the same cell, ignoring a lower later one', () => {
        const rubric = makeRubric({ id: 'r1', cefrTargetLevel: 'B1', cefrSkill: 'writing', cefrAchieveThreshold: 70 });
        const sr = makeSr();
        const high = makeAnalysisResult({ id: 'ar-high', vocabEstimatedLevel: undefined, grammarEstimatedLevel: 'B2' });
        const lower = makeAnalysisResult({
            id: 'ar-lower',
            vocabEstimatedLevel: undefined,
            grammarEstimatedLevel: 'A1',
        });

        const result = getCefrStudentOverview('s1', [sr], [rubric], [], [high, lower]);
        const cell = result.cellMap.get('writing__B1')!;
        expect(cell.textGrammarEstimate).toBe('B2');
    });
});
