import type { CefrLevel, CefrSkill, LinkedCefrDescriptor, LinkedFrameworkDescriptor } from './cefr';
import type { VocabularyItem } from './languageProfile';
import type { MaterialSharing, SchoolYear, Student, VoTrack } from './roster';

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
    /** Published read-only to every teacher in the same school (migration 128). */
    sharedWithSchool?: boolean;
    /** Optional school default within the shared library; teachers can use it as their own default. */
    schoolDefault?: boolean;
    /** Transient marker for a colleague's shared row; it is never pushed back to the server. */
    schoolShared?: boolean;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}

export type ModifierType = 'percentage' | 'points' | 'level';

export interface Modifier {
    type: ModifierType;
    value: number; // negative = worse, positive = better
    reason: string;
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
    /**
     * The .docx as a `data:` URL only until the device blob store takes it (services/exportTemplateStore);
     * empty after that. Exports read the parsed fields below, never the file.
     */
    dataUrl: string;
    /** Where the uploaded .docx is in the export-templates bucket, once a push has stored it. */
    storagePath?: string;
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
    /** Published read-only to every teacher in the same school (migration 128). */
    sharedWithSchool?: boolean;
    /** Optional school default within the shared library; teachers can use it as their own default. */
    schoolDefault?: boolean;
    /** Transient marker for a colleague's shared row; it is never pushed back to the server. */
    schoolShared?: boolean;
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
    /** Key of a recording kept in this device's IndexedDB blob store (services/feedbackAudioStore)
     * until it is uploaded. Device-only: never pushed, and set instead of audioDataUrl. */
    audioBlobKey?: string;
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
    /**
     * 'second' marks a colleague's independent second marking of a teacher's grade. It is stored as
     * a peer review row (isPeerReview, gradedBy = the colleague's profile id or typed name) so the
     * moderation queue can compare it with the grade, and it never counts as a student's review.
     */
    markerRole?: 'second';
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
    /** Peer reviews written in the student portal: the PeerReviewAssignment they answer (migration 124). */
    peerAssignmentId?: string;
    /** Whether that assignment hides the reviewer's name from the reviewee. */
    peerAnonymous?: boolean;
    /** When the teacher released the review to the reviewee; a changed review loses it again. */
    peerReleasedAt?: string;
}

/** A teacher's request that one student review a classmate's work against a rubric (migration 124). */
export interface PeerReviewAssignment {
    id: string;
    rubricId: string;
    reviewerStudentId: string;
    revieweeStudentId: string;
    round: number;
    /** Hide the reviewer's name from the reviewee (the teacher always sees it). */
    anonymous: boolean;
    instructions?: string;
    dueAt?: string;
    createdAt?: string;
}

/** The rubric as a reviewer sees it: wording only, no weights or points. */
export interface PeerReviewCriterionOutline {
    id: string;
    title: string;
    description: string;
    levels: { id: string; label: string; description: string }[];
}

/** A peer review the signed-in student has been asked to write, from get_my_peer_review_assignments(). */
export interface MyPeerReviewAssignment {
    id: string;
    reviewerStudentId: string;
    rubricName: string;
    criteria: PeerReviewCriterionOutline[];
    revieweeName: string;
    round: number;
    anonymous: boolean;
    instructions?: string;
    dueAt?: string;
    /** The reviewer's own saved review, if they sent one. */
    entries?: Pick<ScoreEntry, 'criterionId' | 'levelId' | 'comment'>[];
    overallComment?: string;
    submittedAt?: string;
    releasedAt?: string;
}

/** A released classmate review of the signed-in student's work, from get_my_received_peer_reviews(). */
export interface ReceivedPeerReview {
    id: string;
    studentId: string;
    rubricId: string;
    rubricName: string;
    round: number;
    entries: Pick<ScoreEntry, 'criterionId' | 'levelId' | 'comment'>[];
    overallComment: string;
    gradedAt?: string;
    releasedAt?: string;
    /** Absent when the assignment is anonymous. */
    reviewerName?: string;
}

export interface CommentSnippet {
    id: string;
    text: string;
    tag: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}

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
