// ─── Core Domain Types for Rubric Maker ───────────────────────────────────────

import type { PeriodReportEntry } from '../utils/periodReportExport';
import type { LearningGoalAggregate } from '../utils/learningGoalsAggregator';
import type {
    AnswerTolerance,
    IpaTolerance,
    CertaintyLevel,
    ConfidenceMode,
    GapWordLimit,
    ImageLabelMode,
    ImageLabelZoneSpec as ImageLabelZone,
    NumberLineBand,
    GjtItem,
    NumberLineScale,
    EiSentence,
    RateSampleSpec,
    NumberLineTargetSpec as NumberLineTarget,
    ReadingMark,
} from '../../supabase/functions/_shared/testScoring.ts';
export type { MiscueCode, ReadingMark } from '../../supabase/functions/_shared/testScoring.ts';
export type {
    EiSentence,
    RateCriterion,
    RateSampleSpec,
    GjtItem,
    GapWordLimit,
    ImageLabelMode,
    ImageLabelRect,
    ImageLabelZoneSpec as ImageLabelZone,
    NumberLineBand,
    NumberLineScale,
    NumberLineTargetSpec as NumberLineTarget,
} from '../../supabase/functions/_shared/testScoring.ts';
import type { StandardSetGroup, CefrStudentOverview } from '../utils/cefrStudentAggregator';

export type { CertaintyLevel, ConfidenceMode };

export type ClozeLayout = 'prose' | 'notes' | 'table';

// ─── CEFR / ERK Types ─────────────────────────────────────────────────────────

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

/**
 * Fine-grained scale used only for track/year CEFR expectations and their comparison against
 * achieved levels — never for tagging what a student has actually achieved (that stays on the
 * coarser CefrLevel scale, the real precision grading/self-assessment produces).
 */
export type CefrSubLevel =
    | 'pre-a1'
    | 'a1'
    | 'a1-plus'
    | 'a2-minus'
    | 'a2'
    | 'a2-plus'
    | 'b1-minus'
    | 'b1'
    | 'b1-plus'
    | 'b2-minus'
    | 'b2'
    | 'b2-plus'
    | 'c1-minus'
    | 'c1'
    | 'c1-plus'
    | 'c2';

/** A closed [min, max] band on the CefrSubLevel ordinal scale; min === max for a single-value expectation. */
export interface CefrSubLevelRange {
    min: CefrSubLevel;
    max: CefrSubLevel;
}

export type CefrSkill = 'reading' | 'writing' | 'speaking_production' | 'speaking_interaction' | 'listening';

/**
 * Skill facet used to categorize and filter question-bank items for the placement generator.
 * Extends the five CEFR proficiency skills with 'grammar' — grammar is not a CEFR proficiency
 * skill (it has no Can-Do descriptors and never appears in the CEFR self-assessment/descriptor/
 * analytics surfaces, which stay keyed on CefrSkill), but it is a first-class question-bank
 * category a teacher can author, tag, and place by, so it is selectable alongside the skills in
 * the bank editor and the generator's skill filter.
 */
export type QuestionBankSkill = CefrSkill | 'grammar';

export interface CefrDescriptor {
    id: string;
    level: CefrLevel;
    skill: CefrSkill;
    /** The Can-Do statement in English */
    descriptionEn: string;
    /** The Can-Do statement in Dutch */
    descriptionNl: string;
}

/**
 * 4-point confidence scale for CEFR self-assessments.
 * 1 = Not yet, 2 = Sometimes, 3 = Usually, 4 = Confident/Always.
 */
export type ConfidenceLevel = 1 | 2 | 3 | 4;

/** A single descriptor rating in a student self-assessment */
export interface SelfAssessmentRating {
    descriptorId: string;
    level: CefrLevel;
    skill: CefrSkill;
    /** true = student feels confident with this Can-Do statement (legacy field, kept for compat) */
    confident: boolean;
    /** Graduated 4-point confidence scale. When present, overrides the binary confident field. */
    confidenceLevel?: ConfidenceLevel;
}

/** A student's self-assessment of CEFR Can-Do descriptors for a rubric */
export interface SelfAssessment {
    id: string;
    rubricId: string;
    studentId: string;
    ratings: SelfAssessmentRating[];
    /** Free-text student reflection */
    reflection?: string;
    submittedAt: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}

/** A CEFR Can-Do statement linked to a rubric criterion */
export interface LinkedCefrDescriptor {
    descriptorId: string;
    level: CefrLevel;
    skill: CefrSkill;
    descriptionEn: string;
    descriptionNl: string;
}

/** Framework type for non-CEFR assessment frameworks */
export type AssessmentFramework = 'ib' | 'blooms' | 'grammar' | 'slo';

/** A descriptor from IB Learner Profile, Bloom's Taxonomy, the grammar linker or the SLO kerndoelen, linked to a rubric criterion */
export interface LinkedFrameworkDescriptor {
    descriptorId: string;
    framework: AssessmentFramework;
    categoryId: string;
    categoryLabelEn: string;
    categoryLabelNl: string;
    categoryColor: string;
    descriptionEn: string;
    descriptionNl: string;
    /** CEFR level — set for grammar descriptors so chips can show their level */
    level?: CefrLevel;
}

/** A single English grammar standard (e.g. "Past Simple — irregular verbs"). */
export interface GrammarItem {
    id: string;
    level: CefrLevel;
    labelEn: string;
    labelNl: string;
    examplesEn?: string[];
    /** Links to a GRAMMAR_PATTERNS rule in grammarChecker.ts or a MECHANICS_RULES rule in mechanicsChecker.ts. Absent = not auto-detectable. */
    detectShorthand?: string;
}

/** A grammar topic header grouping its individually-linkable distinctions. */
export interface GrammarCategory {
    id: string;
    labelEn: string;
    labelNl: string;
    color: string;
    items: GrammarItem[];
}

/** A single item inside a level — awarded via checkbox or scored via points */
/**
 * How a criterion's sub-items are used. 'points': each sub-item scores, added to the level's base points
 * and capped to the level's range. 'checklist': sub-items are evidence statements the teacher ticks; they never
 * change the score and stay ticked when the level changes.
 */
export type SubItemMode = 'points' | 'checklist';

export interface SubItem {
    id: string;
    label: string;
    points?: number; // legacy/default points
    minPoints?: number;
    maxPoints?: number;
    linkedStandards?: LinkedStandard[];
    /**
     * Informational framework links (#1002): shown as chips and carried through
     * import/export, but never aggregated into coverage, mastery or scores —
     * the aggregators only walk criterion-level descriptors.
     */
    cefrDescriptors?: LinkedCefrDescriptor[];
    frameworkDescriptors?: LinkedFrameworkDescriptor[];
    /** Tiered rubrics: the tier (column) this statement belongs to. Unset means it applies to every tier. */
    tierId?: string;
}

export interface RubricLevel {
    id: string;
    label: string; // e.g. "Excellent", "4"
    minPoints: number; // minimum points for this level (can equal maxPoints)
    maxPoints: number; // maximum points for this level
    description: string; // descriptor text in the cell
    subItems: SubItem[]; // optional fine-grain checklist (alongside range)
    /** CEFR level this performance level maps to. Used for per-criterion CEFR aggregation. */
    cefrLevel?: CefrLevel;
    /** Tiered rubrics: the band this level is derived from. Level ids are rekeyed on copy; band ids are not. */
    bandId?: string;
}

export interface LinkedStandard {
    guid: string;
    statementNotation?: string; // e.g. "CCSS.ELA-LITERACY.RH.6-8.1"
    description: string;
    standardSetTitle: string;
    jurisdictionTitle: string;
    ancestorIds?: string[];
    depth?: number;
}

/**
 * What a mastery target measures. Rows written before grammar/CEFR targets existed omit the
 * field entirely and are treated as `'standard'` — see `StandardMasteryTarget.scope`.
 */
export type MasteryTargetScope = 'standard' | 'grammar' | 'cefr';

/** Fields shared by every scoped mastery target, whether it measures a standard, grammar item or skill. */
interface MasteryTargetBase {
    id: string;
    year: SchoolYear;
    /** Undefined for groep-7/8 (uniform across tracks; see SCHOOL_YEAR_HAS_TRACK). */
    voTrack?: VoTrack;
    updatedAt?: string;
}

/**
 * Expected mastery % for one linked standard at one (year, track) — configured once globally per
 * standard, reused everywhere that standard is linked across rubrics (not per rubric criterion).
 */
export interface StandardMasteryTarget extends MasteryTargetBase {
    /** Omitted by rows written before scoped targets existed — treated as `'standard'`. */
    scope?: 'standard';
    standardGuid: string;
    /** Denormalized for display without re-resolving the standard from a rubric. */
    standardDescription: string;
    standardSetTitle: string;
    targetPercentage: number;
}

/**
 * Expected mastery % for one `GrammarItem` at one (year, track). Achievement is the blended
 * cross-domain estimate from `grammarMasteryPercentage` (tests, flashcards, writing), not a single
 * rubric criterion — see `utils/masteryTargetAnalysis.ts`.
 */
export interface GrammarMasteryTarget extends MasteryTargetBase {
    scope: 'grammar';
    grammarItemId: string;
    /** Denormalized grammar labels so the settings table never has to re-resolve the taxonomy. */
    grammarItemLabel: string;
    grammarCategoryLabel: string;
    targetPercentage: number;
}

/**
 * Expected CEFR level for one skill at one (year, track), overriding the uniform curriculum range
 * from `CEFR_TRACK_YEAR_TARGETS`. The fine-grained sub-level scale matches that table's precision;
 * comparison against a student's coarser achieved `CefrLevel` lives in `compareLevelToTarget`.
 */
export interface CefrSkillTarget extends MasteryTargetBase {
    scope: 'cefr';
    cefrSkill: CefrSkill;
    targetLevel: CefrSubLevel;
}

/** One teacher-configured target, discriminated by `scope`. */
export type MasteryTarget = StandardMasteryTarget | GrammarMasteryTarget | CefrSkillTarget;

/**
 * `Omit` distributes over unions rather than collapsing them, so each scope keeps its own required
 * fields when a new target is created (the store assigns `id`/`updatedAt`).
 */
export type NewMasteryTarget = MasteryTarget extends infer T
    ? T extends MasteryTarget
        ? Omit<T, 'id' | 'updatedAt'>
        : never
    : never;

export interface RubricCriterion {
    id: string;
    title: string;
    description: string; // optional sub-description shown under title
    weight: number; // 0–100, relative weight for weighted scoring
    levels: RubricLevel[]; // ordered left (best) to right (worst), or vice-versa
    /** @deprecated Use linkedStandards instead */
    linkedStandard?: LinkedStandard;
    linkedStandards?: LinkedStandard[];
    /** CEFR Can-Do statements linked to this criterion */
    cefrDescriptors?: LinkedCefrDescriptor[];
    /** IB Learner Profile or Bloom's Taxonomy descriptors linked to this criterion */
    frameworkDescriptors?: LinkedFrameworkDescriptor[];
    /** Which CEFR skill this criterion assesses. Overrides the rubric-level cefrSkill for per-level CEFR aggregation. */
    cefrSkill?: CefrSkill;
    /** When group-graded (StudentRubric.groupId), unset/true fans this criterion's entry out to every group member; false keeps it individually scored per student. */
    collaborative?: boolean;
    /** Undefined means 'points', the behaviour of every criterion created before modes existed. */
    subItemMode?: SubItemMode;
}

export type GradeScaleType = 'letter' | 'percentage' | 'points' | 'pass-fail' | 'custom';

export interface GradeRange {
    min: number; // inclusive %
    max: number; // inclusive %
    label: string; // "A", "Pass", "Excellent" etc.
    color: string; // hex
}

export interface GradeScale {
    id: string;
    name: string;
    type: GradeScaleType;
    ranges: GradeRange[];
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}

export type ModifierType = 'percentage' | 'points' | 'level';

export interface Modifier {
    type: ModifierType;
    value: number; // negative = worse, positive = better
    reason: string;
}

export interface Attachment {
    id: string;
    name: string;
    mimeType: string;
    dataUrl: string; // base64 encoded file content
    /** Teacher's corrected HTML for an imported essay; the original dataUrl is never edited. */
    correctedHtml?: string;
    /** ISO timestamp of the last accepted correction in the copy. */
    correctedAt?: string;
    rubricId?: string; // if attached to a rubric globally
    studentId?: string; // if attached to a specific student
    size: number; // bytes
    addedAt: string; // ISO date string
}

/**
 * An academic year in `YYYY-YYYY` form (e.g. `'2026-2027'`), the span the retention
 * policy purges by — distinct from `SchoolYear`, which is a Dutch grade level
 * (groep-7, jaar-1..6). Derived in `src/utils/academicYear.ts`.
 */
export type AcademicYear = string;

/**
 * Metadata for a scanned image of student work (Phase 33). The image bytes live only
 * in IndexedDB (scanStore) while offline and, when connected, in the `scans` Storage
 * bucket referenced by `storagePath` — never inline on this record, matching
 * SessionRecording. The recognised text is kept here; the image is subject to the
 * discard-after-OCR default and the one-academic-year retention cap.
 */
/**
 * A raw RGBA image buffer — structurally compatible with the DOM `ImageData`, so a real
 * `ImageData` satisfies it. Shared by the scan preprocessing and document-crop utilities
 * (`src/utils/preprocessScan.ts`, `src/utils/documentCrop.ts`).
 */
