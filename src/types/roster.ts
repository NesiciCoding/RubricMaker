export interface Attachment {
    id: string;
    name: string;
    mimeType: string;
    /**
     * A base64 `data:` URL only until the bytes are moved to the IndexedDB blob store
     * (services/attachmentStore), then empty. Read the file with `loadAttachmentBlob`, never from here.
     */
    dataUrl: string;
    /** Where the file lives in the cloud `attachments` bucket, once uploaded. */
    storagePath?: string;
    /**
     * Set when the record was saved to the cloud without its file because the file was no longer on the
     * device that added it, so it exists nowhere; the viewer offers to remove the attachment.
     */
    fileLost?: boolean;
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
    /** Time accommodation: 'extra' lengthens timers and deadlines by `extraTimePercent`, 'untimed' removes the timers. Unset means the timer applies as authored. */
    timeAccommodation?: TimeAccommodation;
    /** Extra-time percentage used with `timeAccommodation: 'extra'` (1–200, default 50). */
    extraTimePercent?: number;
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

/** Role controlling which settings a user can access */
export type UserRole = 'admin' | 'teacher' | 'student';

export interface School {
    id: string;
    name: string;
    createdBy?: string;
    retentionYears: number;
    createdAt: string;
}

export interface ClassMember {
    userId: string;
    email?: string;
    displayName?: string;
    role: 'viewer' | 'editor';
}
