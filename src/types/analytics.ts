import type { CefrStudentOverview, StandardSetGroup } from '../utils/cefrStudentAggregator';
import type { LearningGoalAggregate } from '../utils/learningGoalsAggregator';
import type { PeriodReportEntry } from '../utils/periodReportExport';
import type { CefrLevel, CefrSkill } from './cefr';

import type { TestStrongWeakSummary } from './tests';

export interface WritingTrendConfig {
    /** A score at or below this percentage counts as weak (default 60) */
    lowScoreThreshold: number;
    /** Minimum graded essays before a trend is reported (default 3) */
    minPoints: number;
    /** Slope (percentage points per essay) within ±epsilon is 'flat' (default 2) */
    slopeEpsilon: number;
}

export type WritingTrendDirection = 'improving' | 'declining' | 'flat';

export interface WritingTrendPoint {
    studentRubricId: string;
    gradedAt: string;
    /** Criterion score as a percentage of its maximum */
    score: number;
}

/** One rubric criterion tracked across a student's graded essays */
export interface WritingCriterionTrend {
    studentId: string;
    /** Lower-cased criterion name; lets a criterion be followed across copied rubrics */
    criterionKey: string;
    name: string;
    /** Oldest first */
    points: WritingTrendPoint[];
    latest: number;
    previous: number | null;
    average: number;
    /** Least-squares slope in percentage points per essay */
    slope: number;
    direction: WritingTrendDirection;
    /** The last `minPoints` essays were all at or below the low-score threshold */
    persistentWeak: boolean;
}

export interface ClassWeakCriterion {
    criterionKey: string;
    name: string;
    studentCount: number;
    weakStudentIds: string[];
    decliningStudentIds: string[];
    averageScore: number;
}

/** A single rule-based suggestion to address a below-cohort-average skill gap */
export interface LearningPathRecommendation {
    studentId: string;
    skill: CefrSkill;
    level: CefrLevel;
    studentScore: number;
    cohortAverage: number;
    /** studentScore - cohortAverage, always negative for a recommendation to exist */
    gap: number;
    /** Rubric ids tagged with this skill/level that the student has not yet achieved */
    suggestedRubricIds: string[];
}

/** A streak of N+ consecutive low scores on the same criterion or CEFR skill */
export interface InterventionFlag {
    studentId: string;
    /** 'criterion' when tracked per RubricCriterion, 'cefrSkill' when tracked per CefrSkill */
    kind: 'criterion' | 'cefrSkill';
    /** criterionId for 'criterion' kind, CefrSkill value for 'cefrSkill' kind */
    targetId: string;
    streakLength: number;
    /** Most recent scores in the streak, oldest first */
    scores: number[];
    triggeredAt: string;
}

export interface LearningPathConfig {
    /** Number of consecutive low scores required to trigger an intervention flag (default 3) */
    consecutiveLowThreshold: number;
    /** Score percentage at/below which an entry counts as "low" (default 60) */
    lowScoreThreshold: number;
    /** Minimum percentage-point gap below cohort average to trigger a recommendation (default 15) */
    cohortGapThreshold: number;
}

export interface ReportCardConfig {
    includeRubrics: boolean;
    includeStandards: boolean;
    includeLearningGoals: boolean;
    includeCefr: boolean;
    includeTestSummary: boolean;
}

export interface ReportCardRubricsSection {
    type: 'rubrics';
    entries: PeriodReportEntry[];
}

export interface ReportCardStandardsSection {
    type: 'standards';
    standardSets: StandardSetGroup[];
}

export interface ReportCardLearningGoalsSection {
    type: 'learningGoals';
    goals: LearningGoalAggregate[];
}

export interface ReportCardCefrSection {
    type: 'cefr';
    overview: CefrStudentOverview;
}

export interface ReportCardTestSummarySection {
    type: 'testSummary';
    overview: TestStrongWeakSummary;
}

export type ReportCardSection =
    | ReportCardRubricsSection
    | ReportCardStandardsSection
    | ReportCardLearningGoalsSection
    | ReportCardCefrSection
    | ReportCardTestSummarySection;

export interface ReportCardData {
    studentId: string;
    studentName: string;
    className: string;
    periodLabel?: string;
    sections: ReportCardSection[];
}

export type StatsQuerySource = 'all' | 'rubric' | 'test';

export type StatsQueryGroupBy = 'student' | 'class' | 'assessment' | 'subject' | 'month' | 'kind';

export type StatsQueryMetric = 'avg' | 'median' | 'min' | 'max' | 'count' | 'passRate' | 'stdDev' | 'change';

/** A deterministic filter → group → aggregate query over every rubric grade and graded test result. */
export interface StatsQuery {
    source: StatsQuerySource;
    /** Empty means every class */
    classIds: string[];
    /** `rubric:<id>` / `test:<id>` keys; empty means every assessment */
    assessmentKeys: string[];
    /** Rubric subject; empty means any */
    subject?: string;
    /** Inclusive YYYY-MM-DD bounds on the date a result was graded/submitted */
    dateFrom?: string;
    dateTo?: string;
    /** Only individual results scoring within this percentage range are considered */
    minScore?: number;
    maxScore?: number;
    groupBy: StatsQueryGroupBy;
    metric: StatsQueryMetric;
    /** Percentage at or above which a result counts as passed (passRate metric); defaults to 55 */
    passThreshold?: number;
    /** Keep only groups whose value is below/above this number */
    condition?: { op: 'lt' | 'gt'; value: number };
    /** Keep only groups with at least this many results */
    minCount?: number;
    sort: 'value_desc' | 'value_asc' | 'label';
    /** Show at most this many groups */
    limit?: number;
}

export interface SavedStatsQuery {
    id: string;
    name: string;
    query: StatsQuery;
}
