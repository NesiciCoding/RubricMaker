import type { CefrLevel } from './cefr';

export interface CefrjGrammarItem {
    label: string;
    level: CefrLevel;
    shorthand: string;
}

export interface CefrWordHit {
    word: string;
    level: CefrLevel;
}

/** Share of content words that are on an academic word list. */
export interface AcademicCoverage {
    /** % of matched content words on the Academic Word List (Coxhead) */
    awlPercent: number;
    /** % of matched content words on the New Academic Word List */
    nawlPercent: number;
    /** Distinct academic words observed (capped), for display and deck seeding */
    academicWords: string[];
}

export interface CefrVocabProfile {
    /** Word count bucketed by CEFR level */
    levelCounts: Record<CefrLevel, number>;
    /** Notable words whose level is at or above the estimated level */
    highlightWords: CefrWordHit[];
    /** Highest level with ≥5% of content-word share */
    estimatedLevel: CefrLevel;
    /** % of content words not found in the CEFR index (proper nouns, typos, rare/technical) */
    offListPercent: number;
    /** Academic Word List coverage over the content words */
    academic: AcademicCoverage;
}

/**
 * The vocabulary distribution persisted on a DocumentAnalysisResult so the
 * dashboard/export/panel can read it back without re-profiling. Uses raw,
 * additive counts (not percentages) so profiles sum cleanly across texts.
 */
export interface PersistedVocabProfile {
    /** Matched-word occurrences per CEFR level */
    levelCounts: Record<CefrLevel, number>;
    /** Total content tokens — the denominator for off-list/academic shares */
    contentTokenCount: number;
    /** Content tokens not in the CEFR index */
    offListCount: number;
    /** AWL-word occurrences */
    awlCount: number;
    /** NAWL-word occurrences */
    nawlCount: number;
    /** Notable words at/above the estimated level (capped 30) */
    highlightWords: CefrWordHit[];
    /** Distinct academic words observed (capped 40), for display and deck seeding */
    academicWords: string[];
}

/** Result of grading a text against a target CEFR level (see textLevelVerdict). */
export interface TargetLevelVerdict {
    targetLevel: CefrLevel;
    /** % of content words at or below the target level */
    coveragePercent: number;
    /** Distinct words above the target level (capped) */
    aboveTargetWords: CefrWordHit[];
    /** One-line suitability verdict for a class at the target level */
    verdict: 'suitable' | 'slightly_above' | 'too_hard';
}

export interface CefrGrammarHit {
    label: string;
    level: CefrLevel;
    count: number;
    shorthand: string;
}

export interface CefrGrammarProfile {
    detectedStructures: CefrGrammarHit[];
    /** Highest level with at least one detected structure */
    estimatedLevel: CefrLevel;
}

export interface CefrTextProfile {
    vocabulary: CefrVocabProfile;
    grammar: CefrGrammarProfile;
    /** Combined estimate: higher of vocab and grammar estimated levels */
    overallEstimatedLevel: CefrLevel;
}

export interface VocabLevelStat {
    level: CefrLevel;
    count: number;
    percentage: number;
}

export interface StudentVocabProfile {
    studentId: string;
    studentName: string;
    levelCounts: Record<CefrLevel, number>;
    levelStats: VocabLevelStat[];
    totalWords: number;
    estimatedLevel: CefrLevel;
    analysisCount: number;
    /** % of content words not in the CEFR index across this student's analyses */
    offListPercent: number;
    /** % of content words on the AWL / NAWL across this student's analyses */
    awlPercent: number;
    nawlPercent: number;
}

export interface ClassVocabProfile {
    classId: string;
    className: string;
    levelCounts: Record<CefrLevel, number>;
    levelStats: VocabLevelStat[];
    totalWords: number;
    estimatedLevel: CefrLevel;
    studentProfiles: StudentVocabProfile[];
    /** % of content words not in the CEFR index across the class's analyses */
    offListPercent: number;
    /** % of content words on the AWL / NAWL across the class's analyses */
    awlPercent: number;
    nawlPercent: number;
}

export interface VocabExportRow {
    word: string;
    level: CefrLevel;
    definition: string;
    source: 'rubric' | 'analysis';
}

export type VocabularyCategory = 'vocabulary' | 'grammar' | 'discourse' | 'other';

export interface VocabularyItem {
    id: string;
    phrase: string;
    category: VocabularyCategory;
    linkedCriterionId?: string;
    linkedSubItemId?: string;
    notes?: string;
    /** CEFR level; always teacher-set (dictionary lookup never returns a CEFR level) */
    cefrLevel?: CefrLevel;
    /** Plain-text definition, optionally filled via dictionary lookup */
    definition?: string;
}

export interface DetectedItem {
    vocabularyItemId: string;
    found: boolean;
    occurrences: number;
    contexts: string[];
    correctUsage?: 'correct' | 'incorrect' | 'unclear';
}

export interface GrammarError {
    message: string;
    offset: number;
    length: number;
    suggestions: string[];
    ruleId?: string;
}

export interface DocumentAnalysisResult {
    id: string;
    studentId: string;
    rubricId: string;
    attachmentId: string;
    extractedText: string;
    analyzedAt: string;
    detectedItems: DetectedItem[];
    grammarErrors: GrammarError[];
    grammarCheckerUsed: 'languagetool' | 'compromise' | 'none';
    grammarTextTruncated?: boolean;
    /** Vocabulary/grammar CEFR estimates, precomputed at analysis time so the CEFR aggregator
     * doesn't have to load the NLP profilers (compromise + vocab data, ~500KB). Absent on records
     * analysed before this field existed — the aggregator simply omits the estimate badge for those. */
    vocabEstimatedLevel?: CefrLevel;
    grammarEstimatedLevel?: CefrLevel;
    /** Full vocabulary distribution, computed once at analysis time so the dashboard,
     * CSV export and re-opened panel read it back instead of re-profiling the text.
     * Absent on records analysed before this field existed — consumers fall back to
     * profiling `extractedText` on the fly for those. */
    vocabProfile?: PersistedVocabProfile;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}
