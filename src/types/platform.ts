import type { DigestLanguage } from '@shared/notificationEmails';
import type { SavedStatsQuery } from './analytics';
import type { CefrLevel } from './cefr';
import type { FlashcardDeck, SavedFlashcardStyle } from './flashcards';
import type { MaterialSharing, SchoolYear, UserRole } from './roster';
import type { GradeRange, Rubric, RubricFormat } from './rubric';
import type { ScanOcrSettings } from './scans';
import type { QuestionBankItem, Test } from './tests';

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
    /** Language the nightly digest email is written in. Unset keeps the bilingual Dutch + English email. */
    digestLanguage?: DigestLanguage;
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

export type NewsFlashKind = 'article' | 'book' | 'video';

export type NewsFlashLinkedResourceType = 'flashcardDeck' | 'test' | 'rubric' | 'essay' | 'liveWriting';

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
    /** ISO timestamp when students start seeing the flash; unset means immediately */
    publishAt?: string;
    /** ISO timestamp after which students no longer see the flash; unset means no expiry */
    expiresAt?: string;
    /** Class ids this flash is targeted to; unset or empty means every class */
    classIds?: string[];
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