export interface RgbaImage {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

export interface Scan {
    id: string;
    /** Grade record / student this scan belongs to, when captured during grading. */
    studentId?: string;
    /** Rubric or assignment the scan is filed under, when applicable. */
    rubricId?: string;
    /** Path in the `scans` bucket once uploaded; absent while local-only. */
    storagePath?: string;
    /** OCR transcription (teacher-editable before it's saved to a grade). */
    ocrText: string;
    /** Mean per-word OCR confidence in [0, 1], or undefined before recognition. */
    ocrConfidence?: number;
    /** Tesseract language(s) used, e.g. `'eng'` or `'eng+nld'`. */
    lang?: string;
    /** Academic year the scan was captured in; the retention sweep purges by this. */
    schoolYear: AcademicYear;
    createdAt: string; // ISO date string
    /** True once the blob + metadata are pushed to Supabase (connected mode). */
    synced?: boolean;
}

/**
 * Per-user settings for the scan-and-OCR feature (Phase 33). Read through
 * `resolveScanOcrSettings` (src/utils/scanSettings.ts) so every field has a safe
 * default when the slice is absent.
 */
export interface ScanOcrSettings {
    /**
     * Keep the scanned image after its text is confirmed, instead of discarding it.
     * Defaults to false (discard-after-OCR) — the privacy-preserving choice.
     */
    keepImage: boolean;
    /** Default Tesseract language for recognition, e.g. `'eng'`. */
    defaultLang: string;
    /**
     * Deferred (Phase 33.6): opt into server-side cloud handwriting OCR. Not wired in
     * Phase 33 — the field exists so the setting can be added later without a reshape.
     */
    serverSide?: boolean;
}

/**
 * An inline anchored comment on a graded document (essay or DOCX attachment, both
 * rendered read-only through CommentableDocumentView). anchor positions are raw
 * ProseMirror ints captured at creation time — stable because the underlying
 * document content never changes after this comment is created (essays lock after
 * submission; uploaded attachments are never edited).
 */
export interface DocumentComment {
    id: string;
    attachmentId: string;
    authorId: string;
    text: string;
    createdAt: string;
    updatedAt?: string;
    resolved: boolean;
    anchor: { from: number; to: number };
}

/**
 * The whole set of changes a proofreading mark may execute. Closed on purpose: the apply flow
 * (PM-11) and the registry both switch on it, so a free-text operation could silently do nothing.
 */
export type MarkOperation =
    | 'deleteRange'
    | 'insertText'
    | 'splitBlock'
    | 'transposeRanges'
    | 'replaceRange'
    | 'setMark'
    | 'setBlockAttr'
    | 'setTextCase';

/**
 * What the teacher has decided about a mark. `noted` is a mark that has merely been placed — like
 * a pen stroke on paper — and is the only status that leaves the essay text untouched.
 */
export type MarkStatus = 'noted' | 'proposed' | 'accepted' | 'rejected';

/**
 * Operation arguments, all optional so one shape serves the whole vocabulary: the spelling mark
 * carries the corrected word, the bold/italic/underline marks the TipTap mark name, the case marks
 * the upper/lower change, the alignment marks the block attribute. Which field an operation reads
 * is fixed by the operation, never by the payload.
 */
export interface MarkPayload {
    /** Text the operation writes: the corrected word, the inserted space, the punctuation. */
    text?: string;
    mark?: 'bold' | 'italic' | 'underline';
    /** The case the `caps`/`lc` marks set; HTML has no case mark, so it is a text-transform style. */
    textTransform?: 'uppercase' | 'lowercase';
    blockAttr?: { name: 'textAlign'; value: 'left' | 'center' | 'right' };
    /** setTextCase's argument: caps and lc change letter case, not a ProseMirror mark. */
    textCase?: 'upper' | 'lower';
}

/**
 * A proofreading mark anchored to a document — the sidecar counterpart to DocumentComment, and
 * deliberately not a ProseMirror mark: the essay's schema, HTML and export stay free of marks, and
 * an unaccepted mark can never leak into a submitted text.
 */
export interface DocumentMark {
    id: string;
    /** The document the mark is drawn on — the same key DocumentComment uses. */
    attachmentId: string;
    /** Set when the marked document is an essay body rather than an uploaded attachment. */
    essayId?: string;
    authorId: string;
    /** Registry id from `src/data/proofMarks.ts`; unknown ids read as advisory, never throw. */
    symbolId: string;
    anchor: { from: number; to: number };
    /** The other range for operations that act on two ranges — the partner in a transpose. */
    extraAnchor?: { from: number; to: number };
    payload?: MarkPayload;
    status: MarkStatus;
    /** The teacher's own words, shown in the popover beside the symbol's label. */
    note?: string;
    /** Hash of the anchored text at creation, so a mark survives edits that shift its positions. */
    snippetHash?: string;
    /**
     * Set once a text-operation mark's edit (delete/replace/insert/transpose/split/align) has
     * actually been written to the document. `reject` only flips `status` back — it never reverts
     * the edit — so without this trace a later `accept` on the same mark could re-derive and
     * re-apply the operation a second time against whatever text now happens to sit at the
     * anchor (e.g. a duplicate word), silently corrupting the document. Cleared by `editMark`/
     * `moveMark` whenever the symbol or anchor actually changes, since a redraft is a fresh edit.
     */
    appliedEdit?: boolean;
    createdAt: string;
    updatedAt?: string;
}

/**
 * A blank DOCX template used to style an export. Unset/'table' = a rubric template whose
 * column headers & header colour are extracted (levelHeaders/headerColor). 'style' = an
 * essay/period-report template whose heading/body font are extracted instead.
 */
export interface ExportTemplate {
    id: string;
    name: string;
    kind?: 'table' | 'style';
    /** base64-encoded .docx file content */
    dataUrl: string;
    /** Column headers (level names) extracted from the template (kind: 'table') */
    levelHeaders: string[];
    /** Header background colour extracted from template (hex, e.g. '#1e3a5f') (kind: 'table') */
    headerColor?: string;
    /** Heading/body font styling extracted from the template (kind: 'style') */
    headingFont?: string;
    /** Half-points, matching the `docx` library's TextRun.size unit */
    headingSize?: number;
    headingColor?: string;
    bodyFont?: string;
    size: number;
    addedAt: string;
}

export interface RubricFormat {
    criterionColWidth: number;
    levelColWidth: number;
    fontSize: number;
    headerColor: string;
    headerTextColor: string;
    accentColor: string;
    fontFamily: string;
    showWeights: boolean;
    showPoints: boolean;
    showCalculatedGrade: boolean;
    levelOrder: 'best-first' | 'worst-first';
    headerTextAlign: 'left' | 'center' | 'right';
    showBorders: boolean;
    rowStriping: boolean;
    orientation: 'portrait' | 'landscape';
}

export const DEFAULT_FORMAT: RubricFormat = {
    criterionColWidth: 200,
    levelColWidth: 160,
    fontSize: 14,
    headerColor: '#1e3a5f',
    headerTextColor: '#ffffff',
    accentColor: '#3b82f6',
    fontFamily: 'Inter, system-ui, sans-serif',
    showWeights: true,
    showPoints: true,
    showCalculatedGrade: true,
    levelOrder: 'best-first',
    headerTextAlign: 'center',
    showBorders: true,
    rowStriping: false,
    orientation: 'portrait',
};

export type ScoringMode = 'weighted-percentage' | 'total-points' | 'single-point';
export type SinglePointOutcome = 'exceeds' | 'meets' | 'not-yet';

export interface RubricVersion {
    id: string;
    savedAt: string;
    label?: string;
    snapshot: Rubric;
}

// ─── CEFR-J Grammar Data Types ────────────────────────────────────────────────

export interface CefrjGrammarItem {
    label: string;
    level: CefrLevel;
    shorthand: string;
}

// ─── CEFR Text Profiling Types ────────────────────────────────────────────────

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

// ─── Vocabulary Profile Aggregation Types ─────────────────────────────────────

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

// ─── Vocabulary & Document Analysis Types ─────────────────────────────────────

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

/** Who besides the owner can open a rubric, test or folder (migration 095). */
export type MaterialVisibility = 'private' | 'coteachers' | 'school';
/** What the colleagues a material is visible to may do with it. */
export type MaterialAccess = 'view' | 'edit';

/**
 * Sharing setting on a rubric, test or folder, or the teacher's default (`AppSettings.materialSharing`).
 * Unset means inherit: the nearest folder with a setting, then the default, then private.
 */
export interface MaterialSharing {
    visibility: MaterialVisibility;
    access: MaterialAccess;
}

/** Which list a folder belongs to; each list keeps its own tree of folders. */
export type FolderKind = 'rubric' | 'test' | 'essay' | 'flashcard';

/** A named group of rubrics, tests, essays or flashcard decks (issue #850), which may hold folders of its own. */
export interface Folder {
    id: string;
    name: string;
    kind: FolderKind;
    /** Folder this one sits in; undefined means it sits at the top level. */
    parentId?: string;
    /** Manual sort position among its siblings; undefined sorts last by createdAt */
    displayOrder?: number;
    /** Sharing for everything filed in this folder (and its subfolders) without a setting of its own */
    sharing?: MaterialSharing;
    createdAt: string;
    updatedAt?: string;
}

export interface Rubric {
    id: string;
    name: string;
    subject: string;
    description: string;
    criteria: RubricCriterion[];
    gradeScaleId: string;
    format: RubricFormat;
    attachmentIds: string[];
    createdAt: string;
    updatedAt: string;
    /** Deterministic point ceiling (used when scoringMode === 'total-points') */
    totalMaxPoints: number;
    /** 'weighted-percentage' (default) or 'total-points' */
    scoringMode: ScoringMode;
    /** Target CEFR level for this rubric (e.g. 'B1' for a HAVO writing task) */
    cefrTargetLevel?: CefrLevel;
    /** Which language skill this rubric primarily assesses */
    cefrSkill?: CefrSkill;
    /** Minimum score percentage to count as 'Achieved' on student profile (default: 70) */
    cefrAchieveThreshold?: number;
    /** Vocabulary and grammar items to detect when analysing student documents */
    vocabularyItems?: VocabularyItem[];
    /** Manual sort position in list views (RubricList, Activity Dashboard); undefined sorts last by createdAt */
    displayOrder?: number;
    /** Folder this rubric is filed under in RubricList; undefined means it sits in the full list */
    folderId?: string;
    /** Own sharing setting; undefined inherits from the folder chain and the owner's default */
    sharing?: MaterialSharing;
    /** Comparative grading: max matchups per student for this rubric (0/undefined = unlimited) */
    comparativeMatchupLimit?: number;
    /** ISO timestamp set when the rubric was archived; presence hides it from day-to-day lists while grades keep pointing at it. */
    archivedAt?: string;
    /** Present when this is a tiered rubric: one column per tier, the same bands (levels) in each. */
    tiered?: TieredConfig;
}

/**
 * One shared level of a tiered rubric, e.g. IO / B / E. Ordered worst → best in TieredConfig.bands;
 * every criterion has one level per band (RubricLevel.bandId).
 */
export interface RubricBand {
    /** Rubric-local and never rekeyed, so copies and share codes keep levels and grades attached. */
    id: string;
    /** Short code shown on buttons and exports, e.g. 'IO'. */
    code: string;
    label: string;
    /** Points every criterion's level for this band is worth; strictly increasing worst → best. */
    points: number;
    /** Lowest overall percentage that earns this band as the final verdict; defaults to the midpoint rule. */
    minPercentage?: number;
    color?: string;
}

/** A column of a tiered rubric: a school year, optionally narrowed to one VO track. */
export interface RubricTier {
    id: string;
    year: SchoolYear;
    /** Only for years that have tracks (SCHOOL_YEAR_HAS_TRACK). */
    track?: VoTrack;
    /** Header override, e.g. 'Mavo' for jaar-1 vmbo-tl. */
    label?: string;
}

/** A must-pass condition ("verplichte eis"); failing one caps the computed verdict at the lowest band. */
export interface TieredRequirement {
    id: string;
    text: string;
}

export interface TieredConfig {
    /** Left → right. */
    tiers: RubricTier[];
    /** Worst → best. */
    bands: RubricBand[];
    requirements?: TieredRequirement[];
    /** Comparative grading: pair students only within the same tier (default) or across tiers. */
    comparativePairing?: 'tier' | 'all';
}

/**
 * One completed comparative-grading matchup between two students on a rubric —
 * an immutable, append-only record. Per-student matchup counts (the per-rubric
 * cap in comparativeMatchupLimit) are derived by counting these, so they persist
 * across reloads/devices instead of resetting with the browser session.
 */
export interface ComparativeMatchup {
    id: string;
    rubricId: string;
    studentAId: string;
    studentBId: string;
    gradedAt: string;
}

/** A user-saved rubric template stored locally. */
export interface UserTemplate {
    id: string;
    name: string;
    subject: string;
    description?: string;
    criteria: RubricCriterion[];
    /** Set when the template was saved from a tiered rubric, so rubrics made from it are tiered too. */
    tiered?: TieredConfig;
    savedAt: string;
}

export interface PastClassMembership {
    classId: string;
    /** When known (chained from a prior transfer); omitted rather than guessed when the actual enrollment date isn't tracked. */
    enrolledAt?: string;
    leftAt: string;
}

/** How a student's per-question timers are adjusted; see Student.timeAccommodation. */
export type TimeAccommodation = 'extra' | 'untimed';

export interface Student {
    id: string;
    /** Owning teacher's profile id, carried from the row's owner_id. Absent on local/legacy rows. */
    ownerId?: string;
    name: string;
    email?: string;
    studentNumber?: string;
    classId: string;
    /** Prior class memberships, oldest first. Pushed automatically when classId changes (manual move or CSV transfer). */
    pastClassMemberships?: PastClassMembership[];
    /** ISO timestamp set when PII was anonymized; presence means the record is anonymized. */
    anonymizedAt?: string;
    /** ISO timestamp set when the student was soft-deleted; presence means archived (pending anonymization). */
    archivedAt?: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    /** Per-student override of the class's default VO track; must be one of the class's own tracks (see getClassVoTracks). */
    voTrack?: VoTrack;
    /** Per-student override of the class's school year, for classes that mix years (e.g. groep 7 & 8); must be one of the class's own years (see getClassYears). */
    schoolYear?: SchoolYear;
    /** Read-aloud accommodation (roadmap Phase 44, §6.2): when true, this student gets TTS read-aloud on passages, question prompts and options in every test mode, including graded ones — separate from the app-wide dyslexiaFriendlyMode preference. */
    readAloudAccommodation?: boolean;
    /** Time accommodation: 'extra' lengthens a question's own timer (timed grammaticality judgement) by half again, 'untimed' removes it. Unset means the timer applies as authored. */
    timeAccommodation?: TimeAccommodation;
}

export type VoTrack = 'vmbo-bb' | 'vmbo-kb' | 'vmbo-tl' | 'havo' | 'vwo';

/** Dutch school year: groep-7/8 are primary school (no VO track), jaar-1..6 are voortgezet onderwijs. */
export type SchoolYear = 'groep-7' | 'groep-8' | 'jaar-1' | 'jaar-2' | 'jaar-3' | 'jaar-4' | 'jaar-5' | 'jaar-6';

export interface Class {
    id: string;
    /** Owning teacher's profile id, carried from the row's owner_id. Absent on local/legacy rows. */
    ownerId?: string;
    name: string;
    subject?: string;
    /** Primary school year — the first of `years`. Kept in sync for single-year classes and older records. */
    year?: SchoolYear;
    /** Every school year taught in this class; set when one class mixes years (e.g. groep 7 & 8). */
    years?: SchoolYear[];
    /** IDs of rubrics linked to this class. If undefined/empty, all rubrics are shown. */
    rubricIds?: string[];
    /** IDs of tests linked to this class. If undefined/empty, no tests are linked (all can still be assigned). */
    testIds?: string[];
    /** teacherKeys of essay assignment groups linked to this class. */
    essayKeys?: string[];
    /** Primary Dutch VO track — the first of `voTracks`. Kept in sync for single-track classes and older records. */
    voTrack?: VoTrack;
    /** Every Dutch VO track in this class; set for heterogeneous classes that mix tracks (VMBO-BB/KB/TL, HAVO, VWO). */
    voTracks?: VoTrack[];
    /** Custom hex color for visual scanning in class lists; falls back to the VO_TRACK_COLORS swatch when unset. */
    color?: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    /** Manual sort position in the class list (StudentsPage); undefined sorts last by insertion order */
    displayOrder?: number;
}

export interface CohortFilter {
    voTrack: VoTrack | 'all';
    year: SchoolYear | 'all';
}

export interface ScoreEntry {
    criterionId: string;
    levelId: string | null; // null = not yet graded
    overridePoints?: number; // full manual override (bypasses level & sub-items)
    /** Points chosen within [minPoints, maxPoints] when no sub-items OR alongside them */
    selectedPoints?: number;
    /** Which SubItem ids are checked for this criterion */
    checkedSubItems: string[];
    /** Granular scores chosen for specific sub-items */
    subItemScores?: Record<string, number>;
    comment: string;
    attachmentId?: string; // evidence file linked to this criterion
    /** Single-point rubric outcome — set instead of levelId when scoringMode is 'single-point' */
    singlePointOutcome?: SinglePointOutcome;
    /** Base64 audio recording for this criterion (data:audio/webm;base64,...).
     * Holds the freshly-recorded blob before it is uploaded, and old records recorded before
     * feedback audio moved to the storage bucket. Once synced, audioStoragePath is set and this
     * is cleared to keep the student_rubrics jsonb small (perf: issue #275). */
    audioDataUrl?: string;
    /** Path in the private 'feedback-audio' bucket ({uid}/{studentRubricId}/{criterionId}) once
     * the recording has been uploaded. Playback resolves this to a signed URL on demand. */
    audioStoragePath?: string;
}

export type ModerationResolution = 'kept-baseline' | 'accepted-second-marker' | 'reconciled';

export interface StudentRubric {
    id: string;
    rubricId: string;
    studentId: string;
    entries: ScoreEntry[];
    globalModifier?: Modifier;
    overallComment: string;
    submittedAt?: string;
    gradedAt?: string;
    gradedBy?: string;
    /** Account that last changed this grade; set by the server (migration 096), never by the client */
    lastEditedBy?: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    isPeerReview: boolean;
    /** When true the student did not hand in the work */
    notHandedIn?: boolean;
    /** When true only written feedback is visible to the student; the grade is hidden until explicitly published */
    feedbackOnly?: boolean;
    /** When true this submission is used as an anchor/exemplar for calibration during grading */
    isAnchor?: boolean;
    /** Peer review round number (1-based); undefined means single/legacy round */
    round?: number;
    /** Second-marker grades only: how the moderation dispute was settled. Resolved reviews are
     * kept for the record and drop out of the moderation queue. */
    moderationResolution?: ModerationResolution;
    moderationResolvedAt?: string;
    /** Student's own level selection per criterion (rubric-level self-assessment) */
    selfAssessmentLevels?: Record<string, string | null>;
    /** Free text student self-reflection for this rubric grade */
    selfAssessmentReflection?: string;
    /** ISO timestamp when student last submitted their self-assessment */
    selfAssessedAt?: string;
    /** Snapshot of the rubric at the time of grading to ensure historical grades do not break */
    rubricSnapshot?: Rubric;
    /** Grade scale at the time of grading, so editing the scale later doesn't rewrite this grade's letter */
    gradeScaleSnapshot?: GradeScale;
    /**
     * Links sibling StudentRubric records graded together as one group submission. Saving any
     * member with the same groupId fans its entries out to the rest of the group, scoped per
     * criterion by RubricCriterion.collaborative — collaborative criteria propagate, individually
     * scoped ones stay per-student. globalModifier/overallComment still fan out whole-record.
     */
    groupId?: string;
    /** Optional label given to a group grade, shown instead of the member list; stored on every member. */
    groupName?: string;
    /** ISO timestamp set when the grade was soft-deleted by a teacher; presence hides it from grading/analytics. */
    deletedAt?: string;
    /** Tiered rubrics: the tier this grade was given in, kept so a later track change doesn't rewrite it. */
    tierId?: string;
    /** Tiered rubrics: requirement id → met. Only an explicit false counts as unmet. */
    requirementsMet?: Record<string, boolean>;
    /** Tiered rubrics: a band id the teacher chose as the final verdict instead of the computed one. */
    verdictOverride?: string;
}

export interface CommentSnippet {
    id: string;
    text: string;
    tag: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}

/** Role controlling which settings a user can access */
export type UserRole = 'admin' | 'teacher' | 'student';

export interface School {
    id: string;
    name: string;
    createdBy?: string;
    retentionYears: number;
    createdAt: string;
}

export interface SchoolMember {
    id: string;
    schoolId: string;
    profileId: string;
    createdAt: string;
}

/** A rubric published to a school's marketplace. rubricSnapshot is frozen at publish time. */
export type MarketplaceListingKind = 'rubric' | 'test' | 'deck' | 'questionBankItem' | 'live_prompt';

/** Writing focus a shared live-writing prompt is tagged with (Phase 43.7). */
export type LiveWritingFocus =
    'narrative' | 'argumentative' | 'descriptive' | 'expository' | 'reflective' | 'language_practice';

/**
 * The prompt-only payload of a live-writing session shared to the school marketplace.
 * Deliberately holds no class, participant, response, vote or result data.
 */
export interface MarketplaceLivePrompt {
    title: string;
    prompt: string;
    imagePath?: string;
    minutesPerRound: number;
    minWords: number;
    maxWords?: number;
    scaffoldPrompts: string[];
}

export interface MarketplaceListing {
    id: string;
    schoolId: string;
    publishedBy: string;
    /** 'rubric' (default, back-compat with pre-24.4 listings) | 'test' | 'deck' | 'questionBankItem' | 'live_prompt' — discriminates the shape of `snapshot`. */
    kind: MarketplaceListingKind;
    snapshot: Rubric | Test | FlashcardDeck | QuestionBankItem | MarketplaceLivePrompt;
    name: string;
    subject?: string;
    description?: string;
    attribution?: string;
    cefrLevels?: CefrLevel[];
    /** First-class tags for live prompts; undefined on older listings of any kind. */
    language?: string;
    writingFocus?: LiveWritingFocus[];
    schoolYear?: SchoolYear;
    upvoteCount: number;
    createdAt: string;
    updatedAt: string;
}

export interface AppSettings {
    defaultGradeScaleId: string;
    theme: 'light' | 'dark';
    language: string;
    /** Set when the user picked `language` themselves; until then the interface follows the browser. */
    languageChosen?: boolean;
    accentColor: string;
    defaultFormat: RubricFormat;
    activeClassId?: string;
    /** API key for commonstandardsproject.com */
    standardsApiKey?: string;
    /** ID of the default rubric-table export template (ExportTemplate.kind 'table') */
    exportTemplateId?: string;
    /** ID of the default essay/period-report style template (ExportTemplate.kind 'style') */
    styleTemplateId?: string;
    /** How many comparative matchups to show an anchor student before picking a new anchor */
    comparativeMatchupLimit?: number;
    /** Whether "Save & Next" in the grading view stays within the current class or spans all rubric-linked classes */
    gradeNavigationScope?: 'current-class' | 'rubric-classes';
    /** The teacher's preferred grading-queue direction (By question / By student / Matrix); undefined means Matrix */
    gradeQueueView?: 'question' | 'student' | 'matrix';
    /** The rubric grading queue's saved layout; undefined means cards. */
    gradeQueueLayout?: 'cards' | 'list';
    /** The class the rubric grading queue is scoped to; undefined means all classes. */
    gradeQueueClassId?: string;
    /** Whether the user has seen the guided UI tutorial */
    hasSeenTutorial?: boolean;
    /** Chart type for the per-criterion statistics panel (on-screen toggle) */
    statisticsCriterionChartType?: 'bar' | 'radar';
    /** Distribution chart mode for the statistics panel (on-screen toggle) */
    statisticsDistributionMode?: 'letter' | 'percentage';
    /** Whether "Not handed in" students are excluded from class statistics */
    statisticsExcludeNotHandedIn?: boolean;
    /** Percentage at or above which a result counts as passed; drives at-risk, class insights and the Statistics query pass rate. Undefined means 55. */
    passThreshold?: number;
    /** Statistics cards the teacher has switched off; ids from STATS_SECTIONS. Undefined/empty shows everything. */
    statisticsHiddenSections?: string[];
    /** Live Monitor: per-student "answered / total" progress column (default off) */
    monitorShowStudentProgress?: boolean;
    /** Live Monitor: class-wide completion row above the response grid (default off) */
    monitorShowClassProgress?: boolean;
    /** Activity Dashboard: use the denser matrix rows (default off, remembered per user) */
    activityDashboardCompact?: boolean;
    /** Flashcard deck editor: edit card fronts and backs in the rich-text editor (default off) */
    flashcardRichEditor?: boolean;
    /** Flashcard deck editor: show the front/back preview of the card being edited (default on) */
    flashcardCardPreview?: boolean;
    /** Card styles the teacher saved from a designed deck, to reuse on other decks (#843). */
    flashcardSavedStyles?: SavedFlashcardStyle[];
    /** The saved style new decks start with; unset = the classic look. */
    flashcardDefaultStyleId?: string;
    /** Live Monitor: flag connected students whose answers have not changed for monitorStallMinutes (default off) */
    monitorFlagStalled?: boolean;
    /** Live Monitor: minutes without progress before a student is flagged as stalled (default 4) */
    monitorStallMinutes?: number;
    /** Live Monitor: per-student ahead / on pace / behind indicator against the class median (default off) */
    monitorShowPace?: boolean;
    /** Live Monitor: one-line status summary under each student's name (default off) */
    monitorShowStatusSummary?: boolean;
    /** Live Monitor: halfway and final-question markers on the response grid header (default off) */
    monitorShowMilestones?: boolean;
    /** Live Monitor: how settled an adaptive/placement CEFR estimate is, next to the level (default off) */
    monitorShowEstimateConfidence?: boolean;
    /** Live Monitor (essays): words-per-minute trend and time since the draft last changed (default off) */
    monitorShowWritingPace?: boolean;
    /** Whether the progress trend charts include graded test results next to rubric grades (default true) */
    statisticsTrendIncludeTests?: boolean;
    /**
     * Student portal: hide a test or essay that is linked to other classes when it is not linked to
     * the student's own class. Undefined means scoped (on); false shows every assignment.
     */
    portalScopeAssignmentsToClass?: boolean;
    /** Advanced statistics queries the teacher saved for reuse */
    statisticsSavedQueries?: SavedStatsQuery[];
    /**
     * Active role — determines which settings sections are visible/editable.
     * Defaults to 'admin' so existing installs are unaffected.
     */
    userRole?: UserRole;
    /** Email of the currently authenticated user (populated from Supabase profile on login). */
    userEmail?: string;
    /** Profile id of the signed-in user (populated on login); unknown in local mode. */
    userId?: string;
    /**
     * Which classes the roster surfaces (pages, pickers, analytics) show. Admins default to their
     * own and co-taught classes; 'school' shows every class in the school so they can intervene.
     * Teachers are unaffected — their access is already limited to those classes server-side.
     */
    rosterScope?: 'mine' | 'school';
    /** Default sharing for rubrics, tests and folders that have no setting of their own (undefined = private). */
    materialSharing?: MaterialSharing;
    /** Contribute aggregate CEFR/grammar totals to the school wall display (Grafana). On unless explicitly `false`. */
    shareSchoolHighlights?: boolean;
    /** Days since last grading before a student is considered overdue (default 7). */
    overdueReminderThreshold?: number;
    /**
     * Percentage gap between a baseline grade and its second marker that sends the submission to
     * the moderation queue (default 10, `DEFAULT_MODERATION_THRESHOLD_PERCENT`). Shared by the
     * moderation page and the notification feed so both report the same queue.
     */
    moderationThresholdPercent?: number;
    /**
     * Password required to switch back to admin from a lower-privilege role.
     * Stored as plain text; this is UI access control, not cryptographic security.
     * If undefined, no password is required.
     */
    adminPin?: string;
    /** Set by StorageSync when a Supabase-authenticated user has no school assigned yet. */
    needsOnboarding?: boolean;
    /** Supabase school ID of the user's school (populated on login). */
    schoolId?: string;
    /** Show Cambridge English exam labels (e.g. "B2 First") alongside CEFR level badges */
    showCambridgeLabels?: boolean;
    /** Minimum score percentage a graded test must reach to count as meeting its CEFR target level in summary exports (default 70). */
    cefrAchieveThreshold?: number;
    /** Display name of the user's school (populated on login). */
    schoolName?: string;
    /** UI font family for the app chrome. */
    uiFontFamily?: UiFontFamily;
    /** Active named theme bundle id (e.g. 'academy', 'nature'). Set alongside accentColor. */
    colorPreset?: string;
    /** Whether to send an email notification to the student when a grade is saved (Supabase mode only). */
    notifyStudentsOnGrade?: boolean;
    /** Whether to send an email notification to the student when a teacher replies to/starts a message thread (Supabase mode only). */
    notifyStudentsOnMessage?: boolean;
    /** Whether to receive a nightly email digest of pending moderation-queue disputes via pg_cron. Supabase mode only. */
    digestEmailEnabled?: boolean;
    /** Whether to receive a nightly email digest of overdue-grading students via pg_cron (roadmap 30.2). Supabase mode only; defaults off — distinct opt-in from digestEmailEnabled. */
    digestOverdueGradingEnabled?: boolean;
    /** Whether to receive a nightly email digest of unread student messages via pg_cron (roadmap 30.2). Supabase mode only; defaults off — distinct opt-in from digestEmailEnabled. */
    digestUnreadMessagesEnabled?: boolean;
    /** Wider letter-spacing and increased line-height app-wide, for dyslexic readers. */
    dyslexiaFriendlyMode?: boolean;
    /** Bare letter/digit/punctuation shortcuts (grading, test builder, queue, monitor); off satisfies WCAG 2.1.4 (default on) */
    characterKeyShortcuts?: boolean;
    /** Scan-and-OCR preferences (Phase 33); resolve with resolveScanOcrSettings for defaults. */
    scanOcr?: ScanOcrSettings;
    /**
     * Teacher-configurable color bands for the Dashboard student snapshot's mastery scale
     * (Grammar column). Reuses GradeRange's min/max/label/color shape. When unset or empty,
     * scoreToMasteryColor falls back to pctToColor's continuous red→yellow→green interpolation.
     */
    masteryColorBands?: GradeRange[];
    /** Spelling variant LanguageTool checks English documents against (default 'en-US'). */
    grammarEnglishVariant?: 'en-GB' | 'en-US';
    /**
     * Per-teacher Dashboard widget layout: `order` lists DashboardWidgetId values top-to-bottom;
     * `hidden` lists ones currently hidden. Undefined means every widget shown in its default order.
     * A widget id missing from `order` (new widget shipped after this setting was saved) is appended
     * at the end; an id in `order` that no longer exists is ignored.
     */
    dashboardWidgets?: { order: string[]; hidden?: string[] };
}

export type UiFontFamily = 'Inter' | 'Nunito' | 'Source Sans 3' | 'Lato' | 'Roboto';

export interface RubricShare {
    userId: string;
    email?: string;
    displayName?: string;
    mode: 'read' | 'edit';
}

export interface SharedFeedback {
    sr: StudentRubric;
    rubric: Rubric;
    student: Student;
    scale: GradeScale | null;
}

export interface ClassMember {
    userId: string;
    email?: string;
    displayName?: string;
    role: 'viewer' | 'editor';
}

export interface CommentBankItem {
    id: string;
    text: string;
    tags: string[];
    createdAt: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    /** When true, every teacher in the owner's school can view (read-only) this comment */
    sharedWithSchool?: boolean;
    /** Number of times this comment has been inserted during grading (roadmap 29.3) */
    usageCount?: number;
    /** ISO timestamp of the most recent insertion during grading */
    lastUsedAt?: string;
}

// ─── Speaking / Oral Assessment Types ────────────────────────────────────────

export type PronunciationErrorType =
    'word_stress' | 'sentence_stress' | 'th_sound' | 'connected_speech' | 'vowel_sound' | 'final_consonant';

export interface PronunciationMark {
    errorType: PronunciationErrorType;
    note?: string;
}

/** Metadata for an audio/video recording attached to a SpeakingSession. The blob itself lives only in IndexedDB (mediaStore). */
export interface SessionRecording {
    id: string;
    mediaType: 'audio' | 'video';
    mimeType: string;
    durationSec: number;
    sizeBytes: number;
    createdAt: string;
    storagePath?: string;
    synced?: boolean;
}

/** Payload returned by the get-essay-assignment edge function. */
export interface EssayAssignmentContent {
    rubricId: string;
    studentId: string;
    title: string;
    prompt: string | null;
    minWords: number | null;
    maxWords: number | null;
    timeLimitMinutes: number | null;
    requireSEB: boolean;
    expiresAt: string | null;
    /** Start of the availability window; null when the assignment opens at once. */
    opensAt?: string | null;
    readOnlyAfterSubmit: boolean;
    /** BCP-47 base code of the language the essay is written in — drives read-aloud voices and `lang` attributes (#956). Null when unset (English). */
    contentLanguage: string | null;
}

export interface SpeakingSession {
    id: string;
    rubricId: string;
    studentId: string;
    /** Ungraded, retakeable practice attempt vs. the graded one; undefined = assessment (back-compat) */
    mode?: 'practice' | 'assessment';
    /** Teacher-configured speaking time limit in seconds */
    durationSeconds: number;
    /** Actual elapsed time when the session was stopped */
    elapsedSeconds: number;
    pronunciationMarks: PronunciationMark[];
    entries: ScoreEntry[];
    overallComment: string;
    gradedAt: string;
    rubricSnapshot?: Rubric;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    recordings?: SessionRecording[];
}

// ─── Essay Assignment / Submission ───────────────────────────────────────────

/** Configuration for a teacher-created essay assignment, encoded into the student's URL */
export interface EssayAssignment {
    rubricId: string;
    studentId: string;
    /** Opaque teacher identifier written into submissions so the teacher can filter their own rows */
    teacherKey: string;
    title: string;
    prompt?: string;
    minWords?: number;
    maxWords?: number;
    timeLimitMinutes?: number;
    requireSEB?: boolean;
    readOnlyAfterSubmit: boolean;
    createdAt: string;
    /** ISO-8601 datetime after which students can no longer submit */
    expiresAt?: string;
    /** ISO-8601 datetime before which students cannot open the assignment; unset means open at once */
    opensAt?: string;
    // ── Supabase integration (optional) ────────────────────────────────────────
    /** Teacher's Supabase project URL — when present the student page uses DB submission */
    supabaseUrl?: string;
    /** Teacher's Supabase anon key — embedded so the student's browser can connect */
    supabaseAnonKey?: string;
    /** Manual sort position in list views (EssayListPage, Activity Dashboard), shared across the teacherKey group; undefined sorts last by createdAt */
    displayOrder?: number;
    /**
     * teacherKey of the Essay Builder group this row was individually assigned from
     * (e.g. via GradeStudent's "Assign Essay" modal), when that origin was unambiguous.
     * Lets EssayBuilderPage surface the row on that essay's roster without merely
     * matching on rubricId, which a teacher can reuse across unrelated essays.
     */
    sourceTeacherKey?: string;
    /**
     * Folder this essay is filed under in EssayListPage; undefined means it sits in the full list.
     * Stored on every row of a teacherKey group (the list groups by teacherKey), so filing an
     * essay patches the whole group rather than a single student's row.
     */
    folderId?: string;
    /** ISO timestamp set when the essay group was archived; stored on every row of the group. */
    archivedAt?: string;
    /**
     * BCP-47 base code of the language the essay is written in — drives read-aloud voices
     * and `lang` attributes on the student page (#956). Unset means English, and must NOT
     * fall back to the interface language (Dutch UI reading an English essay with a Dutch voice).
     */
    contentLanguage?: string;
}

/** Saved essay configuration not yet assigned to any student — used to prepare assignments in advance */
export interface EssayTemplate {
    id: string;
    rubricId: string;
    title: string;
    prompt?: string;
    minWords?: number;
    maxWords?: number;
    timeLimitMinutes?: number;
    requireSEB: boolean;
    readOnlyAfterSubmit: boolean;
    expiresAt?: string;
    opensAt?: string;
    createdAt: string;
    /** BCP-47 base code of the language essays from this template are written in (#956). Unset means English. */
    contentLanguage?: string;
}

/**
 * Assigns a batch of ungraded submissions to a specific teacher. Completion is derived
 * (not stored) by checking whether a matching StudentRubric.gradedAt already exists for
 * (rubricId, studentId) — avoids a second source of truth for "is this graded yet".
 */
export interface GradingTask {
    id: string;
    rubricId: string;
    studentId: string;
    assignedToTeacher: string;
    assignedBy?: string;
    assignedAt: string;
    dueDate?: string;
}

/**
 * A single message in a student <-> teacher thread. A "thread" is every Message
 * sharing (studentId, contextType, contextId) — grouped client-side, no separate
 * threads table/type. Portal-authenticated students only.
 */
export type MessageContextType = 'rubric' | 'test' | 'essay' | 'general';

export interface Message {
    id: string;
    studentId: string;
    contextType: MessageContextType;
    contextId: string | null;
    contextLabel: string | null;
    sender: 'student' | 'teacher';
    body: string;
    createdAt: string;
    readByTeacher: boolean;
    readByStudent: boolean;
}

/**
 * A per-owner snooze for a notification-center item (roadmap 30.1). Only overdue-grading
 * and moderation-pending need this — unread messages already have real per-message state
 * (Message.readByTeacher). `fingerprint` is compared against the notification's current
 * fingerprint (e.g. a student's lastGradedAt) at read time; a mismatch means the dismissed
 * instance has passed and the notification should reappear.
 */
export type NotificationDismissalType = 'overdue_grading' | 'moderation_pending';

export interface NotificationDismissal {
    id: string; // `${type}:${entityId}`
    type: NotificationDismissalType;
    entityId: string;
    fingerprint: string;
    dismissedAt: string;
}

export interface StudentEssayAssignmentSummary {
    teacherKey: string;
    rubricId: string;
    studentId: string;
    title: string;
    prompt: string | null;
    minWords: number | null;
    maxWords: number | null;
    timeLimitMinutes: number | null;
    requireSEB: boolean;
    readOnlyAfterSubmit: boolean;
    createdAt: string;
    expiresAt: string | null;
    submission: { submittedAt: string; wordCount: number } | null;
}

/**
 * A mark as a student may see it: the field-level projection of `get_my_marked_documents()`. No `note`,
 * no `authorId` — the database never sends them, and this type has no place for them.
 */
export type StudentVisibleMark = Pick<
    DocumentMark,
    'id' | 'attachmentId' | 'symbolId' | 'anchor' | 'extraAnchor' | 'snippetHash' | 'payload' | 'status'
>;

export interface StudentMarkedDocument {
    attachmentId: string;
    studentId: string;
    name: string;
    correctedHtml: string;
    marks: StudentVisibleMark[];
}

// ─── Testing Environment ──────────────────────────────────────────────────────

export type TestQuestionType =
    | 'multiple-choice'
    | 'multiple-response'
    | 'true-false'
    | 'short-answer'
    | 'open'
    | 'cloze'
    | 'cloze-dropdown'
    | 'cloze-bank'
    | 'matrix'
    | 'paradigm-table'
    | 'dictation'
    | 'key-word-transformation'
    | 'translation'
    | 'marking-points'
    | 'error-correction'
    | 'proofread'
    | 'sentence-builder'
    | 'matching'
    | 'ordering'
    | 'categorize'
    | 'hot-text'
    | 'numeric'
    | 'audio-response'
    | 'can-do-rating'
    | 'rating-scale'
    | 'two-part'
    | 'vocab-checklist'
    | 'read-aloud'
    | 'dictogloss'
    | 'grammaticality-judgement'
    | 'image-label'
    | 'number-line'
    | 'rate-sample'
    | 'elicited-imitation';

/** One statement of a rating-scale questionnaire; a reverse-keyed one is flipped in summaries (5 on a 5-point scale reads as 1). */
export interface RatingScaleStatement {
    id: string;
    text: string;
    reverse?: boolean;
}

export type RatingScalePoints = 3 | 4 | 5 | 7;

/** A Likert-style questionnaire: every statement rated on one scale, never scored. */
export interface RatingScaleSpec {
    statements: RatingScaleStatement[];
    points: RatingScalePoints;
    /** Words at the ends of the scale, and optionally at its middle (odd scales only). */
    anchors: { low: string; high: string; mid?: string };
    /** A comment box under each statement. */
    allowComment?: boolean;
    /** Results only as class totals of at least five respondents; cannot be switched off once a student has answered. */
    anonymous?: boolean;
}

/** One word of a yes/no vocabulary checklist. `pseudo` and `band` never reach the student. */
export interface VocabChecklistItem {
    id: string;
    word: string;
    /** The CEFR band of a real word, for the per-band estimate. */
    band?: CefrLevel;
    /** A made-up word that follows the language's spelling: "yes" on it is a false alarm. */
    pseudo?: boolean;
}

/** Part A is a choice; part B a choice of reason (two-tier) or a pick of evidence in a passage (EBSR). */
export interface TwoPartQuestion {
    a: { prompt: string; options: TestOption[]; multi?: boolean };
    b: {
        prompt: string;
        mode: 'reason' | 'evidence';
        options?: TestOption[];
        multi?: boolean;
        /** Evidence mode: the passage, with each pickable sentence wrapped in [[…]]. */
        hotTextPassage?: string;
        hotTextCorrectIndices?: number[];
    };
    /** 'dependent' (default): B earns credit only when A is right. */
    scoring?: 'dependent' | 'independent' | 'all-or-nothing';
    /** Share of the points for part A; default 0.5. */
    partAWeight?: number;
}

export interface TestOption {
    id: string;
    text: string;
    isCorrect: boolean;
    /** Image shown alongside the option text — either a public URL or a data URI */
    imageUrl?: string;
    /** Audio file played for this option (minimal pairs / "which sound") — either a public URL or a data URI */
    audioUrl?: string;
    /** Option text read aloud by the browser voice when no audioUrl is set */
    spokenText?: string;
    /** Why this option is right or wrong; shown to a student who picked it, only in practice mode */
    feedback?: string;
}

/** A left/right pair for matching questions; correct match is left.id === right pair's id */
export interface MatchingPair {
    id: string;
    left: string;
    right: string;
    /** Picture shown with the left-hand item (the right-hand side lives in a dropdown, which cannot show one) */
    leftImageUrl?: string;
}

/** A shared answer column of a matrix question (e.g. True / False / Doesn't say, or A / B / C) */
export interface MatrixColumn {
    id: string;
    text: string;
}

/** One statement of a matrix question and the column that answers it */
export interface MatrixRow {
    id: string;
    text: string;
    correctColumnId: string;
    /** Multi-select grids: every column that applies (may be empty: "none of these"). */
    correctColumnIds?: string[];
}

/** A form column of a paradigm table (e.g. infinitive, past simple, past participle, meaning) */
export interface ParadigmColumn {
    id: string;
    label: string;
    /** Grammar item this column tests (one of the question's grammar links); its gaps count as evidence for it. */
    grammarItemId?: string;
}

/** One cell of a paradigm table: shown to the student when `given` is set, otherwise a gap scored against `accept` */
export interface ParadigmCell {
    given?: string;
    /** Accepted answers for a gap; matched like a typed cloze gap (answerTolerance applies) */
    accept?: string[];
}

/** One lexeme of a paradigm table, with a cell per column id (a missing cell is an unscored gap with no answer) */
export interface ParadigmRow {
    id: string;
    cells: Record<string, ParadigmCell>;
}

/** An item for ordering questions; array order in TestQuestion.orderItems defines the correct order */
export interface OrderItem {
    id: string;
    text: string;
    imageUrl?: string;
}

export type TestOrderItem = OrderItem;

/** A bucket for categorize questions */
export interface TestCategory {
    id: string;
    label: string;
}

/** An item for categorize questions; categoryId is the correct bucket */
export interface CategorizeItem {
    id: string;
    text: string;
    categoryId: string;
    imageUrl?: string;
}

/** One idea a marking-points answer must contain; `accept` holds the phrasings that count as it. */
export interface MarkingPointSpec {
    id: string;
    accept: string[];
    /** Short teacher-facing name shown in the queue and item analysis; the first phrasing when absent. */
    label?: string;
    /** Grammar item this point tests (one of the question's grammar links). */
    grammarItemId?: string;
}

export interface TestSection {
    id: string;
    title: string;
    /** Reading passage / stimulus shown above the section's questions — rich-text HTML */
    content?: string;
    /** Shared listening clip for the whole section, played once above its questions (vs. per-question TestQuestion.audioUrl) */
    audioUrl?: string;
    /** Play limit for the section clip (e.g. 2 as in Cambridge exams); unlimited when absent */
    maxPlays?: number;
    /** Stimulus read aloud by the browser voice instead of an uploaded clip — voices differ per device, so upload a clip for graded tests */
    spokenText?: string;
    /** Listening transcript, revealed after submission in practice mode */
    transcript?: string;
    /** Target CEFR level this section is written at, for placement-test routing and result estimation */
    cefrLevel?: CefrLevel;
    /** BCP-47 base code of the language this section's content is written in — overrides the test default for read-aloud voices and `lang` attributes (#956). Unset inherits. */
    contentLanguage?: string;
    /** Deterministic branching rule for placement tests (roadmap Phase 25.1): scoring at/above the threshold on this section routes to passSectionId, otherwise failSectionId */
    routing?: {
        thresholdPct: number;
        passSectionId: string;
        failSectionId: string;
    };
}

/** One turn of a dialogue; the gap turn is the one the student fills. */
export interface DialogueTurn {
    id: string;
    speaker: string;
    text?: string;
    isGap?: boolean;
}

export interface DialogueSpec {
    situation: string;
    turns: DialogueTurn[];
}

export interface TestQuestion {
    id: string;
    prompt: string;
    type: TestQuestionType;
    points: number;
    /** Answer options — for multiple-choice (single correct) and multiple-response (one or more correct) questions */
    options?: TestOption[];
    /** Model answer used for exact-match auto-scoring of short-answer questions */
    expectedAnswer?: string;
    /** Accepted alternative answers for exact-match auto-scoring of short-answer questions; supersedes expectedAnswer when set */
    expectedAnswers?: string[];
    /** Answers a teacher graded below full marks from the grading queue, each with the points it earned; checked after expectedAnswers */
    partialAnswers?: { answer: string; points: number }[];
    /** Cloze types: wrong gap answers a teacher graded in the queue, each earning `credit` (0–1) of that gap's worth */
    gapPartials?: { gap: number; answer: string; credit: number }[];
    /** Correct value for numeric questions; response is scored correct within ± numericTolerance */
    expectedNumericValue?: number;
    /** Accepted margin of error around expectedNumericValue (default 0 = exact match) */
    numericTolerance?: number;
    /** Accepted margin as a percentage of expectedNumericValue; the wider of this and numericTolerance applies */
    numericTolerancePercent?: number;
    /** Unit shown next to the numeric answer box (display only, never scored) */
    numericUnit?: string;
    /** Custom wording for the two true-false buttons (e.g. Yes / No); blank falls back to True / False */
    trueLabel?: string;
    falseLabel?: string;
    /** Show multiple-choice / multiple-response options in a per-student shuffled order (default: authored order) */
    shuffleOptions?: boolean;
    /** With shuffleOptions: keep the last option last (e.g. "None of the above") */
    pinLastOption?: boolean;
    /** Extra right-hand choices with no left-hand partner, for matching questions */
    matchingDistractors?: string[];
    /** Correct answer for true-false questions */
    correctBoolean?: boolean;
    /** Statements for matrix questions, each answered by picking one of matrixColumns */
    matrixRows?: MatrixRow[];
    /** Shared answer columns for matrix questions */
    matrixColumns?: MatrixColumn[];
    /** Matrix: students tick every column that applies per row; the response is Record<rowId, columnId[]> */
    matrixMultiSelect?: boolean;
    /** Multi-select matrix: 'per-cell' (default) credits each cell like a multiple-response option, 'per-row' only exactly right rows */
    matrixScoring?: 'per-cell' | 'per-row';
    /** For 'paradigm-table': the form columns, left to right */
    paradigmColumns?: ParadigmColumn[];
    /** For 'paradigm-table': one row per lexeme; given cells are shown, every other cell is a gap */
    paradigmRows?: ParadigmRow[];
    /** For 'translation': per chunk (by position, as in the first accepted answer), the grammar item it tests; '' for none */
    translationChunkGrammarIds?: string[];
    /** For 'paradigm-table': 'per-cell' (default) credits each right gap, 'per-row' credits a row only when every gap in it is right */
    paradigmScoring?: 'per-cell' | 'per-row';
    /** Cloze types: rich-text (HTML) instructions or context shown above the gap text */
    clozeIntro?: string;
    /** Cloze: relative worth of each gap in order (default 1 each). Ignored when its length no longer matches the gap count. */
    gapWeights?: number[];
    /** Extra tiles with no gap, for cloze-bank questions */
    bankDistractors?: string[];
    /** cloze-bank: every tile can fill at most one gap (default true) */
    bankUniqueUse?: boolean;
    /** Pairs for matching questions */
    matchingPairs?: MatchingPair[];
    /** Items in correct order for ordering questions */
    orderItems?: OrderItem[];
    /** Buckets for categorize questions */
    categories?: TestCategory[];
    /** Items to sort into categories for categorize questions */
    categorizeItems?: CategorizeItem[];
    /** Raw passage text with [[...]] marking selectable fragments, for hot-text questions */
    hotTextPassage?: string;
    /** Indices (into the parsed fragment list) of fragments that are correct to select, for hot-text questions */
    hotTextCorrectIndices?: number[];
    /**
     * Whether multi-part question types award proportional credit for
     * partially-correct answers (true, default) or only full points when
     * every part is correct (false).
     */
    partialCredit?: boolean;
    /** Opt-in leniencies for typed answers on short-answer and cloze (see AnswerTolerance in testScoring.ts) */
    answerTolerance?: AnswerTolerance;
    /** Short answer typed in IPA through a symbol palette; both sides are normalised before matching. */
    ipaInput?: boolean;
    ipaTolerance?: IpaTolerance;
    /** Set on an auto-generated easier copy of another question (e.g. a cloze variant), so the builder can trace it back */
    variantOfQuestionId?: string;
    linkedStandards?: LinkedStandard[];
    /** CEFR Can-Do statements linked to this question */
    linkedCefrDescriptors?: LinkedCefrDescriptor[];
    /** IB Learner Profile, Bloom's Taxonomy, or grammar descriptors linked to this question (see CefrPickerModal) */
    frameworkDescriptors?: LinkedFrameworkDescriptor[];
    /** Section this question belongs to */
    sectionId?: string;
    /** BCP-47 base code of the language this question is written in — overrides the section and test defaults for read-aloud voices and `lang` attributes (#956). Unset inherits. */
    contentLanguage?: string;
    /** Image shown above the answer area — either a public URL or a data URI */
    imageUrl?: string;
    /** Audio shown above the answer area — either a public URL or a data URI; for listening practice/tests */
    audioUrl?: string;
    /** Optional hint shown on student request */
    hint?: string;
    /** References GrammarItem.id (src/data/grammarStandards.ts) — tags which grammar point this question drills, for the grammar recommendation engine. */
    linkedGrammarItemId?: string;
    /** Multiple grammar tags for questions drilling several points at once (e.g. punctuation + capitals). When present, takes precedence over linkedGrammarItemId; linkedGrammarItemId mirrors ids[0] for back-compat. */
    linkedGrammarItemIds?: string[];
    /** Shown to the student after submission, only when the test's mode is 'practice' — keeps assessment-mode answer secrecy intact */
    explanation?: string;
    /** For 'audio-response' questions: recording cap in seconds (default 60 in the UI). */
    maxRecordingSeconds?: number;
    /** For 'open' and 'audio-response' questions: the rubric the teacher scores this answer with; the rubric total maps to the question's points */
    rubricId?: string;
    /** For 'audio-response' questions: preparation countdown before recording starts automatically */
    prepSeconds?: number;
    /** For 'audio-response' questions: cue-card bullet prompts shown during prep and recording */
    cueBullets?: string[];
    /** Play limit for this question's audio clip; unlimited when absent */
    maxPlays?: number;
    /** Stimulus read aloud by the browser voice instead of an uploaded clip */
    spokenText?: string;
    /** Listening transcript, revealed after submission in practice mode */
    transcript?: string;
    /** For 'error-correction': passage where each selectable fragment is `[[text]]` (not an error) or `[[wrong|right|other right…]]` (an error and its accepted corrections) */
    errorPassage?: string;
    /** For 'error-correction' and 'proofread': each fragment picked or mark placed that is not on an error costs one mark (off by default) */
    penaliseFalsePicks?: boolean;
    /** For 'proofread': a passage where each error is `[[printed|correction|other correction]]{sp,del}` — the symbols that mark it. Students receive plain text. */
    proofPassage?: string;
    /** For 'sentence-builder': accepted sentences; the first is split into word tiles */
    sentenceTargets?: string[];
    /** For 'sentence-builder': the shuffled tiles shown to the student — set by the server in place of sentenceTargets so the answer isn't shipped */
    sentenceTiles?: string[];
    /** For 'sentence-builder': 'longest-run' (default) gives credit for the longest correctly ordered run of tiles, 'all-or-nothing' only for the full sentence */
    builderScoring?: 'longest-run' | 'all-or-nothing';
    /** For 'sentence-builder': what the tiles are — words (default), the letters of one word, or its syllables (marked with hyphens: "pho-to-graph"). Letters and syllables are scored letter by letter. */
    builderUnit?: 'word' | 'letter' | 'syllable';
    /** For 'key-word-transformation': the word the student must use unchanged */
    keyWord?: string;
    /** For 'key-word-transformation': sentence combining — the two or three sentences the student joins into one with the key word (a linker), shown in place of the first sentence. Present (even empty) means the mode is on; there is then no word limit unless `answerWordLimit` is set. */
    combineSources?: string[];
    /** For 'key-word-transformation': the second sentence, with a run of 3+ underscores where the answer goes */
    gappedSentence?: string;
    /** For 'key-word-transformation': allowed answer length in words, key word included (default 2–5, none for sentence combining); anything outside scores 0 */
    answerWordLimit?: { min: number; max: number };
    /** For 'cloze' (open): the exam rule "no more than N words (and/or a number)" for every gap; an answer over it scores 0 for that gap. */
    gapWordLimit?: GapWordLimit;
    /** For 'cloze': how the passage is shown — running text (default), notes (one line per point) or a table (lines split into cells at `|`). Display only. */
    clozeLayout?: ClozeLayout;
    /** For 'translation': the sentence to translate, shown to the student (rich text allowed). The accepted translations are `expectedAnswers`, chunked with `//`, with `[[a|b]]` alternatives inside a chunk. */
    translationSource?: string;
    /** For 'translation': BCP-47 language of the source sentence, for its `lang` and read-aloud voice; the answer is in the question's content language. Same language for a rewrite. */
    translationSourceLanguage?: string;
    /** For 'translation': false lets the chunks appear in any order (meaning-focused L2→L1 items); default true. */
    chunksOrdered?: boolean;
    /** For 'marking-points': the ideas a written answer earns marks for, each in any of its accepted phrasings, found in any order. */
    markingPoints?: MarkingPointSpec[];
    /** For 'marking-points': "any N of these" — the most points that count; unset means every point. */
    markingMax?: number;
    /** For 'can-do-rating': the Can-Do statements the student rates on the four-point confidence scale; the response is a JSON Record<descriptorId, ConfidenceLevel>. Never scored. */
    canDoDescriptors?: LinkedCefrDescriptor[];
    /** For 'rating-scale': the statements and the scale; the response is JSON { ratings: Record<statementId, 1..points>, comments?: Record<statementId, string> }. Never scored. */
    ratingScale?: RatingScaleSpec;
    /** For 'two-part': part A's choice and part B's reason or evidence; the response is JSON { a, b } (see TwoPartResponse). */
    twoPart?: TwoPartQuestion;
    /** For 'vocab-checklist': the words, real and made-up, in the order shown; the response is a JSON Record<itemId, boolean> ("I know this word"). */
    vocabChecklistItems?: VocabChecklistItem[];
    /** For 'read-aloud': the passage the student reads aloud, plain text; the teacher marks miscues on its words. */
    readAloudPassage?: string;
    /** For 'read-aloud': seconds of reading the rate is measured over and the recording is capped at; 60 is the CBM standard. */
    readAloudTimeLimit?: number;
    /**
     * For 'dictogloss': seconds for the listening-and-notes phase, after which the notes are hidden and the
     * student writes the text; unset lets the student move on when ready. The text is the question's audio
     * (audioUrl, or spokenText read by the browser), and its content ideas are `markingPoints`.
     */
    dictoglossNotesSeconds?: number;
    /**
     * For 'dictogloss': 'text' turns it into a mediation task: the source stays visible (the section passage,
     * which can be in another language) and there is no notes phase. Absent means 'audio'.
     */
    dictoglossSource?: 'audio' | 'text';
    /** For a mediation dictogloss: the communicative situation and what must be passed on. */
    mediationTask?: string;
    /**
     * For 'image-label': the zones on the question image (`imageUrl`), in the order they are numbered. The
     * response is a JSON Record<zoneId, label> in labels mode, a JSON array of zone ids in hotspot mode.
     */
    imageLabelZones?: ImageLabelZone[];
    /** For 'image-label' in labels mode: labels offered that belong on no zone. */
    imageLabelDistractors?: string[];
    /** For 'image-label': 'labels' (default) or 'hotspot'. */
    imageLabelMode?: ImageLabelMode;
    /** For 'image-label', student copy only: the labels to choose from, sent in place of each zone's key. */
    imageLabelLabels?: string[];
    /** For 'number-line': the scale's ends, marker step and labels (a timeline is a scale with labels). */
    numberLine?: NumberLineScale;
    /** For 'number-line': the markers to place; the response is a JSON Record<targetId, number>. */
    numberLineTargets?: NumberLineTarget[];
    /** For 'number-line': credit per percent-absolute-error band; unset gives full credit within 5%. */
    numberLineBands?: NumberLineBand[];
    /** For 'elicited-imitation': the sentences students hear once and repeat, easiest first. */
    eiSentences?: EiSentence[];
    /** Discourse completion (multiple-choice and open): a situation and a dialogue with one turn missing. Layout only; the base type scores. */
    dialogue?: DialogueSpec;
    /** For 'rate-sample': the sample, the rubric it is scored with (frozen when set) and the teacher's reference scores. */
    rateSample?: RateSampleSpec;
    /** For 'grammaticality-judgement': the sentences, each with its verdict and (optionally) accepted rewrites. */
    gjtItems?: GjtItem[];
    /** For 'grammaticality-judgement': seconds allowed per sentence; unset means untimed. */
    gjtSecondsPerItem?: number;
    /** For 'grammaticality-judgement': after the judgements, the student rewrites the sentences judged incorrect (untimed). */
    gjtCorrect?: boolean;
    /** For 'vocab-checklist': the highest share of "yes" on pseudowords whose corrected score is trusted; default 0.25. */
    vocabFalseAlarmLimit?: number;
    /** For cloze questions: gaps are followed by a stem word, e.g. {{happiness}}(HAPPY) — enables the derived-form authoring aid (FCE/CAE Part 3) */
    wordFormation?: boolean;
    /** For 'dictation' questions: the sentence the student must write down; spoken by the browser voice when there's no audioUrl */
    dictationText?: string;
    /** Elo-style item rating for staircase placement tests, self-calibrated from response history (roadmap Phase 25.4). Defaults to `DEFAULT_ELO_RATING` when absent. */
    eloRating?: number;
}

export interface Test {
    id: string;
    name: string;
    description?: string;
    questions: TestQuestion[];
    sections?: TestSection[];
    /** Time limit for students taking the test */
    durationMinutes?: number;
    /** When true the test can only be taken inside Safe Exam Browser */
    requireSEB: boolean;
    shuffleQuestions: boolean;
    gradeScaleId?: string;
    createdAt: string;
    /** ISO-8601 deadline shown to teachers and defaulted into new assignment share links; not enforced on its own. */
    dueDate?: string;
    /** Rich-text (HTML) letterhead printed above the title on the exam booklet and A4 preview, e.g. school name and logo line */
    printHeader?: string;
    /** Rich-text (HTML) instructions printed under the name box, before the first question */
    printIntro?: string;
    /** Rich-text (HTML) footer printed after the last question */
    printFooter?: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    /** Manual sort position in list views (TestListPage, Activity Dashboard); undefined sorts last by createdAt */
    displayOrder?: number;
    /** Folder this test is filed under in TestListPage; undefined means it sits in the full list */
    folderId?: string;
    /** ISO timestamp set when the test was archived; presence hides it from lists and portals while results are kept. */
    archivedAt?: string;
    /** Own sharing setting; undefined inherits from the folder chain and the owner's default */
    sharing?: MaterialSharing;
    /** 'assessment' (default when unset, for back-compat with existing tests) is graded/due-dated as today; 'practice' is ungraded, retakeable, and feeds a separate practice-progress view instead of the graded CEFR chart; 'placement' presents sections sequentially via routing rules and produces a provisional CEFR estimate instead of a graded score (roadmap Phase 25) */
    mode?: 'practice' | 'assessment' | 'placement';
    /** Only meaningful for mode: 'placement'. 'mst' (default when unset) is the branching-sections engine (routing rules, roadmap 25.1); 'staircase' is the per-question adaptive ladder (roadmap 25.3) — sections become CEFR-level question pools instead of routing stages; 'generator' pulls questions live from the question bank at runtime instead of a pre-authored pool, server-authoritative (roadmap 27.1). */
    placementEngine?: 'mst' | 'staircase' | 'generator';
    /** Config for a live-generated placement run (roadmap 27.1). Only meaningful when placementEngine === 'generator'. sections/questions stay empty for this engine — every question is pulled from the bank at runtime via the next-placement-question edge function. */
    generatorConfig?: GeneratorConfig;
    /** When true, students may submit more than one StudentTest attempt (only meaningful for mode: 'practice') */
    allowMultipleAttempts?: boolean;
    /** Target CEFR level for this test/practice set (e.g. 'B1' for a listening comprehension set) */
    cefrTargetLevel?: CefrLevel;
    /** Which language skill this test primarily assesses; question-level linkedCefrDescriptors refine this, same precedence as RubricCriterion.cefrSkill overriding Rubric.cefrSkill */
    cefrSkill?: CefrSkill;
    /** Which Phase 16 practice category a practice-mode test belongs to — grammar isn't itself a CefrSkill, so this is separate from cefrSkill above. */
    contentArea?: 'listening' | 'reading' | 'grammar';
    /** BCP-47 base code ('en', 'fr', …) of the language the test content is written in — drives read-aloud voice selection. Defaults to English; must NOT fall back to the student's UI language (which is Dutch for most, and would read English passages with a Dutch voice). */
    contentLanguage?: string;
    /** How points turn into a grade; absent means `{ type: 'scale' }` (the grade scale from gradeScaleId). */
    gradingNorm?: TestGradingNorm;
    /** Decimals shown for numeric (1–10) norms; defaults to 1. */
    gradeDecimals?: 0 | 1 | 2;
    /** Lowest passing grade for numeric norms; defaults to 5.5. */
    passGrade?: number;
    /** Created from the score sheet for a paper test: questions are only labels + max points, and the test can't be assigned or taken online. */
    scoreOnly?: boolean;
    /** Treat confident auto-scores (option questions, numeric and short answers with an answer model) as final, so only the rest reaches the grading queue. Absent means on. */
    autoConfirmScores?: boolean;
    /**
     * Number of parallel paper versions (1–4; unset/1 = a single version). Each student is assigned
     * one deterministically from their id, and choice options are shown in that version's seeded
     * order in the runner, the printed paper and the scan. Content and points are identical, so
     * results stay comparable across versions.
     */
    versionCount?: number;
    /**
     * Certainty rating on closed questions: 'report' only records how sure each student was;
     * 'cbm' also applies certainty-based marking (a sure wrong answer costs points). Unset is off,
     * and placement tests never ask.
     */
    confidenceMode?: ConfidenceMode;
}

/** One row of a points → grade norm table: the grade per tier column for scores of at least `minPoints`. */
export interface TestNormTableRow {
    minPoints: number;
    /** Keyed by TestNormTier.id; a number is a 1–10 grade, a string a label such as IO, B or E. */
    grades: Record<string, number | string>;
}

export type TestGradingNorm =
    | { type: 'scale' }
    /** Dutch CvTE N-term: grade = 9·S/L + N, with the CvTE boundary corrections. */
    | { type: 'nterm'; n: number }
    /** Points needed for the pass grade; linear from 1 at 0 points through the pass grade to 10 at full marks. */
    | { type: 'caesura'; passPoints: number }
    /** Lookup table with one grade column per school year / VO track; a tier with no year applies to everyone. */
    | { type: 'table'; tiers: TestNormTier[]; rows: TestNormTableRow[] };

/** A norm-table column: like RubricTier, but the year is optional so one column can apply to everyone. */
export interface TestNormTier {
    id: string;
    year?: SchoolYear;
    track?: VoTrack;
    label?: string;
    /** For label columns: the lowest label that counts as sufficient (e.g. 'B'); unset means no pass mark. */
    passFrom?: string;
}

/** Config for the live/adaptive placement generator (roadmap 27.1) — teacher-set bounds the engine picks questions within, rather than a pre-authored section/pool structure. */
export interface GeneratorConfig {
    minCefrLevel: CefrLevel;
    maxCefrLevel: CefrLevel;
    /** Empty/undefined = no skill filter, pulls from all skills present in the bank. Includes 'grammar' (see QuestionBankSkill), which is a bank category rather than a CEFR proficiency skill. */
    skills?: QuestionBankSkill[];
    /**
     * Empty/undefined = no tag filter. When set, an item must carry at least one of these tags
     * (case-insensitive ANY match) in addition to satisfying the skill filter above. Lets a teacher
     * scope a run to a topic/theme (e.g. 'business', 'travel') rather than only a CEFR skill.
     */
    tags?: string[];
    minQuestions: number;
    maxQuestions: number;
    /** QuestionBankItem id (question or section) the run starts from, instead of the configured range's midpoint level. */
    starterBankItemId?: string;
}

/** A reusable test question saved outside any one test, for cross-test reuse (roadmap 24.1). */
export interface QuestionBankItem {
    id: string;
    /** Absent/'question' = a single reusable question (original 24.1 shape); 'section' = a reading/listening passage bundled with its questions (roadmap 25.3 follow-on). */
    kind?: 'question' | 'section';
    /** Structured CEFR level facet on every bank item, for reliable generator/browsing filters (in addition to the free-text tags below). */
    cefrLevel?: CefrLevel;
    /** Structured skill facet — lets the live placement generator filter the bank by skill (roadmap 27.1). Set on both a standalone question and a 'section' bundle (a reading passage's skill is 'reading', a listening clip's is 'listening'); a bundle's skill applies to the passage as a whole rather than being tracked per nested question. Accepts 'grammar' (see QuestionBankSkill) in addition to the five CEFR skills; the field name is kept for back-compat with stored data. */
    cefrSkill?: QuestionBankSkill;
    /** The question verbatim, minus its test-local sectionId (bank items aren't tied to a section). Present when kind is absent/'question'. */
    question?: Omit<TestQuestion, 'sectionId'>;
    /** A passage/stimulus bundled with its questions as one reusable unit. Present when kind === 'section'. */
    section?: {
        title: string;
        content?: string;
        audioUrl?: string;
        maxPlays?: number;
        spokenText?: string;
        transcript?: string;
        questions: Omit<TestQuestion, 'sectionId'>[];
    };
    tags: string[];
    createdAt: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}

export type ProctorEventType =
    | 'tab_switch'
    | 'copy'
    | 'paste'
    | 'cut'
    | 'battery'
    | 'heartbeat'
    | 'seb_status'
    | 'audio_play'
    // A dictogloss student closed the notes phase and started writing (value: the question id).
    | 'dictogloss_write'
    // A teacher's nudge, logged on both ends so student and teacher share one history.
    | 'nudge';

export interface ProctorEvent {
    type: ProctorEventType;
    /** ISO timestamp of when the event occurred */
    at: string;
    value?: string | number | boolean;
}

export interface TestAnswer {
    questionId: string;
    /** Selected option id (multiple-choice) or free text (short-answer / open) */
    response: string;
    /** Manually awarded points; overrides auto-scoring when present */
    pointsEarned?: number;
    /** Answered on a paper sheet but not entered during scan review: queued for a teacher instead of scoring an empty answer 0. Only meaningful while `response` is empty. */
    notTranscribed?: true;
    /** 1-based parts of a scanned bubble grid the scanner could not read (two marks, or every bubble dark) that nobody resolved in scan review: queued for a teacher instead of auto-confirmed. */
    scanUnreadParts?: number[];
    feedback?: string;
    /** Per-criterion scores when the question is graded with a rubric (TestQuestion.rubricId); pointsEarned is derived from them */
    rubricEntries?: ScoreEntry[];
    /** The rubric as it was when scored, so later edits to the rubric don't move a graded answer */
    rubricSnapshot?: Rubric;
    /** How sure the student said they were (1 unsure, 2 fairly sure, 3 sure), on a test with a confidenceMode. */
    confidence?: CertaintyLevel;
    /** 'read-aloud': the teacher's miscue marks on the passage's words. */
    readingMarks?: ReadingMark[];
    /** 'read-aloud': the index of the last word the student read in the time; unset means the whole passage. */
    lastWordIndex?: number;
    /** 'elicited-imitation': the teacher's 0–4 mark per sentence id; pointsEarned is derived from them. */
    eiMarks?: Record<string, number>;
}

/** One question asked during a staircase (roadmap 25.3) or generator (roadmap 27.1) placement run, in order taken. */
export interface StaircaseStep {
    /** The level-pool section this question was drawn from (staircase engine), or the CEFR level string itself (generator engine, which has no TestSection). */
    sectionId: string;
    level: CefrLevel;
    questionId: string;
    correct: boolean;
    /** Set when a teacher's live level nudge (roadmap 27.2) shifted the level before this step's question was picked. Display-only — computeStaircaseState's replay treats `level` normally; this only marks the step as teacher-adjusted for reporting. */
    overridden?: 'up' | 'down';
}

export interface StudentTest {
    id: string;
    testId: string;
    studentId: string;
    /** Account that last changed this result; set by the server (migration 096), never by the client */
    lastEditedBy?: string;
    answers: TestAnswer[];
    status: 'in_progress' | 'submitted' | 'graded';
    startedAt: string;
    submittedAt?: string;
    gradedAt?: string;
    /** Total points before any class-wide adjustment */
    rawTotalPoints?: number;
    /** Uniform class-wide point adjustment applied on top of rawTotalPoints */
    adjustmentPoints?: number;
    /** Audit record of the class-average adjustment applied to this submission; clearing it reverts to raw points */
    adjustment?: {
        points: number;
        appliedAt: string;
        note?: string;
    };
    /**
     * Set when the teacher reverts a class-average adjustment. Removing the two fields above reads as
     * "never adjusted" to a merge, which would let an older copy restore them; this records the clear.
     */
    adjustmentRevertedAt?: string;
    /** Proctoring events captured while the student took the test */
    events?: ProctorEvent[];
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    /** 1-based attempt count, for practice tests with allowMultipleAttempts; omitted/1 for single-attempt tests */
    attemptNumber?: number;
    /** Ids of sections actually presented, in order taken — only set for staged (routed) tests; drives path-aware scoring and the placement estimate */
    sectionPath?: string[];
    /** The full adaptive question trace — set for staircase-engine (25.3) or generator-engine (27.1) placement tests; drives path-aware scoring and the placement estimate */
    levelPath?: StaircaseStep[];
    /** Full snapshots of every question asked during a generator-engine (27.1) placement run, in `levelPath` order. Generator questions are pulled live from the question bank rather than pre-authored into `Test.questions`, so — unlike the staircase engine, whose asked questions are always found in `test.questions` — review/grading UI (TestResultsPage) needs this per-submission copy to look them up. Written once at submission time from the server-authoritative placement_sessions record. */
    askedQuestionSnapshots?: TestQuestion[];
    /** The level a generator-engine (27.1) run actually started from — the configured range's midpoint, or a teacher-preselected starter bank item's own level, clamped into range. Persisted from `placement_sessions.start_level` so `estimatePlacement()`'s client-side replay matches the server-authoritative run exactly, instead of approximating with `cefrMidpoint()` (which can disagree when a starter item started outside the midpoint). */
    placementStartLevel?: CefrLevel;
    /** Where the answers came from; 'manual' means points typed into the score sheet. Absent on older records. */
    source?: 'online' | 'import' | 'manual';
    /** Marked absent in the score sheet: kept for the record, but left out of totals, grades and analysis. */
    absent?: boolean;
    /** Parallel paper version ('A'–'D') the student actually received. Absent means not recorded — never derive it from the current `versionCount`. */
    testVersion?: string;
    /** Family members (easier-cloze variants) this attempt was given, saved at delivery so later edits to a family never change what it was scored on. Absent on older attempts, which fall back to the hash. */
    deliveredVariantIds?: string[];
    /**
     * Question ids whose score-sheet cell is flagged for a later check ("I am not sure about this
     * one yet"). It lives on the submission as a list of question ids rather than on a `TestAnswer`
     * because a manually typed cell may have no answer object to hang it on, and re-typing the
     * points must not drop the flag. `student_tests` stores the whole record in one jsonb `data`
     * column, so the list syncs and backs up with the submission and needs no migration.
     *
     * An empty array is a deliberate clear (the teacher looked and dismissed it), which is why
     * clearing writes `[]` rather than removing the field: merges treat a known value as the
     * teacher's latest word, so a stale copy cannot restore a dismissed flag. `undefined` means the
     * record predates flagging, or was written by a path that never authored this field.
     */
    reviewFlags?: string[];
}

export type TestStrengthBucket = 'strong' | 'developing' | 'weak';

/** Accuracy breakdown for a single test question, aggregated across one or more StudentTest submissions */
export interface TestQuestionBreakdown {
    questionId: string;
    /** Fraction of relevant answers that were fully correct, 0-100 */
    accuracyPct: number;
    bucket: TestStrengthBucket;
    /** Number of StudentTest answers included in the accuracy calculation */
    sampleSize: number;
}

/** Accuracy breakdown for a group of questions sharing a linked standard or CEFR descriptor */
export interface TestSkillBreakdown {
    /** Linked standard guid, CEFR descriptorId, or 'ungrouped' for questions with no link */
    groupId: string;
    /** Human-readable label — standard notation/description or CEFR descriptor text */
    label: string;
    questionIds: string[];
    accuracyPct: number;
    bucket: TestStrengthBucket;
    sampleSize: number;
}

/** Strong/weak-point summary for a test, either for a single student or aggregated across the cohort */
export interface TestStrongWeakSummary {
    studentId: string | null;
    questions: TestQuestionBreakdown[];
    skills: TestSkillBreakdown[];
}

/** Configuration for a teacher-created test assignment, encoded into the student's share code */
export interface TestAssignmentPayload {
    testId: string;
    studentId: string;
    /** Opaque teacher identifier written into submissions so the teacher can filter their own rows */
    teacherKey: string;
    requireSEB: boolean;
    durationMinutes?: number;
    createdAt: string;
    /** ISO-8601 datetime after which students can no longer submit */
    expiresAt?: string;
    /** ISO-8601 datetime before which students cannot open the assignment; unset means open at once */
    opensAt?: string;
    // ── Supabase integration (optional) ────────────────────────────────────────
    /** Teacher's Supabase project URL — when present the student page uses DB submission */
    supabaseUrl?: string;
    /** Teacher's Supabase anon key — embedded so the student's browser can connect */
    supabaseAnonKey?: string;
    /** Full test content embedded for offline use (no Supabase) — without this, an offline link cannot load its questions */
    test?: Test;
    /** Snapshot of the student's Student.readAloudAccommodation at share-link generation time (roadmap Phase 44, §6.2) — offline links have no live student record to re-check. */
    readAloudAccommodation?: boolean;
    /** Snapshot of the student's Student.timeAccommodation at share-link generation time, for the same reason as readAloudAccommodation. */
    timeAccommodation?: TimeAccommodation;
}

/** Assignment content resolved from the get-test-assignment edge function for a short-code (DB mode) share link */
export interface TestAssignmentContent {
    testId: string;
    studentId: string;
    requireSEB: boolean;
    durationMinutes: number | null;
    expiresAt: string | null;
    /** Start of the availability window; null when the assignment opens at once. */
    opensAt?: string | null;
    test: Test;
    /** The assigned student's current Student.readAloudAccommodation, resolved server-side (roadmap Phase 44, §6.2). */
    readAloudAccommodation?: boolean;
    /** The assigned student's current Student.timeAccommodation, resolved server-side. */
    timeAccommodation?: TimeAccommodation;
}

/** A teacher-created test assignment persisted to `test_assignments` so the student portal can list it, mirrors EssayAssignment */
export interface TestAssignment {
    testId: string;
    studentId: string;
    /** Opaque teacher identifier written into submissions so the teacher can filter their own rows; also the row id */
    teacherKey: string;
    /** Denormalized from Test.name so the portal never needs read access to the `tests` table */
    testName: string;
    requireSEB: boolean;
    durationMinutes?: number;
    createdAt: string;
    /** ISO-8601 datetime after which students can no longer submit */
    expiresAt?: string;
    /** ISO-8601 datetime before which students cannot open the assignment; unset means open at once */
    opensAt?: string;
    /** Denormalized from Test.mode so the portal to-do list can badge practice vs. assessment without reading `tests` */
    testMode?: Test['mode'];
    /**
     * The test's owner, when a co-teacher assigns a colleague's test. The row must belong to the
     * test owner (students can only open tests whose assignment owner matches); undefined = me.
     */
    ownerId?: string;
}

/**
 * A test or essay assignment that has not opened yet, as the portal's "Upcoming" list shows it
 * (`get_my_upcoming_assignments()`, migration 122). Carries no content: the prompt and questions
 * stay out of reach until `opensAt`.
 */
export interface StudentUpcomingAssignment {
    kind: 'test' | 'essay';
    teacherKey: string;
    studentId: string;
    title: string;
    opensAt: string;
    expiresAt: string | null;
    /** The test's duration or the essay's time limit, in minutes. */
    limitMinutes: number | null;
    /** The test a test assignment is for; null for an essay. */
    testId: string | null;
}

/** The availability window saved on one student's test assignment row. */
export interface TestAssignmentWindow {
    opensAt: string | null;
    expiresAt: string | null;
}

/** A test assignment as seen by the student portal, including their own submission status */
export interface StudentTestAssignmentSummary {
    teacherKey: string;
    testId: string;
    studentId: string;
    testName: string;
    requireSEB: boolean;
    durationMinutes: number | null;
    createdAt: string;
    expiresAt: string | null;
    submission: { status: StudentTest['status']; submittedAt: string | null } | null;
    testMode?: Test['mode'];
}

// ── Flashcards (vocabulary spaced repetition) ────────────────────────────────

export interface FlashcardCard {
    id: string;
    /** The front as plain text — always set, also for a formatted card (search, insights and question generation read it). */
    front: string;
    back: string;
    /** The front as sanitised-on-render TipTap HTML, set only when the rich editor added formatting. */
    frontHtml?: string;
    backHtml?: string;
    example?: string;
    /** Pronunciation respelling or IPA, e.g. "/əˈbandən/" — surfaced in the study view (vocabulary decks). */
    phonetic?: string;
    /** Part of speech, e.g. "noun", "verb (irregular)" — surfaced in the study view (vocabulary decks). */
    partOfSpeech?: string;
    cefrLevel?: CefrLevel;
    /** Academic standards linked through the "Link standard" picker. */
    linkedStandards?: LinkedStandard[];
    /** CEFR Can-Do descriptors linked through the "Link CEFR / framework" picker. */
    linkedCefrDescriptors?: LinkedCefrDescriptor[];
    /** Grammar, IB, Bloom's and SLO chips from the same picker; the grammar chips are the source of the grammar ids. */
    frameworkDescriptors?: LinkedFrameworkDescriptor[];
    /** Every GrammarItem.id the card practises, derived from the grammar chips (see `withGrammarIds`). */
    linkedGrammarItemIds?: string[];
    /**
     * The first of `linkedGrammarItemIds`. Cards from before multi-tagging carry only this, set by the
     * old per-card grammar dropdown; `getLinkedGrammarIds` still reads it.
     */
    linkedGrammarItemId?: string;
}

export type FlashcardStylePresetId = 'classic' | 'index-card' | 'chalkboard' | 'bold' | 'storybook' | 'night';

/** A vendored font family (public/fonts) or a system stack; 'theme' follows the app's UI font. */
export type FlashcardStyleFont =
    | 'theme'
    | 'Inter'
    | 'Nunito'
    | 'Lato'
    | 'Bricolage Grotesque'
    | 'Playfair Display'
    | 'Special Elite'
    | 'Courier Prime'
    | 'Georgia';

/** How a deck's cards look in practice mode. Every field is set: a style is a preset, perhaps adjusted. */
export interface FlashcardStyle {
    /** The preset this style started from, kept after adjustments so the picker can mark it as edited. */
    presetId: FlashcardStylePresetId;
    /** Hex colours; absent = the app theme's card colours, so the card follows light and dark mode. */
    colors?: { background: string; text: string; accent: string };
    font: FlashcardStyleFont;
    textSize: 'small' | 'medium' | 'large';
    align: 'center' | 'start';
    corners: 'square' | 'rounded' | 'round';
    border: 'none' | 'thin' | 'thick';
    pattern: 'none' | 'lines' | 'grid' | 'dots';
    /** Set when the style was applied from one of the teacher's saved styles; the deck keeps its own copy. */
    savedStyleId?: string;
}

/** A card style a teacher saved under a name of their own. */
export interface SavedFlashcardStyle {
    id: string;
    name: string;
    style: FlashcardStyle;
}

export interface FlashcardDeck {
    id: string;
    name: string;
    description?: string;
    cards: FlashcardCard[];
    /** Card look in practice mode; absent = the classic preset. */
    cardStyle?: FlashcardStyle;
    createdAt: string;
    updatedAt?: string;
    /** 'vocabulary' (default when unset, for back-compat) or 'grammar' — controls copy framing and grammar-recommendation matching. */
    deckKind?: 'vocabulary' | 'grammar';
    /**
     * Set on a deck a student authored in their portal (Phase 41.4). Teacher decks leave this
     * unset. Private to the student unless `sharedWithTeacher` is true — teacher deck lists filter
     * these out. In Supabase this maps to the `flashcard_decks.student_id` column.
     */
    ownerStudentId?: string;
    /** A student-owned deck the student pushed to their teacher's library (Phase 41.4). */
    sharedWithTeacher?: boolean;
    /** Folder this deck is filed under in the teacher's Flashcards list; undefined = full list. */
    folderId?: string;
}

/** One row per assigned student, keyed `${deckId}:${studentId}` (same composite pattern as EssayAssignment) */
export interface FlashcardAssignment {
    deckId: string;
    studentId: string;
    /** Denormalized from FlashcardDeck.name so the portal list renders without reading `flashcard_decks` */
    deckName: string;
    cardCount: number;
    createdAt: string;
}

/** Serialized ts-fsrs Card — dates as ISO strings so the whole record round-trips through JSON/jsonb */
export interface FlashcardCardState {
    due: string;
    stability: number;
    difficulty: number;
    /** Only on records written before ts-fsrs 6, which dropped the field; never read. */
    elapsed_days?: number;
    scheduled_days: number;
    learning_steps: number;
    reps: number;
    lapses: number;
    state: number;
    last_review?: string;
}

/** A student's spaced-repetition state for one deck: one row per (deck, student) */
export interface FlashcardReview {
    /** `${deckId}:${studentId}` */
    id: string;
    deckId: string;
    studentId: string;
    cardStates: Record<string, FlashcardCardState>;
    updatedAt: string;
}

// ── News Flashes (curated links/resources, 16.4) ─────────────────────────────

export type NewsFlashKind = 'article' | 'book' | 'video';
export type NewsFlashLinkedResourceType = 'flashcardDeck' | 'test' | 'rubric';

export interface NewsFlash {
    id: string;
    title: string;
    /** Short teaser shown in list/timeline rows and search results */
    summary: string;
    /** Full rich-text article body (TipTap HTML), shown when a reader opens the flash */
    content?: string;
    url?: string;
    kind: NewsFlashKind;
    tags: string[];
    cefrLevel?: CefrLevel;
    linkedResourceType?: NewsFlashLinkedResourceType;
    linkedResourceId?: string;
    createdAt: string;
    updatedAt?: string;
}

/** One row per (flash, student) read event, id = '<flashId>:<studentId>' (same composite pattern as FlashcardReview) */
export interface NewsFlashRead {
    id: string;
    flashId: string;
    studentId: string;
    readAt: string;
}

/** A student's completed test, encoded into a submission code for the teacher to import */
export interface TestSubmissionPayload {
    testId: string;
    studentId: string;
    teacherKey: string;
    answers: TestAnswer[];
    startedAt: string;
    submittedAt: string;
    events?: ProctorEvent[];
    /** Ids of sections actually presented, in order — only set for staged (placement) tests */
    sectionPath?: string[];
    /** The full adaptive question trace — only set for staircase-engine placement tests */
    levelPath?: StaircaseStep[];
    /** Parallel paper version ('A'–'D') the student was shown; absent when the test has no versions */
    testVersion?: string;
    /** Family members the student was given; see `StudentTest.deliveredVariantIds` */
    deliveredVariantIds?: string[];
}

/** A student's completed essay, encoded into a submission code for the teacher to import */
export interface EssaySubmission {
    id: string;
    assignmentRubricId: string;
    assignmentStudentId: string;
    teacherKey: string;
    contentHtml: string;
    wordCount: number;
    submittedAt: string;
    /** Present when the assignment defined word limits; null/absent means no limits were set */
    wordLimitStatus?: 'ok' | 'under' | 'over' | null;
    /** Proctoring events captured while the student wrote this essay */
    events?: ProctorEvent[];
}

// ─── Live writing sessions (Phase 43) ────────────────────────────────────────

/**
 * A teacher-run, in-class writing session. Transient by design: it holds the prompt, who joined,
 * the text written per round and the peer votes. "Send to grading" later turns the roster's
 * student_id into ordinary essay submissions, which is the only link to the grading pipeline.
 */
export type LiveWritingSessionStatus = 'draft' | 'lobby' | 'writing' | 'voting' | 'finals' | 'closed';
export type LiveWritingTimerState = 'idle' | 'running' | 'paused' | 'ended';
export type LiveWritingSelfRating = 'happy' | 'neutral' | 'unhappy';
export type LiveWritingVoteChoice = 'a' | 'b';

export interface LiveWritingSession {
    id: string;
    classId: string;
    title: string;
    prompt: string;
    imagePath?: string;
    status: LiveWritingSessionStatus;
    joinCode: string;
    joinCodeExpiresAt?: string;
    roundCount: number;
    currentRound: number;
    minutesPerRound: number;
    minWords: number;
    maxWords?: number;
    /** Teacher-authored hints only; never generated. */
    scaffoldEnabled: boolean;
    scaffoldPrompts: string[];
    /** Progress framing only: words written and hand-ins, never quality. */
    liveLeaderboard: boolean;
    lockAfterStart: boolean;
    /** When false, ending writing skips voting and goes straight to finals. */
    peerVoting: boolean;
    /** Signed-in portal students may join with the code and skip the name picker. */
    portalJoin: boolean;
    votesOpen: boolean;
    /** Server-authoritative countdown for the projector and, later, student clients. */
    timerState: LiveWritingTimerState;
    timerEndsAt?: string;
    /** Frozen remainder while paused, in milliseconds. */
    timerRemainingMs: number;
    showProgressBoard: boolean;
    createdAt: string;
    updatedAt: string;
    startedAt?: string;
    endedAt?: string;
}

export interface LiveWritingParticipant {
    id: string;
    sessionId: string;
    studentId: string;
    displayName: string;
    joinedAt: string;
    lastSeenAt: string;
}

export interface LiveWritingTimerSnapshot {
    status: LiveWritingSessionStatus;
    timerState: LiveWritingTimerState;
    endsAt?: string;
    remainingMs: number;
    serverNow: string;
    currentRound: number;
    roundCount: number;
    minutesPerRound: number;
    showProgressBoard: boolean;
}

export interface LiveWritingRosterEntry {
    studentId: string;
    name: string;
}

/** What the join RPC hands a student: a participant id plus the secret token for save/vote RPCs. */
export interface LiveWritingJoin {
    participantId: string;
    joinToken: string;
    title: string;
    status: LiveWritingSessionStatus;
    currentRound: number;
    roundCount: number;
    minutesPerRound: number;
    minWords: number;
    maxWords?: number;
    scaffoldEnabled: boolean;
}

/** The student's own view of a live session; response text is only ever this participant's. */
export interface LiveWritingStudentState {
    sessionId: string;
    participantId: string;
    displayName: string;
    sessionTitle: string;
    status: LiveWritingSessionStatus;
    timerState: LiveWritingTimerState;
    endsAt?: string;
    remainingMs: number;
    serverNow: string;
    currentRound: number;
    roundCount: number;
    minutesPerRound: number;
    minWords: number;
    maxWords?: number;
    prompt: string;
    imagePath?: string;
    imageUrl?: string;
    scaffoldEnabled: boolean;
    scaffoldPrompts: string[];
    peerVoting: boolean;
    responseRound?: number;
    contentHtml: string;
    wordCount: number;
    cefrEstimate?: CefrLevel;
    handedInAt?: string;
    selfRating?: LiveWritingSelfRating;
    selfNote?: string;
}

/** The two anonymous texts a participant may compare, plus their own self-check state. */
export interface LiveWritingVoteState {
    status: LiveWritingSessionStatus;
    currentRound: number;
    roundCount: number;
    peerVoting: boolean;
    votesOpen: boolean;
    selfRating?: LiveWritingSelfRating;
    selfNote?: string;
    hasPair: boolean;
    voted: boolean;
    optionAHtml?: string;
    optionBHtml?: string;
    optionAWordCount: number;
    optionBWordCount: number;
}

/** Teacher-only vote roll-up. Students never receive voter or count data. */
export interface LiveWritingVoteResult {
    participantId: string;
    displayName: string;
    selfRating?: LiveWritingSelfRating;
    selfNote?: string;
    votedForParticipantId?: string;
    votedForName?: string;
    votesReceived: number;
    hasPair: boolean;
}

export interface LiveWritingFinalText {
    participantId: string;
    studentId: string;
    displayName: string;
    contentHtml: string;
    wordCount: number;
    cefrEstimate?: CefrLevel;
    selfRating?: LiveWritingSelfRating;
    selfNote?: string;
    votesReceived: number;
    hidden: boolean;
    handedInAt?: string;
    gradingAssignmentId?: string;
    gradingSubmissionId?: string;
}

export type LiveWritingRoundLogAction = 'voting_opened' | 'voting_closed' | 'voting_reopened';

export interface LiveWritingRoundLogEntry {
    id: string;
    roundIndex: number;
    action: LiveWritingRoundLogAction;
    detail: Record<string, unknown>;
    createdAt: string;
}

// ─── Audit log ───────────────────────────────────────────────────────────────

export type AuditCategory = 'admin' | 'grade' | 'export' | 'auth';

export interface AuditRow {
    id: string;
    actor_id: string | null;
    category: AuditCategory;
    action: string;
    entity_type: string | null;
    entity_id: string | null;
    details: Record<string, unknown> | null;
    created_at: string;
    /** Embedded actor profile (audit_logs.actor_id → profiles), when the reader may see it. */
    actor?: { display_name: string | null; email: string | null } | null;
}

export type ActivityKind = 'rubric' | 'test' | 'essay';

export interface ActivityRow {
    kind: ActivityKind;
    id: string;
    name: string;
}

export interface CellData {
    submittedCount: number;
    /** Graded pieces of work in this activity × class cell. */
    gradedCount: number;
    totalStudents: number;
    isLinked: boolean;
    /** Average percentage across graded work; absent when nothing has been graded. */
    averageScore?: number;
    /** Most common achieved CEFR level in this cell. */
    mostCommonCefrLevel?: CefrLevel;
    /** Achieved-level distribution used by the year summary. */
    cefrLevelCounts?: Partial<Record<CefrLevel, number>>;
    /** The level set on the activity itself, shown beside the achieved level. */
    setCefrLevel?: CefrLevel;
}

// ─── Essay text statistics (deterministic, no AI) ─────────────────────────────

export type TransitionCategory = 'addition' | 'contrast' | 'cause' | 'sequence' | 'example' | 'conclusion';

export interface ReadabilityStats {
    fleschReadingEase: number;
    fleschKincaidGrade: number;
    description: string;
}

export interface EssayTextStats {
    wordCount: number;
    sentenceCount: number;
    avgWordsPerSentence: number;
    /** Words per sentence, in text order */
    sentenceLengths: number[];
    sentenceLengthVariance: number;
    sentenceLengthStdDev: number;
    minSentenceLength: number;
    maxSentenceLength: number;
    transitions: {
        total: number;
        per100Words: number;
        byCategory: Record<TransitionCategory, number>;
        byPhrase: Record<string, number>;
    };
    /** null when the text has no words */
    readability: ReadabilityStats | null;
}

// ─── Writing trends (rule-based, no AI) ───────────────────────────────────────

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

// ─── Student Learning Paths (rule-based, no AI) ───────────────────────────────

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

// ─── Report cards ──────────────────────────────────────────────────────────────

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

// ─── Statistics query builder ────────────────────────────────────────────────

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
