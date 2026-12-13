import type { SchoolYear, VoTrack } from './roster';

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
