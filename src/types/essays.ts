import type { ProctorEvent } from './tests';
import type { TimeAccommodation } from './roster';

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
    /** The assigned student's current Student.readAloudAccommodation, resolved server-side. */
    readAloudAccommodation?: boolean;
    /** The assigned student's current Student.timeAccommodation, resolved server-side. */
    timeAccommodation?: TimeAccommodation;
    /** The assigned student's current Student.extraTimePercent, resolved server-side. */
    extraTimePercent?: number;
}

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
    /** Snapshot of the student's Student.readAloudAccommodation at share-link generation time. */
    readAloudAccommodation?: boolean;
    /** Snapshot of the student's Student.timeAccommodation at share-link generation time. */
    timeAccommodation?: TimeAccommodation;
    /** Snapshot of the student's Student.extraTimePercent at share-link generation time. */
    extraTimePercent?: number;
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
