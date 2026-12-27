import React, { useContext } from 'react';
import type { TFunction } from 'i18next';
import { markCloudHydrated } from '../services/snapshotCache';
import type {
    AppSettings,
    Attachment,
    CefrLevel,
    Class,
    ComparativeMatchup,
    CommentBankItem,
    DocumentAnalysisResult,
    DocumentComment,
    DocumentMark,
    EssayAssignment,
    EssaySubmission,
    EssayTemplate,
    ExportTemplate,
    FlashcardAssignment,
    FlashcardDeck,
    FlashcardReview,
    Folder,
    FolderKind,
    GradeScale,
    GradingTask,
    LinkedStandard,
    MasteryTarget,
    Message,
    NewMasteryTarget,
    NewsFlash,
    NewsFlashRead,
    NotificationDismissal,
    NotificationDismissalType,
    QuestionBankItem,
    QuestionBankSkill,
    Rubric,
    RubricCriterion,
    RubricVersion,
    SelfAssessment,
    SpeakingSession,
    Student,
    StudentRubric,
    StudentTest,
    Test,
    TestAssignment,
    TestAssignmentWindow,
    StudentUpcomingAssignment,
    TestQuestion,
    UserRole,
    UserTemplate,
    VocabularyItem,
    TimeAccommodation,
} from '../types';
import type { CommentAnchorPatch, MarkAnchorPatch } from '../utils/documentAnchorMapping';
import {
    StoreData,
    deleteRubricVersions,
    saveAnalysisResults,
    saveAttachments,
    saveClasses,
    saveCommentBank,
    saveComparativeMatchups,
    saveDocumentComments,
    saveDocumentMarks,
    saveEssayAssignments,
    saveEssaySubmissions,
    saveEssayTemplates,
    saveExportTemplates,
    saveFavoriteStandards,
    saveFlashcardAssignments,
    saveFlashcardDecks,
    saveFlashcardReviews,
    saveGradeScales,
    saveGradingTasks,
    saveMessages,
    saveNewsFlashReads,
    saveNewsFlashes,
    saveNotificationDismissals,
    saveFolders,
    savePeerReviews,
    saveQuestionBank,
    saveRubrics,
    saveSelfAssessments,
    saveSettings,
    saveSpeakingSessions,
    saveStandardMasteryTargets,
    saveStudentRubrics,
    saveStudentRubricsCache,
    saveStudentTests,
    saveStudents,
    saveTests,
    saveUserTemplates,
    upsertRubricVersion,
    isCollectionPersisted,
    currentPersistGeneration,
    markCollectionPersisted,
    forgetPersistedCollection,
    storageWriteFailureCount,
    storagePartialWriteCount,
    commitWatermarks,
    invalidateWatermark,
    type CollectionWatermark,
    type WithdrawnCause,
} from '../store/storage';
import { nanoid } from '../utils/nanoid';
import { dedupeStudentRubrics } from '../utils/syncMerge';
import { eraseStudentFromStore } from '../utils/eraseStudent';
import { getDb, loadDb } from '../services/database/lazyDb';
import type { DatabaseConfig, DbUser, SyncResult } from '../services/database';

/**
 * Outcome of erasing a student (#644). leftoverFiles counts files recorded in the audit log for an
 * operator; deviceFilesLeft counts this device's copies whose delete failed, which the orphan prune retries.
 */
export type StudentEraseResult = SyncResult & { leftoverFiles: number; deviceFilesLeft: number };
import { STRESS_TEST_LOGGING_ENABLED, logEvent } from '../services/logging/clientLogger';
export type { StoreData } from '../store/storage';

export interface StoreActionsCtx {
    getState: () => StoreData;
    dispatch: React.Dispatch<Action>;
}

/** Which step of the startup sequence is running while the session check is in progress. */
export type BootPhase = 'session' | 'hydrate';

export interface PlatformCtx extends StoreActionsCtx {
    showToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
    t: TFunction<'translation', undefined>;
    setLandingState: (s: 'checking' | 'show' | 'hide') => void;
    setBootPhase: (phase: BootPhase) => void;
    setShowMigrationPrompt: (b: boolean) => void;
    applyHydrated: (merged: StoreData, seedDiffBaseline: boolean) => StoreData;
}

export interface FeedbackAudioMove {
    studentRubricId: string;
    criterionId: string;
    audioDataUrl: string;
    audioBlobKey: string;
}

interface MovedBytes {
    id: string;
    dataUrl: string;
}

/** Drops the inline bytes of records that still hold exactly what was stored; null when none do. */
function dropMovedBytes<T extends { id: string; dataUrl: string }>(records: T[], moved: MovedBytes[]): T[] | null {
    const stored = new Map(moved.map((m) => [m.id, m.dataUrl]));
    let changed = false;
    const next = records.map((r) => {
        if (!r.dataUrl || stored.get(r.id) !== r.dataUrl) return r;
        changed = true;
        return { ...r, dataUrl: '' };
    });
    return changed ? next : null;
}

export type Action =
    | { type: 'SET_ALL'; payload: StoreData }
    | { type: 'MERGE_CACHED_STUDENT_RUBRICS'; payload: StudentRubric[] }
    | { type: 'ADD_RUBRIC'; payload: Rubric }
    | { type: 'UPDATE_RUBRIC'; payload: Rubric }
    | { type: 'DELETE_RUBRIC'; id: string }
    | { type: 'ARCHIVE_RUBRIC'; id: string }
    | { type: 'RESTORE_RUBRIC'; id: string }
    | { type: 'ADD_FOLDER'; payload: Folder }
    | { type: 'UPDATE_FOLDER'; payload: Folder }
    | { type: 'DELETE_FOLDER'; id: string; kind: FolderKind }
    | { type: 'ADD_STUDENT'; payload: Student }
    | { type: 'UPDATE_STUDENT'; payload: Student }
    | { type: 'DELETE_STUDENT'; id: string }
    | { type: 'RESTORE_STUDENT'; id: string }
    | { type: 'ADD_CLASS'; payload: Class }
    | { type: 'UPDATE_CLASS'; payload: Class }
    | { type: 'DELETE_CLASS'; id: string }
    | { type: 'SAVE_STUDENT_RUBRIC'; payload: StudentRubric; skipGroupFanOut?: boolean }
    | { type: 'GROUP_STUDENT_RUBRICS'; payload: StudentRubric[] }
    | { type: 'DELETE_STUDENT_RUBRIC'; id: string; scope: 'student' | 'group' }
    | { type: 'RESTORE_STUDENT_RUBRIC'; id: string }
    | { type: 'SAVE_RUBRIC_SELF_ASSESSMENT'; id: string; levels: Record<string, string | null>; reflection: string }
    | { type: 'ANONYMIZE_STUDENT'; id: string }
    | { type: 'ERASE_STUDENT'; id: string }
    | { type: 'ADD_ATTACHMENT'; payload: Attachment }
    | { type: 'DELETE_ATTACHMENT'; id: string }
    | { type: 'ATTACHMENT_BYTES_STORED'; moved: MovedBytes[] }
    | { type: 'EXPORT_TEMPLATE_BYTES_STORED'; moved: MovedBytes[] }
    | { type: 'FEEDBACK_AUDIO_STORED'; moves: FeedbackAudioMove[] }
    | { type: 'ATTACHMENT_FILE_LOST'; id: string }
    | { type: 'ADD_GRADE_SCALE'; payload: GradeScale }
    | { type: 'UPDATE_GRADE_SCALE'; payload: GradeScale }
    | { type: 'DELETE_GRADE_SCALE'; id: string }
    | { type: 'UPDATE_SETTINGS'; payload: Partial<AppSettings> }
    | { type: 'ADD_FAVORITE_STANDARD'; payload: LinkedStandard }
    | { type: 'REMOVE_FAVORITE_STANDARD'; guid: string }
    | { type: 'ADD_COMMENT_BANK_ITEM'; payload: CommentBankItem }
    | { type: 'UPDATE_COMMENT_BANK_ITEM'; payload: CommentBankItem }
    | { type: 'DELETE_COMMENT_BANK_ITEM'; id: string }
    | { type: 'RECORD_COMMENT_BANK_USAGE'; id: string }
    | { type: 'ADD_EXPORT_TEMPLATE'; payload: ExportTemplate }
    | { type: 'UPDATE_EXPORT_TEMPLATE'; payload: ExportTemplate }
    | { type: 'DELETE_EXPORT_TEMPLATE'; id: string }
    | { type: 'SAVE_PEER_REVIEW'; payload: StudentRubric }
    | { type: 'DELETE_PEER_REVIEW'; id: string }
    | { type: 'SAVE_SELF_ASSESSMENT'; payload: SelfAssessment }
    | { type: 'DELETE_SELF_ASSESSMENT'; id: string }
    | { type: 'SAVE_SPEAKING_SESSION'; payload: SpeakingSession }
    | { type: 'DELETE_SPEAKING_SESSION'; id: string }
    | { type: 'SYNC_RUBRIC_SNAPSHOT'; rubricId: string; updatedRubric: Rubric }
    | { type: 'RESTORE_RUBRIC_VERSION'; rubricId: string; snapshot: Rubric }
    | { type: 'ADD_VOCABULARY_ITEM'; rubricId: string; payload: VocabularyItem }
    | { type: 'UPDATE_VOCABULARY_ITEM'; rubricId: string; payload: VocabularyItem }
    | { type: 'DELETE_VOCABULARY_ITEM'; rubricId: string; itemId: string }
    | { type: 'DELETE_VOCABULARY_ITEMS_BATCH'; rubricId: string; itemIds: string[] }
    | { type: 'SAVE_ANALYSIS_RESULT'; payload: DocumentAnalysisResult }
    | { type: 'DELETE_ANALYSIS_RESULT'; id: string }
    | { type: 'ADD_TEST'; payload: Test }
    | { type: 'UPDATE_TEST'; payload: Test }
    | { type: 'DELETE_TEST'; id: string }
    | { type: 'ARCHIVE_TEST'; id: string }
    | { type: 'RESTORE_TEST'; id: string }
    | { type: 'SAVE_STUDENT_TEST'; payload: StudentTest }
    | { type: 'DELETE_STUDENT_TEST'; id: string }
    | { type: 'ADD_ESSAY_ASSIGNMENTS'; payload: EssayAssignment[] }
    | { type: 'UPDATE_ESSAY_GROUP'; teacherKey: string; patch: Partial<EssayAssignment>; studentIds?: string[] }
    | { type: 'DELETE_ESSAY_GROUP'; teacherKey: string }
    | { type: 'ARCHIVE_ESSAY_GROUP'; teacherKey: string }
    | { type: 'RESTORE_ESSAY_GROUP'; teacherKey: string }
    | { type: 'ADD_ESSAY_SUBMISSION'; payload: EssaySubmission }
    | { type: 'SAVE_ESSAY_TEMPLATE'; payload: EssayTemplate }
    | { type: 'DELETE_ESSAY_TEMPLATE'; id: string }
    | { type: 'ADD_GRADING_TASKS'; payload: GradingTask[] }
    | { type: 'DELETE_GRADING_TASK'; id: string }
    | { type: 'SEND_MESSAGE'; payload: Message }
    | { type: 'MARK_MESSAGE_READ_BY_TEACHER'; id: string }
    | { type: 'ADD_FLASHCARD_DECK'; payload: FlashcardDeck }
    | { type: 'UPDATE_FLASHCARD_DECK'; payload: FlashcardDeck }
    | { type: 'DELETE_FLASHCARD_DECK'; id: string }
    | { type: 'ADD_STANDARD_MASTERY_TARGET'; payload: MasteryTarget }
    | { type: 'UPDATE_STANDARD_MASTERY_TARGET'; payload: MasteryTarget }
    | { type: 'DELETE_STANDARD_MASTERY_TARGET'; id: string }
    | { type: 'ADD_FLASHCARD_ASSIGNMENTS'; payload: FlashcardAssignment[] }
    | { type: 'SAVE_FLASHCARD_REVIEW'; payload: FlashcardReview }
    | { type: 'ADD_NEWS_FLASH'; payload: NewsFlash }
    | { type: 'UPDATE_NEWS_FLASH'; payload: NewsFlash }
    | { type: 'DELETE_NEWS_FLASH'; id: string }
    | { type: 'SAVE_NEWS_FLASH_READ'; payload: NewsFlashRead }
    | { type: 'SAVE_USER_TEMPLATE'; payload: UserTemplate }
    | { type: 'DELETE_USER_TEMPLATE'; id: string }
    | { type: 'ADD_QUESTION_BANK_ITEM'; payload: QuestionBankItem }
    | { type: 'ADD_QUESTION_BANK_ITEMS'; payload: QuestionBankItem[] }
    | { type: 'UPDATE_QUESTION_BANK_ITEM'; payload: QuestionBankItem }
    | { type: 'DELETE_QUESTION_BANK_ITEM'; id: string }
    | { type: 'DELETE_QUESTION_BANK_ITEMS'; ids: string[] }
    | {
          type: 'BULK_UPDATE_QUESTION_BANK_ITEMS';
          ids: string[];
          patch: {
              addTags?: string[];
              removeTags?: string[];
              cefrLevel?: CefrLevel | null;
              cefrSkill?: QuestionBankSkill | null;
          };
      }
    | { type: 'ADD_DOCUMENT_COMMENT'; payload: DocumentComment }
    | { type: 'RESOLVE_DOCUMENT_COMMENT'; id: string; resolved: boolean }
    | { type: 'DELETE_DOCUMENT_COMMENT'; id: string }
    | { type: 'UPDATE_ATTACHMENT_CORRECTION'; id: string; html: string | null }
    | {
          type: 'REMAP_DOCUMENT_ANCHORS';
          attachmentId: string;
          marks: MarkAnchorPatch[];
          comments: CommentAnchorPatch[];
      }
    | { type: 'ADD_DOCUMENT_MARK'; payload: DocumentMark }
    | { type: 'UPDATE_DOCUMENT_MARK'; id: string; patch: Partial<Omit<DocumentMark, 'id' | 'createdAt'>> }
    | { type: 'DELETE_DOCUMENT_MARK'; id: string }
    | { type: 'SET_DOCUMENT_MARK_STATUS'; id: string; status: DocumentMark['status'] }
    | { type: 'DISMISS_NOTIFICATION'; payload: NotificationDismissal }
    | { type: 'ADD_COMPARATIVE_MATCHUP'; payload: ComparativeMatchup };

type StorageSyncInstance = Awaited<ReturnType<typeof loadDb>>['storageSync'];

export function isOffline(): boolean {
    return !navigator.onLine || !(getDb()?.storageSync.isConnected() ?? false);
}

export function recordAutoVersion(rubric: Rubric): void {
    const version: RubricVersion = {
        id: nanoid(),
        savedAt: new Date().toISOString(),
        label: 'auto:',
        snapshot: rubric,
    };
    const { evictedIds } = upsertRubricVersion(rubric.id, version);
    const db = getDb();
    if (db?.storageSync.isConnected()) {
        void db.storageSync.pushOne('rubricVersion', 'upsert', { ...version, rubricId: rubric.id }, version.id);
        for (const evictedId of evictedIds) void db.storageSync.pushOne('rubricVersion', 'delete', null, evictedId);
    }
}

export function reducer(state: StoreData, action: Action): StoreData {
    switch (action.type) {
        case 'SET_ALL':
            return action.payload;
        case 'MERGE_CACHED_STUDENT_RUBRICS': {
            const known = new Set(state.studentRubrics.map((sr) => sr.id));
            const missing = action.payload.filter((sr) => !known.has(sr.id));
            if (missing.length === 0) return state;
            return {
                ...state,
                studentRubrics: dedupeStudentRubrics([...state.studentRubrics, ...missing]).records,
            };
        }
        case 'ADD_RUBRIC': {
            const next = [...state.rubrics, action.payload];
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'ADD_FOLDER': {
            const next = [...state.folders, action.payload];
            if (isOffline()) saveFolders(next);
            return { ...state, folders: next };
        }
        case 'UPDATE_FOLDER': {
            const next = state.folders.map((f) => (f.id === action.payload.id ? action.payload : f));
            if (isOffline()) saveFolders(next);
            return { ...state, folders: next };
        }
        case 'DELETE_FOLDER': {
            // The folder goes, its contents stay: items are unfiled and any folders inside it move
            // up to where it sat, so nothing is left pointing at a folder that no longer exists.
            // Only the rows that actually pointed at it get new objects.
            const removed = state.folders.find((f) => f.id === action.id);
            const reparentedAt = new Date().toISOString();
            const folders = state.folders
                .filter((f) => f.id !== action.id)
                .map((f) =>
                    f.parentId === action.id ? { ...f, parentId: removed?.parentId, updatedAt: reparentedAt } : f
                );
            if (isOffline()) saveFolders(folders);
            // Every row of an essay group carries the group's folderId, so all of them are
            // unfiled together — otherwise half a group would vanish from the unfiled list.
            const unfile = <T extends { folderId?: string }>(items: T[]): T[] =>
                items.map((item) => (item.folderId === action.id ? { ...item, folderId: undefined } : item));
            switch (action.kind) {
                case 'rubric': {
                    const rubrics = unfile(state.rubrics);
                    if (isOffline()) saveRubrics(rubrics);
                    return { ...state, folders, rubrics };
                }
                case 'test': {
                    const tests = unfile(state.tests);
                    if (isOffline()) saveTests(tests);
                    return { ...state, folders, tests };
                }
                case 'essay': {
                    const essayAssignments = unfile(state.essayAssignments);
                    if (isOffline()) saveEssayAssignments(essayAssignments);
                    return { ...state, folders, essayAssignments };
                }
                case 'flashcard': {
                    const flashcardDecks = unfile(state.flashcardDecks);
                    if (isOffline()) saveFlashcardDecks(flashcardDecks);
                    return { ...state, folders, flashcardDecks };
                }
                default: {
                    // No `default: rubrics` fallback: a new FolderKind must be handled above, or
                    // its items stay filed under a folder that no longer exists while rubrics
                    // that were never in this folder get unfiled. This line fails typecheck first.
                    const unhandled: never = action.kind;
                    throw new Error(`DELETE_FOLDER: unhandled folder kind ${String(unhandled)}`);
                }
            }
        }
        case 'UPDATE_RUBRIC': {
            // Auto-versioning happens in the `updateRubric` action creator, not here —
            // see recordAutoVersion's comment for why it can't safely live in the reducer.
            const next = state.rubrics.map((r) => (r.id === action.payload.id ? action.payload : r));
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'DELETE_RUBRIC': {
            const next = state.rubrics.filter((r) => r.id !== action.id);
            // A rubric's grades and peer reviews go with it: left behind they were hidden from
            // profiles and statistics yet kept syncing as orphans.
            const studentRubrics = state.studentRubrics.filter((sr) => sr.rubricId !== action.id);
            const peerReviews = state.peerReviews.filter((pr) => pr.rubricId !== action.id);
            if (isOffline()) {
                saveRubrics(next);
                if (studentRubrics.length !== state.studentRubrics.length) saveStudentRubrics(studentRubrics);
                if (peerReviews.length !== state.peerReviews.length) savePeerReviews(peerReviews);
            }
            deleteRubricVersions(action.id);
            return { ...state, rubrics: next, studentRubrics, peerReviews };
        }
        case 'ARCHIVE_RUBRIC': {
            const now = new Date().toISOString();
            const next = state.rubrics.map((r) => (r.id === action.id ? { ...r, archivedAt: now, updatedAt: now } : r));
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'RESTORE_RUBRIC': {
            const now = new Date().toISOString();
            const next = state.rubrics.map((r) =>
                r.id === action.id ? { ...r, archivedAt: undefined, updatedAt: now } : r
            );
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'ADD_STUDENT': {
            const next = [...state.students, { ...action.payload, updatedAt: new Date().toISOString() }];
            if (isOffline()) saveStudents(next);
            return { ...state, students: next };
        }
        case 'UPDATE_STUDENT': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.students.map((s) => (s.id === payload.id ? payload : s));
            if (isOffline()) saveStudents(next);
            return { ...state, students: next };
        }
        case 'DELETE_STUDENT': {
            const next = state.students.map((s) =>
                s.id === action.id
                    ? { ...s, archivedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
                    : s
            );
            if (isOffline()) saveStudents(next);
            return { ...state, students: next };
        }
        case 'RESTORE_STUDENT': {
            const next = state.students.map((s) =>
                s.id === action.id ? { ...s, archivedAt: undefined, updatedAt: new Date().toISOString() } : s
            );
            if (isOffline()) saveStudents(next);
            return { ...state, students: next };
        }
        case 'ANONYMIZE_STUDENT': {
            const next = state.students.map((s) => {
                if (s.id !== action.id) return s;
                return {
                    ...s,
                    name: `Student-${s.id.slice(0, 8)}`,
                    email: undefined,
                    studentNumber: undefined,
                    anonymizedAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                };
            });
            if (isOffline()) saveStudents(next);
            return { ...state, students: next };
        }
        case 'ERASE_STUDENT': {
            const { next, changed } = eraseStudentFromStore(state, action.id);
            if (isOffline()) {
                for (const key of changed) {
                    // COLLECTION_SAVERS writes grades to the cloud snapshot cache; offline they live here.
                    if (key === 'studentRubrics') saveStudentRubrics(next.studentRubrics);
                    else void COLLECTION_SAVERS[key]?.(next);
                }
            }
            return next;
        }
        case 'ADD_CLASS': {
            const next = [...state.classes, { ...action.payload, updatedAt: new Date().toISOString() }];
            if (isOffline()) saveClasses(next);
            return { ...state, classes: next };
        }
        case 'UPDATE_CLASS': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.classes.map((c) => (c.id === payload.id ? payload : c));
            if (isOffline()) saveClasses(next);
            return { ...state, classes: next };
        }
        case 'DELETE_CLASS': {
            const next = state.classes.filter((c) => c.id !== action.id);
            if (isOffline()) saveClasses(next);
            return { ...state, classes: next };
        }
        case 'SAVE_STUDENT_RUBRIC': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const exists = state.studentRubrics.findIndex((sr) => sr.id === payload.id);
            let next =
                exists >= 0
                    ? state.studentRubrics.map((sr) => (sr.id === payload.id ? payload : sr))
                    : [...state.studentRubrics, payload];
            // Group grading: saving any member of a group fans its entries out to every sibling
            // sharing groupId, scoped per criterion by RubricCriterion.collaborative (unset/true =
            // fan out, false = stays individually scored per student).
            if (payload.groupId && !action.skipGroupFanOut) {
                // Fan-out follows the rubric version the grade is saved against, not the live one: a
                // criterion's collaborative flag may have changed since this grade was taken.
                const criteria =
                    payload.rubricSnapshot?.criteria ??
                    state.rubrics.find((r) => r.id === payload.rubricId)?.criteria ??
                    [];
                const collaborativeIds = new Set(criteria.filter((c) => c.collaborative !== false).map((c) => c.id));
                // On a tiered rubric a grade only shows its own tier's statements, so a sibling keeps
                // its ticks on other tiers' statements instead of losing them to the fan-out.
                const statementTier = new Map(
                    criteria.flatMap((c) => c.levels.flatMap((l) => l.subItems.map((si) => [si.id, si.tierId])))
                );
                const fromOtherTier = (id: string) => {
                    const tier = statementTier.get(id);
                    return !!payload.tierId && !!tier && tier !== payload.tierId;
                };
                next = next.map((sr) => {
                    if (sr.groupId !== payload.groupId || sr.id === payload.id) return sr;
                    const mergedEntries = payload.entries.map((entry) => {
                        const own = sr.entries.find((e) => e.criterionId === entry.criterionId);
                        if (!collaborativeIds.has(entry.criterionId)) return own ?? entry;
                        const kept = own?.checkedSubItems?.filter(fromOtherTier) ?? [];
                        if (!kept.length) return entry;
                        const shared = (entry.checkedSubItems ?? []).filter((id) => !fromOtherTier(id));
                        return { ...entry, checkedSubItems: [...shared, ...kept] };
                    });
                    return {
                        ...sr,
                        entries: mergedEntries,
                        globalModifier: payload.globalModifier,
                        overallComment: payload.overallComment,
                        rubricSnapshot: payload.rubricSnapshot,
                        gradeScaleSnapshot: payload.gradeScaleSnapshot,
                        gradedAt: payload.gradedAt,
                        updatedAt: payload.updatedAt,
                    };
                });
            }
            if (isOffline()) saveStudentRubrics(next);
            return { ...state, studentRubrics: next };
        }
        case 'GROUP_STUDENT_RUBRICS': {
            // Group creation and reshaping land each row exactly as it should end up: an existing
            // grade keeps its own scores, only the grouping changes. Deliberately not routed through
            // SAVE_STUDENT_RUBRIC, whose group fan-out would copy the first member's scores over the
            // others' existing grades.
            const now = new Date().toISOString();
            const changed = new Map(action.payload.map((sr) => [sr.id, { ...sr, updatedAt: now }]));
            const next = state.studentRubrics.map((sr) => changed.get(sr.id) ?? sr);
            for (const [id, sr] of changed) {
                if (!state.studentRubrics.some((existing) => existing.id === id)) next.push(sr);
            }
            if (isOffline()) saveStudentRubrics(next);
            return { ...state, studentRubrics: next };
        }
        case 'DELETE_STUDENT_RUBRIC': {
            const target = state.studentRubrics.find((sr) => sr.id === action.id);
            const deletedAt = new Date().toISOString();
            const next = state.studentRubrics.map((sr) => {
                if (sr.id === action.id) {
                    return {
                        ...sr,
                        deletedAt,
                        updatedAt: deletedAt,
                        groupId: action.scope === 'student' ? undefined : sr.groupId,
                    };
                }
                if (action.scope === 'group' && target?.groupId && sr.groupId === target.groupId) {
                    return { ...sr, deletedAt, updatedAt: deletedAt };
                }
                return sr;
            });
            if (isOffline()) saveStudentRubrics(next);
            return { ...state, studentRubrics: next };
        }
        case 'RESTORE_STUDENT_RUBRIC': {
            const next = state.studentRubrics.map((sr) =>
                sr.id === action.id ? { ...sr, deletedAt: undefined, updatedAt: new Date().toISOString() } : sr
            );
            if (isOffline()) saveStudentRubrics(next);
            return { ...state, studentRubrics: next };
        }
        case 'SAVE_RUBRIC_SELF_ASSESSMENT': {
            const existing = state.studentRubrics.find((sr) => sr.id === action.id);
            if (!existing) return state;
            const updated = {
                ...existing,
                selfAssessmentLevels: action.levels,
                selfAssessmentReflection: action.reflection,
                selfAssessedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
            };
            const next = state.studentRubrics.map((sr) => (sr.id === action.id ? updated : sr));
            if (isOffline()) saveStudentRubrics(next);
            return { ...state, studentRubrics: next };
        }
        case 'ADD_ATTACHMENT': {
            const next = [...state.attachments, action.payload];
            if (isOffline()) saveAttachments(next);
            return { ...state, attachments: next };
        }
        case 'DELETE_ATTACHMENT': {
            const next = state.attachments.filter((a) => a.id !== action.id);
            if (isOffline()) saveAttachments(next);
            // Marks are anchored to the attachment by id inside their own `data` (migration 112
            // cascades this server-side; there's no FK to rely on client-side), so an attachment
            // delete orphans them here too unless the collection is pruned in the same dispatch —
            // the delta-sync diff then pushes the removed marks' deletes like any other edit.
            const remainingMarks = state.documentMarks.filter((m) => m.attachmentId !== action.id);
            if (remainingMarks.length !== state.documentMarks.length) {
                if (isOffline()) saveDocumentMarks(remainingMarks);
                return { ...state, attachments: next, documentMarks: remainingMarks };
            }
            return { ...state, attachments: next };
        }
        case 'ATTACHMENT_FILE_LOST': {
            const index = state.attachments.findIndex((a) => a.id === action.id);
            if (index < 0 || state.attachments[index].fileLost) return state;
            const next = state.attachments.slice();
            next[index] = { ...next[index], fileLost: true };
            if (isOffline()) saveAttachments(next);
            return { ...state, attachments: next };
        }
        case 'ATTACHMENT_BYTES_STORED': {
            // The bytes are durably in the IndexedDB blob store, so the record keeps metadata only.
            const next = dropMovedBytes(state.attachments, action.moved);
            if (!next) return state;
            if (isOffline()) saveAttachments(next);
            return { ...state, attachments: next };
        }
        case 'EXPORT_TEMPLATE_BYTES_STORED': {
            const next = dropMovedBytes(state.exportTemplates, action.moved);
            if (!next) return state;
            if (isOffline()) saveExportTemplates(next);
            return { ...state, exportTemplates: next };
        }
        case 'FEEDBACK_AUDIO_STORED': {
            // Moving a saved recording into the device blob store is not an edit: updatedAt stays,
            // and an entry whose audio changed since the move started is left alone.
            const moves = new Map(action.moves.map((m) => [`${m.studentRubricId}/${m.criterionId}`, m]));
            let changed = false;
            const next = state.studentRubrics.map((sr) => {
                let touched = false;
                const entries = sr.entries.map((e) => {
                    const move = moves.get(`${sr.id}/${e.criterionId}`);
                    if (!move || e.audioDataUrl !== move.audioDataUrl) return e;
                    touched = true;
                    return { ...e, audioDataUrl: undefined, audioBlobKey: move.audioBlobKey };
                });
                if (!touched) return sr;
                changed = true;
                return { ...sr, entries };
            });
            if (!changed) return state;
            if (isOffline()) saveStudentRubrics(next);
            return { ...state, studentRubrics: next };
        }
        case 'UPDATE_ATTACHMENT_CORRECTION': {
            const correctedAt = action.html === null ? undefined : new Date().toISOString();
            const next = state.attachments.map((a) => {
                if (a.id !== action.id) return a;
                if (action.html === null) {
                    const { correctedHtml: _html, correctedAt: _at, ...original } = a;
                    return original;
                }
                return { ...a, correctedHtml: action.html, correctedAt };
            });
            if (isOffline()) saveAttachments(next);
            return { ...state, attachments: next };
        }
        case 'REMAP_DOCUMENT_ANCHORS': {
            const markPatches = new Map(action.marks.map((patch) => [patch.id, patch]));
            const commentPatches = new Map(action.comments.map((patch) => [patch.id, patch]));
            if (markPatches.size === 0 && commentPatches.size === 0) return state;

            const updatedAt = new Date().toISOString();
            let marksChanged = false;
            let commentsChanged = false;
            const documentMarks = state.documentMarks.map((mark) => {
                if (mark.attachmentId !== action.attachmentId) return mark;
                const patch = markPatches.get(mark.id);
                if (!patch) return mark;
                marksChanged = true;
                return { ...mark, anchor: patch.anchor, extraAnchor: patch.extraAnchor ?? mark.extraAnchor, updatedAt };
            });
            const documentComments = state.documentComments.map((comment) => {
                if (comment.attachmentId !== action.attachmentId) return comment;
                const patch = commentPatches.get(comment.id);
                if (!patch) return comment;
                commentsChanged = true;
                return { ...comment, anchor: patch.anchor, updatedAt };
            });
            if (!marksChanged && !commentsChanged) return state;
            if (isOffline()) {
                if (marksChanged) saveDocumentMarks(documentMarks);
                if (commentsChanged) saveDocumentComments(documentComments);
            }
            return { ...state, documentMarks, documentComments };
        }
        case 'ADD_GRADE_SCALE': {
            const next = [...state.gradeScales, { ...action.payload, updatedAt: new Date().toISOString() }];
            if (isOffline()) saveGradeScales(next);
            return { ...state, gradeScales: next };
        }
        case 'UPDATE_GRADE_SCALE': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.gradeScales.map((gs) => (gs.id === payload.id ? payload : gs));
            if (isOffline()) saveGradeScales(next);
            return { ...state, gradeScales: next };
        }
        case 'DELETE_GRADE_SCALE': {
            // Keep the collection non-empty: getActiveGradeScale falls back to the first
            // scale, so an app with zero scales has no active scale to grade against.
            if (state.gradeScales.length <= 1) return state;
            const next = state.gradeScales.filter((gs) => gs.id !== action.id);
            if (isOffline()) saveGradeScales(next);
            return { ...state, gradeScales: next };
        }
        case 'UPDATE_SETTINGS': {
            const next = { ...state.settings, ...action.payload };
            if (isOffline()) saveSettings(next);
            return { ...state, settings: next };
        }
        case 'ADD_FAVORITE_STANDARD': {
            if (state.favoriteStandards.some((s) => s.guid === action.payload.guid)) return state;
            const next = [...state.favoriteStandards, action.payload];
            if (isOffline()) saveFavoriteStandards(next);
            return { ...state, favoriteStandards: next };
        }
        case 'REMOVE_FAVORITE_STANDARD': {
            const next = state.favoriteStandards.filter((s) => s.guid !== action.guid);
            if (isOffline()) saveFavoriteStandards(next);
            return { ...state, favoriteStandards: next };
        }
        case 'ADD_COMMENT_BANK_ITEM': {
            const next = [...state.commentBank, { ...action.payload, updatedAt: new Date().toISOString() }];
            if (isOffline()) saveCommentBank(next);
            return { ...state, commentBank: next };
        }
        case 'UPDATE_COMMENT_BANK_ITEM': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.commentBank.map((i) => (i.id === payload.id ? payload : i));
            if (isOffline()) saveCommentBank(next);
            return { ...state, commentBank: next };
        }
        case 'DELETE_COMMENT_BANK_ITEM': {
            const next = state.commentBank.filter((i) => i.id !== action.id);
            if (isOffline()) saveCommentBank(next);
            return { ...state, commentBank: next };
        }
        case 'RECORD_COMMENT_BANK_USAGE': {
            const now = new Date().toISOString();
            const next = state.commentBank.map((i) =>
                i.id === action.id ? { ...i, usageCount: (i.usageCount ?? 0) + 1, lastUsedAt: now, updatedAt: now } : i
            );
            if (isOffline()) saveCommentBank(next);
            return { ...state, commentBank: next };
        }
        case 'ADD_EXPORT_TEMPLATE': {
            const next = [...state.exportTemplates, action.payload];
            if (isOffline()) saveExportTemplates(next);
            return { ...state, exportTemplates: next };
        }
        case 'UPDATE_EXPORT_TEMPLATE': {
            const next = state.exportTemplates.map((t) => (t.id === action.payload.id ? action.payload : t));
            if (isOffline()) saveExportTemplates(next);
            return { ...state, exportTemplates: next };
        }
        case 'DELETE_EXPORT_TEMPLATE': {
            const next = state.exportTemplates.filter((t) => t.id !== action.id);
            if (isOffline()) saveExportTemplates(next);
            return { ...state, exportTemplates: next };
        }
        case 'SAVE_PEER_REVIEW': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const exists = state.peerReviews.findIndex((sr) => sr.id === payload.id);
            const next =
                exists >= 0
                    ? state.peerReviews.map((sr) => (sr.id === payload.id ? payload : sr))
                    : [...state.peerReviews, payload];
            if (isOffline()) savePeerReviews(next);
            return { ...state, peerReviews: next };
        }
        case 'DELETE_PEER_REVIEW': {
            const next = state.peerReviews.filter((sr) => sr.id !== action.id);
            if (isOffline()) savePeerReviews(next);
            return { ...state, peerReviews: next };
        }
        case 'SAVE_SELF_ASSESSMENT': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const exists = state.selfAssessments.findIndex((sa) => sa.id === payload.id);
            const next =
                exists >= 0
                    ? state.selfAssessments.map((sa) => (sa.id === payload.id ? payload : sa))
                    : [...state.selfAssessments, payload];
            if (isOffline()) saveSelfAssessments(next);
            return { ...state, selfAssessments: next };
        }
        case 'DELETE_SELF_ASSESSMENT': {
            const next = state.selfAssessments.filter((sa) => sa.id !== action.id);
            if (isOffline()) saveSelfAssessments(next);
            return { ...state, selfAssessments: next };
        }
        case 'SAVE_SPEAKING_SESSION': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const existing = state.speakingSessions.find((s) => s.id === payload.id);
            const next = existing
                ? state.speakingSessions.map((s) => (s.id === payload.id ? payload : s))
                : [...state.speakingSessions, payload];
            if (isOffline()) saveSpeakingSessions(next);
            return { ...state, speakingSessions: next };
        }
        case 'DELETE_SPEAKING_SESSION': {
            const next = state.speakingSessions.filter((s) => s.id !== action.id);
            if (isOffline()) saveSpeakingSessions(next);
            return { ...state, speakingSessions: next };
        }
        case 'SYNC_RUBRIC_SNAPSHOT': {
            const { rubricId, updatedRubric } = action;
            const makeEntry = (c: Rubric['criteria'][0]) => ({
                criterionId: c.id,
                levelId: null as null,
                comment: '',
                checkedSubItems: [] as string[],
            });
            const syncSr = (sr: StudentRubric): StudentRubric => {
                if (sr.rubricId !== rubricId) return sr;
                const newEntries = updatedRubric.criteria
                    .filter((c) => !sr.entries.find((e) => e.criterionId === c.id))
                    .map(makeEntry);
                return { ...sr, rubricSnapshot: updatedRubric, entries: [...sr.entries, ...newEntries] };
            };
            const nextSRs = state.studentRubrics.map(syncSr);
            if (isOffline()) saveStudentRubrics(nextSRs);
            const nextPRs = state.peerReviews.map(syncSr);
            if (isOffline()) savePeerReviews(nextPRs);
            return { ...state, studentRubrics: nextSRs, peerReviews: nextPRs };
        }
        case 'RESTORE_RUBRIC_VERSION': {
            const rubric = state.rubrics.find((r) => r.id === action.rubricId);
            if (!rubric) return state;
            const restored: Rubric = { ...action.snapshot, updatedAt: new Date().toISOString() };
            const next = state.rubrics.map((r) => (r.id === action.rubricId ? restored : r));
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'ADD_VOCABULARY_ITEM': {
            const next = state.rubrics.map((r) => {
                if (r.id !== action.rubricId) return r;
                return { ...r, vocabularyItems: [...(r.vocabularyItems ?? []), action.payload] };
            });
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'UPDATE_VOCABULARY_ITEM': {
            const next = state.rubrics.map((r) => {
                if (r.id !== action.rubricId) return r;
                return {
                    ...r,
                    vocabularyItems: (r.vocabularyItems ?? []).map((v) =>
                        v.id === action.payload.id ? action.payload : v
                    ),
                };
            });
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'DELETE_VOCABULARY_ITEM': {
            const next = state.rubrics.map((r) => {
                if (r.id !== action.rubricId) return r;
                return { ...r, vocabularyItems: (r.vocabularyItems ?? []).filter((v) => v.id !== action.itemId) };
            });
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'DELETE_VOCABULARY_ITEMS_BATCH': {
            const idSet = new Set(action.itemIds);
            const next = state.rubrics.map((r) => {
                if (r.id !== action.rubricId) return r;
                return { ...r, vocabularyItems: (r.vocabularyItems ?? []).filter((v) => !idSet.has(v.id)) };
            });
            if (isOffline()) saveRubrics(next);
            return { ...state, rubrics: next };
        }
        case 'SAVE_ANALYSIS_RESULT': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const exists = state.analysisResults.findIndex((r) => r.id === payload.id);
            const next =
                exists >= 0
                    ? state.analysisResults.map((r) => (r.id === payload.id ? payload : r))
                    : [...state.analysisResults, payload];
            if (isOffline()) saveAnalysisResults(next);
            return { ...state, analysisResults: next };
        }
        case 'DELETE_ANALYSIS_RESULT': {
            const next = state.analysisResults.filter((r) => r.id !== action.id);
            if (isOffline()) saveAnalysisResults(next);
            return { ...state, analysisResults: next };
        }
        case 'ADD_TEST': {
            const next = [...state.tests, action.payload];
            if (isOffline()) saveTests(next);
            return { ...state, tests: next };
        }
        case 'UPDATE_TEST': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.tests.map((t) => (t.id === payload.id ? payload : t));
            if (isOffline()) saveTests(next);
            return { ...state, tests: next };
        }
        case 'DELETE_TEST': {
            const next = state.tests.filter((t) => t.id !== action.id);
            if (isOffline()) saveTests(next);
            const nextStudentTests = state.studentTests.filter((st) => st.testId !== action.id);
            if (isOffline()) saveStudentTests(nextStudentTests);
            return { ...state, tests: next, studentTests: nextStudentTests };
        }
        case 'ARCHIVE_TEST': {
            const now = new Date().toISOString();
            const next = state.tests.map((t) => (t.id === action.id ? { ...t, archivedAt: now, updatedAt: now } : t));
            if (isOffline()) saveTests(next);
            return { ...state, tests: next };
        }
        case 'RESTORE_TEST': {
            const now = new Date().toISOString();
            const next = state.tests.map((t) =>
                t.id === action.id ? { ...t, archivedAt: undefined, updatedAt: now } : t
            );
            if (isOffline()) saveTests(next);
            return { ...state, tests: next };
        }
        case 'SAVE_STUDENT_TEST': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const exists = state.studentTests.findIndex((st) => st.id === payload.id);
            const next =
                exists >= 0
                    ? state.studentTests.map((st) => (st.id === payload.id ? payload : st))
                    : [...state.studentTests, payload];
            if (isOffline()) saveStudentTests(next);
            return { ...state, studentTests: next };
        }
        case 'DELETE_STUDENT_TEST': {
            const next = state.studentTests.filter((st) => st.id !== action.id);
            if (isOffline()) saveStudentTests(next);
            return { ...state, studentTests: next };
        }
        case 'ADD_ESSAY_ASSIGNMENTS': {
            const next = [...state.essayAssignments, ...action.payload];
            if (isOffline()) saveEssayAssignments(next);
            return { ...state, essayAssignments: next };
        }
        case 'UPDATE_ESSAY_GROUP': {
            const onlyStudents = action.studentIds ? new Set(action.studentIds) : null;
            const next = state.essayAssignments.map((a) =>
                a.teacherKey === action.teacherKey && (!onlyStudents || onlyStudents.has(a.studentId))
                    ? { ...a, ...action.patch }
                    : a
            );
            if (isOffline()) saveEssayAssignments(next);
            return { ...state, essayAssignments: next };
        }
        case 'DELETE_ESSAY_GROUP': {
            const nextAssignments = state.essayAssignments.filter((a) => a.teacherKey !== action.teacherKey);
            const nextSubmissions = state.essaySubmissions.filter((s) => s.teacherKey !== action.teacherKey);
            if (isOffline()) {
                saveEssayAssignments(nextAssignments);
                saveEssaySubmissions(nextSubmissions);
            }
            return { ...state, essayAssignments: nextAssignments, essaySubmissions: nextSubmissions };
        }
        case 'ARCHIVE_ESSAY_GROUP': {
            const now = new Date().toISOString();
            const next = state.essayAssignments.map((a) =>
                a.teacherKey === action.teacherKey ? { ...a, archivedAt: now } : a
            );
            if (isOffline()) saveEssayAssignments(next);
            return { ...state, essayAssignments: next };
        }
        case 'RESTORE_ESSAY_GROUP': {
            const next = state.essayAssignments.map((a) =>
                a.teacherKey === action.teacherKey ? { ...a, archivedAt: undefined } : a
            );
            if (isOffline()) saveEssayAssignments(next);
            return { ...state, essayAssignments: next };
        }
        case 'ADD_ESSAY_SUBMISSION': {
            const exists = state.essaySubmissions.findIndex(
                (s) =>
                    s.teacherKey === action.payload.teacherKey &&
                    s.assignmentStudentId === action.payload.assignmentStudentId
            );
            const next =
                exists >= 0
                    ? state.essaySubmissions.map((s, i) => (i === exists ? action.payload : s))
                    : [...state.essaySubmissions, action.payload];
            if (isOffline()) saveEssaySubmissions(next);
            return { ...state, essaySubmissions: next };
        }
        case 'SAVE_ESSAY_TEMPLATE': {
            const exists = state.essayTemplates.findIndex((t) => t.id === action.payload.id);
            const next =
                exists >= 0
                    ? state.essayTemplates.map((t) => (t.id === action.payload.id ? action.payload : t))
                    : [...state.essayTemplates, action.payload];
            if (isOffline()) saveEssayTemplates(next);
            return { ...state, essayTemplates: next };
        }
        case 'DELETE_ESSAY_TEMPLATE': {
            const next = state.essayTemplates.filter((t) => t.id !== action.id);
            if (isOffline()) saveEssayTemplates(next);
            return { ...state, essayTemplates: next };
        }
        case 'ADD_GRADING_TASKS': {
            const byId = new Map(state.gradingTasks.map((task) => [task.id, task]));
            for (const task of action.payload) byId.set(task.id, task);
            const next = Array.from(byId.values());
            if (isOffline()) saveGradingTasks(next);
            return { ...state, gradingTasks: next };
        }
        case 'DELETE_GRADING_TASK': {
            const next = state.gradingTasks.filter((task) => task.id !== action.id);
            if (isOffline()) saveGradingTasks(next);
            return { ...state, gradingTasks: next };
        }
        case 'SEND_MESSAGE': {
            const exists = state.messages.findIndex((m) => m.id === action.payload.id);
            const next =
                exists >= 0
                    ? state.messages.map((m) => (m.id === action.payload.id ? action.payload : m))
                    : [...state.messages, action.payload];
            if (isOffline()) saveMessages(next);
            return { ...state, messages: next };
        }
        case 'MARK_MESSAGE_READ_BY_TEACHER': {
            const next = state.messages.map((m) => (m.id === action.id ? { ...m, readByTeacher: true } : m));
            if (isOffline()) saveMessages(next);
            return { ...state, messages: next };
        }
        case 'ADD_FLASHCARD_DECK': {
            const next = [...state.flashcardDecks, action.payload];
            if (isOffline()) saveFlashcardDecks(next);
            return { ...state, flashcardDecks: next };
        }
        case 'UPDATE_FLASHCARD_DECK': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.flashcardDecks.map((d) => (d.id === payload.id ? payload : d));
            if (isOffline()) saveFlashcardDecks(next);
            return { ...state, flashcardDecks: next };
        }
        case 'DELETE_FLASHCARD_DECK': {
            const next = state.flashcardDecks.filter((d) => d.id !== action.id);
            if (isOffline()) saveFlashcardDecks(next);
            const nextAssignments = state.flashcardAssignments.filter((a) => a.deckId !== action.id);
            if (isOffline()) saveFlashcardAssignments(nextAssignments);
            const nextReviews = state.flashcardReviews.filter((r) => r.deckId !== action.id);
            if (isOffline()) saveFlashcardReviews(nextReviews);
            return {
                ...state,
                flashcardDecks: next,
                flashcardAssignments: nextAssignments,
                flashcardReviews: nextReviews,
            };
        }
        case 'ADD_STANDARD_MASTERY_TARGET': {
            const next = [...state.standardMasteryTargets, action.payload];
            if (isOffline()) saveStandardMasteryTargets(next);
            return { ...state, standardMasteryTargets: next };
        }
        case 'UPDATE_STANDARD_MASTERY_TARGET': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.standardMasteryTargets.map((t) => (t.id === payload.id ? payload : t));
            if (isOffline()) saveStandardMasteryTargets(next);
            return { ...state, standardMasteryTargets: next };
        }
        case 'DELETE_STANDARD_MASTERY_TARGET': {
            const next = state.standardMasteryTargets.filter((t) => t.id !== action.id);
            if (isOffline()) saveStandardMasteryTargets(next);
            return { ...state, standardMasteryTargets: next };
        }
        case 'ADD_FLASHCARD_ASSIGNMENTS': {
            const incoming = new Set(action.payload.map((a) => `${a.deckId}:${a.studentId}`));
            const next = [
                ...state.flashcardAssignments.filter((a) => !incoming.has(`${a.deckId}:${a.studentId}`)),
                ...action.payload,
            ];
            if (isOffline()) saveFlashcardAssignments(next);
            return { ...state, flashcardAssignments: next };
        }
        case 'SAVE_FLASHCARD_REVIEW': {
            const exists = state.flashcardReviews.findIndex((r) => r.id === action.payload.id);
            const next =
                exists >= 0
                    ? state.flashcardReviews.map((r) => (r.id === action.payload.id ? action.payload : r))
                    : [...state.flashcardReviews, action.payload];
            if (isOffline()) saveFlashcardReviews(next);
            return { ...state, flashcardReviews: next };
        }
        case 'ADD_NEWS_FLASH': {
            const next = [...state.newsFlashes, action.payload];
            if (isOffline()) saveNewsFlashes(next);
            return { ...state, newsFlashes: next };
        }
        case 'UPDATE_NEWS_FLASH': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.newsFlashes.map((f) => (f.id === payload.id ? payload : f));
            if (isOffline()) saveNewsFlashes(next);
            return { ...state, newsFlashes: next };
        }
        case 'DELETE_NEWS_FLASH': {
            const next = state.newsFlashes.filter((f) => f.id !== action.id);
            if (isOffline()) saveNewsFlashes(next);
            const nextReads = state.newsFlashReads.filter((r) => r.flashId !== action.id);
            if (isOffline()) saveNewsFlashReads(nextReads);
            return { ...state, newsFlashes: next, newsFlashReads: nextReads };
        }
        case 'SAVE_NEWS_FLASH_READ': {
            const exists = state.newsFlashReads.findIndex((r) => r.id === action.payload.id);
            const next =
                exists >= 0
                    ? state.newsFlashReads.map((r) => (r.id === action.payload.id ? action.payload : r))
                    : [...state.newsFlashReads, action.payload];
            if (isOffline()) saveNewsFlashReads(next);
            return { ...state, newsFlashReads: next };
        }
        case 'SAVE_USER_TEMPLATE': {
            // No cap here — this array is now the sync source of truth, diffed against
            // Supabase (see the delta-sync effect below). Evicting an entry would look
            // like a delete to that diff and get pushed as one, silently deleting the
            // teacher's oldest saved template from the cloud and every other device.
            const filtered = state.userTemplates.filter((ut) => ut.id !== action.payload.id);
            const next = [action.payload, ...filtered];
            if (isOffline()) saveUserTemplates(next);
            return { ...state, userTemplates: next };
        }
        case 'DELETE_USER_TEMPLATE': {
            const next = state.userTemplates.filter((ut) => ut.id !== action.id);
            if (isOffline()) saveUserTemplates(next);
            return { ...state, userTemplates: next };
        }
        case 'ADD_QUESTION_BANK_ITEM': {
            const next = [...state.questionBank, { ...action.payload, updatedAt: new Date().toISOString() }];
            if (isOffline()) saveQuestionBank(next);
            return { ...state, questionBank: next };
        }
        case 'ADD_QUESTION_BANK_ITEMS': {
            const now = new Date().toISOString();
            const next = [...state.questionBank, ...action.payload.map((item) => ({ ...item, updatedAt: now }))];
            if (isOffline()) saveQuestionBank(next);
            return { ...state, questionBank: next };
        }
        case 'UPDATE_QUESTION_BANK_ITEM': {
            const payload = { ...action.payload, updatedAt: new Date().toISOString() };
            const next = state.questionBank.map((i) => (i.id === payload.id ? payload : i));
            if (isOffline()) saveQuestionBank(next);
            return { ...state, questionBank: next };
        }
        case 'DELETE_QUESTION_BANK_ITEM': {
            const next = state.questionBank.filter((i) => i.id !== action.id);
            if (isOffline()) saveQuestionBank(next);
            return { ...state, questionBank: next };
        }
        case 'DELETE_QUESTION_BANK_ITEMS': {
            const idSet = new Set(action.ids);
            const next = state.questionBank.filter((i) => !idSet.has(i.id));
            if (isOffline()) saveQuestionBank(next);
            return { ...state, questionBank: next };
        }
        case 'ADD_DOCUMENT_COMMENT': {
            const next = [...state.documentComments, action.payload];
            if (isOffline()) saveDocumentComments(next);
            return { ...state, documentComments: next };
        }
        case 'RESOLVE_DOCUMENT_COMMENT': {
            const next = state.documentComments.map((c) =>
                c.id === action.id ? { ...c, resolved: action.resolved, updatedAt: new Date().toISOString() } : c
            );
            if (isOffline()) saveDocumentComments(next);
            return { ...state, documentComments: next };
        }
        case 'DELETE_DOCUMENT_COMMENT': {
            const next = state.documentComments.filter((c) => c.id !== action.id);
            if (isOffline()) saveDocumentComments(next);
            return { ...state, documentComments: next };
        }
        case 'ADD_DOCUMENT_MARK': {
            const next = [...state.documentMarks, action.payload];
            if (isOffline()) saveDocumentMarks(next);
            return { ...state, documentMarks: next };
        }
        case 'UPDATE_DOCUMENT_MARK': {
            const updatedAt = new Date().toISOString();
            const next = state.documentMarks.map((m) =>
                m.id === action.id ? { ...m, ...action.patch, updatedAt } : m
            );
            if (isOffline()) saveDocumentMarks(next);
            return { ...state, documentMarks: next };
        }
        case 'DELETE_DOCUMENT_MARK': {
            const next = state.documentMarks.filter((m) => m.id !== action.id);
            if (isOffline()) saveDocumentMarks(next);
            return { ...state, documentMarks: next };
        }
        case 'SET_DOCUMENT_MARK_STATUS': {
            const updatedAt = new Date().toISOString();
            const next = state.documentMarks.map((m) =>
                m.id === action.id ? { ...m, status: action.status, updatedAt } : m
            );
            if (isOffline()) saveDocumentMarks(next);
            return { ...state, documentMarks: next };
        }
        case 'DISMISS_NOTIFICATION': {
            const exists = state.notificationDismissals.findIndex((d) => d.id === action.payload.id);
            const next =
                exists >= 0
                    ? state.notificationDismissals.map((d) => (d.id === action.payload.id ? action.payload : d))
                    : [...state.notificationDismissals, action.payload];
            if (isOffline()) saveNotificationDismissals(next);
            return { ...state, notificationDismissals: next };
        }
        case 'ADD_COMPARATIVE_MATCHUP': {
            const next = [...state.comparativeMatchups, action.payload];
            if (isOffline()) saveComparativeMatchups(next);
            return { ...state, comparativeMatchups: next };
        }
        case 'BULK_UPDATE_QUESTION_BANK_ITEMS': {
            const idSet = new Set(action.ids);
            const now = new Date().toISOString();
            const { addTags, removeTags, cefrLevel, cefrSkill } = action.patch;
            const next = state.questionBank.map((i) => {
                if (!idSet.has(i.id)) return i;
                let tags = i.tags;
                if (addTags?.length) tags = Array.from(new Set([...tags, ...addTags]));
                if (removeTags?.length) tags = tags.filter((tag) => !removeTags.includes(tag));
                return {
                    ...i,
                    tags,
                    cefrLevel: cefrLevel === null ? undefined : (cefrLevel ?? i.cefrLevel),
                    cefrSkill: cefrSkill === null ? undefined : (cefrSkill ?? i.cefrSkill),
                    updatedAt: now,
                };
            });
            if (isOffline()) saveQuestionBank(next);
            return { ...state, questionBank: next };
        }
        default:
            return state;
    }
}

export function summarizeAction(action: Action): Record<string, unknown> {
    const a = action as unknown as Record<string, unknown>;
    const summary: Record<string, unknown> = {};
    const payload = a.payload as Record<string, unknown> | undefined;
    if (payload && typeof payload === 'object' && 'id' in payload) summary.id = payload.id;
    for (const key of ['id', 'rubricId', 'studentId', 'itemId', 'itemIds', 'versionIndex']) {
        if (key in a) summary[key] = Array.isArray(a[key]) ? (a[key] as unknown[]).length : a[key];
    }
    return summary;
}

export function loggingReducer(state: StoreData, action: Action): StoreData {
    // Only enabled via VITE_STRESS_TEST_LOGGING=true at build time; never on in tests/prod.
    /* v8 ignore next */
    if (STRESS_TEST_LOGGING_ENABLED) {
        logEvent('action', action.type, summarizeAction(action));
    }
    return reducer(state, action);
}

export interface AppContextValue extends StoreData {
    dispatch: React.Dispatch<Action>;
    // Convenience helpers
    addRubric: (r: Omit<Rubric, 'id' | 'createdAt' | 'updatedAt'>) => Rubric;
    updateRubric: (r: Rubric) => void;
    deleteRubric: (id: string) => void;
    addFolder: (f: Omit<Folder, 'id' | 'createdAt' | 'updatedAt'>) => Folder;
    updateFolder: (f: Folder) => void;
    deleteFolder: (id: string, kind: FolderKind) => void;
    addStudent: (s: Omit<Student, 'id'>) => Student;
    updateStudent: (s: Student) => void;
    deleteStudent: (id: string) => void;
    restoreStudent: (id: string) => void;
    archivedStudents: Student[];
    archiveRubric: (id: string) => void;
    restoreRubric: (id: string) => void;
    /** Archived rubrics, kept out of day-to-day lists but still readable by existing grades. */
    archivedRubrics: Rubric[];
    archiveTest: (id: string) => void;
    restoreTest: (id: string) => void;
    /** Archived tests, kept out of lists and portals while their results stay intact. */
    archivedTests: Test[];
    archiveEssayGroup: (teacherKey: string) => void;
    restoreEssayGroup: (teacherKey: string) => void;
    /** Every row of every archived essay group. */
    archivedEssayAssignments: EssayAssignment[];
    addClass: (c: Omit<Class, 'id'>) => Class;
    updateClass: (c: Class) => void;
    deleteClass: (id: string, deleteStudents?: boolean) => void;
    mergeClasses: (sourceClassId: string, targetClassId: string) => void;
    saveStudentRubric: (sr: StudentRubric, options?: { skipGroupFanOut?: boolean }) => void;
    saveRubricSelfAssessment: (id: string, levels: Record<string, string | null>, reflection: string) => void;
    createStudentRubric: (rubricId: string, studentId: string) => StudentRubric;
    /** `criteria` carries a shared rubric's criteria when it isn't in the local collection. */
    createGroupStudentRubrics: (
        rubricId: string,
        studentIds: string[],
        groupName?: string,
        criteria?: RubricCriterion[]
    ) => StudentRubric[];
    /** Renames a group and/or replaces its members, keeping the group's id and name. */
    updateStudentGroup: (groupId: string, studentIds: string[], groupName?: string) => StudentRubric[];
    deleteStudentRubric: (id: string, scope: 'student' | 'group') => void;
    restoreStudentRubric: (id: string) => void;
    /** Soft-deleted grades (Phase 15.3), surfaced for a "recently deleted" restore view; excluded from `studentRubrics`. */
    deletedStudentRubrics: StudentRubric[];
    /** Adds the attachment once its bytes are stored (a moment later); returns the record being added. */
    addAttachment: (a: Omit<Attachment, 'id' | 'addedAt'>) => Attachment;
    deleteAttachment: (id: string) => void;
    /** Writes (or clears) the teacher's corrected copy; the original attachment is untouched. */
    updateAttachmentCorrection: (id: string, html: string | null) => void;
    addGradeScale: (gs: Omit<GradeScale, 'id'>) => GradeScale;
    updateGradeScale: (gs: GradeScale) => void;
    deleteGradeScale: (id: string) => void;
    updateSettings: (s: Partial<AppSettings>) => void;
    getActiveGradeScale: () => GradeScale;
    addFavoriteStandard: (s: LinkedStandard) => void;
    removeFavoriteStandard: (guid: string) => void;
    isFavoriteStandard: (guid: string) => boolean;
    addCommentBankItem: (text: string, tags: string[]) => CommentBankItem;
    updateCommentBankItem: (item: CommentBankItem) => void;
    deleteCommentBankItem: (id: string) => void;
    /** Re-adds a deleted item unchanged (same id, usage and sharing), for undo. */
    restoreCommentBankItem: (item: CommentBankItem) => void;
    recordCommentBankUsage: (id: string) => void;
    addQuestionBankItem: (
        question: Omit<TestQuestion, 'sectionId'>,
        tags: string[],
        cefrLevel?: CefrLevel
    ) => QuestionBankItem;
    addSectionBankItem: (
        section: Pick<
            NonNullable<QuestionBankItem['section']>,
            'title' | 'content' | 'audioUrl' | 'maxPlays' | 'spokenText' | 'transcript'
        >,
        questions: Omit<TestQuestion, 'sectionId'>[],
        tags: string[],
        cefrLevel?: CefrLevel
    ) => QuestionBankItem;
    addQuestionBankItems: (
        items: Array<Omit<QuestionBankItem, 'id' | 'createdAt' | 'updatedAt'>>
    ) => QuestionBankItem[];
    updateQuestionBankItem: (item: QuestionBankItem) => void;
    deleteQuestionBankItem: (id: string) => void;
    deleteQuestionBankItems: (ids: string[]) => void;
    bulkUpdateQuestionBankItems: (
        ids: string[],
        patch: {
            addTags?: string[];
            removeTags?: string[];
            cefrLevel?: CefrLevel | null;
            cefrSkill?: QuestionBankSkill | null;
        }
    ) => void;
    addDocumentComment: (c: Omit<DocumentComment, 'id' | 'createdAt' | 'resolved'>) => DocumentComment;
    resolveDocumentComment: (id: string, resolved: boolean) => void;
    deleteDocumentComment: (id: string) => void;
    addDocumentMark: (m: Omit<DocumentMark, 'id' | 'createdAt'>) => DocumentMark;
    updateDocumentMark: (id: string, patch: Partial<Omit<DocumentMark, 'id' | 'createdAt' | 'updatedAt'>>) => void;
    deleteDocumentMark: (id: string) => void;
    restoreDocumentMark: (mark: DocumentMark) => void;
    setDocumentMarkStatus: (id: string, status: DocumentMark['status']) => void;
    remapDocumentAnchors: (attachmentId: string, marks: MarkAnchorPatch[], comments: CommentAnchorPatch[]) => void;
    dismissNotification: (type: NotificationDismissalType, entityId: string, fingerprint: string) => void;
    addComparativeMatchup: (rubricId: string, studentAId: string, studentBId: string) => void;
    addExportTemplate: (t: Omit<ExportTemplate, 'id' | 'addedAt'>) => ExportTemplate;
    updateExportTemplate: (t: ExportTemplate) => void;
    deleteExportTemplate: (id: string) => void;
    // Peer Review
    savePeerReview: (sr: StudentRubric) => void;
    deletePeerReview: (id: string) => void;
    // Self Assessment
    saveSelfAssessment: (sa: SelfAssessment) => void;
    deleteSelfAssessment: (id: string) => void;
    // Speaking Sessions
    saveSpeakingSession: (session: SpeakingSession) => void;
    deleteSpeakingSession: (id: string) => void;
    // Rubric snapshot sync
    syncRubricSnapshot: (rubricId: string, updatedRubric: Rubric) => void;
    // Rubric version history
    fetchRubricVersions: (rubricId: string) => Promise<RubricVersion[]>;
    saveRubricVersion: (rubricId: string, label?: string) => Promise<void>;
    restoreRubricVersion: (rubricId: string, snapshot: Rubric) => void;
    // Vocabulary items
    addVocabularyItem: (rubricId: string, item: Omit<VocabularyItem, 'id'>) => VocabularyItem;
    updateVocabularyItem: (rubricId: string, item: VocabularyItem) => void;
    deleteVocabularyItem: (rubricId: string, itemId: string) => void;
    deleteVocabularyItems: (rubricId: string, itemIds: string[]) => void;
    // Document analysis results
    saveAnalysisResult: (result: DocumentAnalysisResult) => void;
    deleteAnalysisResult: (id: string) => void;
    // Testing environment
    addTest: (t: Omit<Test, 'id' | 'createdAt' | 'updatedAt'>) => Test;
    updateTest: (t: Test) => void;
    deleteTest: (id: string) => void;
    saveStudentTest: (st: StudentTest) => void;
    deleteStudentTest: (id: string) => void;
    // Essay assignments (local persistence)
    addEssayAssignments: (assignments: EssayAssignment[]) => void;
    /** Patches every row of an essay group, or only the given students' rows (a per-class schedule). */
    updateEssayGroup: (teacherKey: string, patch: Partial<EssayAssignment>, studentIds?: string[]) => void;
    deleteEssayGroup: (teacherKey: string) => void;
    addEssaySubmission: (submission: EssaySubmission) => void;
    // Essay templates (local drafts, not yet assigned to students)
    saveEssayTemplate: (t: EssayTemplate) => void;
    deleteEssayTemplate: (id: string) => void;
    // Grading task assignment (batch-assign ungraded submissions to a teacher)
    addGradingTasks: (tasks: GradingTask[]) => void;
    deleteGradingTask: (id: string) => void;
    // Student <-> teacher messaging (teacher side; see fetchMyMessages etc. below for portal)
    sendMessage: (m: Message) => void;
    markMessageReadByTeacher: (id: string) => void;
    // Flashcards (vocabulary spaced repetition)
    addFlashcardDeck: (d: Omit<FlashcardDeck, 'id' | 'createdAt' | 'updatedAt'>) => FlashcardDeck;
    updateFlashcardDeck: (d: FlashcardDeck) => void;
    deleteFlashcardDeck: (id: string) => void;
    /** Adds a scoped (standard, grammar or CEFR skill) mastery target; the store assigns id/updatedAt. */
    addStandardMasteryTarget: (t: NewMasteryTarget) => MasteryTarget;
    updateStandardMasteryTarget: (t: MasteryTarget) => void;
    deleteStandardMasteryTarget: (id: string) => void;
    addFlashcardAssignments: (assignments: FlashcardAssignment[]) => void;
    saveFlashcardReview: (r: FlashcardReview) => void;
    // News flashes (curated links/resources, teacher side)
    addNewsFlash: (f: Omit<NewsFlash, 'id' | 'createdAt'>) => NewsFlash;
    updateNewsFlash: (f: NewsFlash) => void;
    deleteNewsFlash: (id: string) => void;
    markNewsFlashRead: (r: NewsFlashRead) => void;
    // Saved rubric templates ("save as template")
    saveUserTemplate: (t: UserTemplate) => void;
    deleteUserTemplate: (id: string) => void;
    // Database sync
    connectDatabase: (config: DatabaseConfig) => Promise<boolean>;
    disconnectDatabase: () => void;
    pushAllToDatabase: () => Promise<{ success: boolean; error?: string }>;
    pullFromDatabase: () => Promise<void>;
    // User / profile management
    fetchAllUsers: () => Promise<DbUser[]>;
    updateUserRole: (userId: string, role: UserRole) => Promise<SyncResult>;
    updateMyProfile: (updates: { displayName?: string }) => Promise<SyncResult>;
    // Schools (cloud-only — no-op in offline mode)
    fetchSchools: () => Promise<Awaited<ReturnType<StorageSyncInstance['fetchSchools']>>>;
    createSchool: (
        name: string,
        retentionYears: number
    ) => Promise<Awaited<ReturnType<StorageSyncInstance['createSchool']>>>;
    joinSchool: (schoolId: string) => Promise<Awaited<ReturnType<StorageSyncInstance['joinSchool']>>>;
    updateSchool: (
        schoolId: string,
        updates: { name?: string; retentionYears?: number }
    ) => Promise<Awaited<ReturnType<StorageSyncInstance['updateSchool']>>>;
    deleteSchool: (schoolId: string) => Promise<Awaited<ReturnType<StorageSyncInstance['deleteSchool']>>>;
    fetchSchoolMembers: (schoolId: string) => Promise<Awaited<ReturnType<StorageSyncInstance['fetchSchoolMembers']>>>;
    removeSchoolMember: (
        schoolId: string,
        profileId: string
    ) => Promise<Awaited<ReturnType<StorageSyncInstance['removeSchoolMember']>>>;
    // Student anonymization / erasure
    anonymizeStudent: (id: string) => void;
    eraseStudent: (id: string) => Promise<StudentEraseResult>;
    // Essay assignments (teacher side)
    saveEssayAssignment: (a: EssayAssignment) => Promise<SyncResult>;
    setStudentPassword: (studentEmail: string, password: string) => Promise<SyncResult>;
    notifyStudentMessage: (studentId: string, contextLabel: string | null, bodyPreview: string) => Promise<void>;
    deleteEssayAssignment: (teacherKey: string) => Promise<SyncResult>;
    fetchEssaySubmissions: (
        teacherKey: string
    ) => Promise<Awaited<ReturnType<StorageSyncInstance['fetchEssaySubmissions']>>>;
    fetchEssaySubmissionsForStudent: (
        rubricId: string,
        studentId: string
    ) => Promise<Awaited<ReturnType<StorageSyncInstance['fetchEssaySubmissionsForStudent']>>>;
    fetchAllEssaySubmissions: () => Promise<Awaited<ReturnType<StorageSyncInstance['fetchAllEssaySubmissions']>>>;
    fetchMyEssayAssignments: () => Promise<Awaited<ReturnType<StorageSyncInstance['fetchMyEssayAssignments']>>>;
    fetchEssayAssignmentByKey: (
        teacherKey: string
    ) => Promise<Awaited<ReturnType<StorageSyncInstance['fetchEssayAssignmentByKey']>>>;
    deleteEssaySubmission: (submissionId: string, storagePath: string) => Promise<SyncResult>;
    getEssaySignedUrl: (storagePath: string) => Promise<string | null>;
    // Test assignments (teacher side)
    saveTestAssignment: (a: TestAssignment) => Promise<SyncResult>;
    /** Removes a test's assignment rows for the given students (unassigning it from their class). */
    deleteTestAssignments: (testId: string, studentIds: string[]) => Promise<SyncResult>;
    fetchMyTestAssignments: () => Promise<Awaited<ReturnType<StorageSyncInstance['fetchMyTestAssignments']>>>;
    fetchAssignedTestContent: (testId: string) => Promise<Test | null>;
    fetchMyReadAloudAccommodation: (studentId: string) => Promise<boolean>;
    fetchMyTimeAccommodation: (studentId: string) => Promise<TimeAccommodation | undefined>;
    fetchTestAssignmentTeacherKeys: (testId: string) => Promise<Record<string, string>>;
    fetchTestAssignmentWindows: (testId: string) => Promise<Record<string, TestAssignmentWindow>>;
    /** Portal: the student's not-yet-open test and essay assignments (migration 122). */
    fetchMyUpcomingAssignments: () => Promise<StudentUpcomingAssignment[]>;
    /** One-shot teacher level nudge for a generator-engine placement run in progress (roadmap 27.2). */
    setPlacementOverride: (assignmentId: string, direction: 'up' | 'down') => Promise<void>;
    /** Materialise submitted student_tests rows from converged generator placement runs whose hand-in never landed; returns how many were recovered. */
    recoverPlacementResults: () => Promise<number>;
    // Messages (student portal side)
    fetchMyMessages: () => Promise<Awaited<ReturnType<StorageSyncInstance['fetchMyMessages']>>>;
    sendMessageAsStudent: (m: Message) => Promise<SyncResult>;
    markMessagesReadByStudent: (ids: string[]) => Promise<SyncResult>;
    // Flashcards (student portal side)
    fetchMyFlashcardAssignments: () => Promise<FlashcardAssignment[]>;
    fetchAssignedFlashcardDeck: (deckId: string) => Promise<FlashcardDeck | null>;
    fetchMyFlashcardReview: (deckId: string, studentId: string) => Promise<FlashcardReview | null>;
    saveFlashcardReviewAsStudent: (r: FlashcardReview) => Promise<SyncResult>;
    fetchMyStudentFlashcardDecks: (studentId: string) => Promise<FlashcardDeck[]>;
    saveFlashcardDeckAsStudent: (d: FlashcardDeck) => Promise<SyncResult>;
    deleteFlashcardDeckAsStudent: (id: string) => Promise<SyncResult>;
    // News flashes (student portal side)
    fetchMyNewsFlashes: () => Promise<NewsFlash[]>;
    markNewsFlashReadAsStudent: (r: NewsFlashRead) => Promise<SyncResult>;
    // Backup / restore
    importBackup: (json: string) => Promise<boolean>;
    // Landing / auth flow
    showLanding: boolean;
    isCheckingSession: boolean;
    bootPhase: BootPhase;
    showMigrationPrompt: boolean;
    enterLocalMode: () => void;
    connectForOAuth: (config: DatabaseConfig) => Promise<boolean>;
    dismissMigrationPrompt: (upload: boolean) => Promise<SyncResult>;
    signInWithGoogle: () => Promise<{ error?: string }>;
    signInWithMicrosoftPersonal: () => Promise<{ error?: string }>;
    signInWithAzureAD: () => Promise<{ error?: string }>;
    signOutFromDatabase: () => Promise<void>;
    getCurrentDatabaseUserId: () => string | null;
}

export { LOCAL_MODE_KEY, MIGRATION_DONE_KEY } from '../store/storage';

const COLLECTION_SAVERS: Partial<Record<keyof StoreData, (m: StoreData) => void | Promise<void>>> = {
    rubrics: (m) => saveRubrics(m.rubrics),
    folders: (m) => saveFolders(m.folders),
    students: (m) => saveStudents(m.students),
    classes: (m) => saveClasses(m.classes),
    studentRubrics: (m) => saveStudentRubricsCache(m.studentRubrics),
    attachments: (m) => saveAttachments(m.attachments),
    gradeScales: (m) => saveGradeScales(m.gradeScales),
    settings: (m) => saveSettings(m.settings),
    favoriteStandards: (m) => saveFavoriteStandards(m.favoriteStandards),
    commentBank: (m) => saveCommentBank(m.commentBank),
    exportTemplates: (m) => saveExportTemplates(m.exportTemplates),
    peerReviews: (m) => savePeerReviews(m.peerReviews),
    selfAssessments: (m) => saveSelfAssessments(m.selfAssessments),
    speakingSessions: (m) => saveSpeakingSessions(m.speakingSessions),
    analysisResults: (m) => saveAnalysisResults(m.analysisResults),
    tests: (m) => saveTests(m.tests),
    studentTests: (m) => saveStudentTests(m.studentTests),
    essayTemplates: (m) => saveEssayTemplates(m.essayTemplates),
    gradingTasks: (m) => saveGradingTasks(m.gradingTasks),
    messages: (m) => saveMessages(m.messages),
    essayAssignments: (m) => saveEssayAssignments(m.essayAssignments),
    essaySubmissions: (m) => saveEssaySubmissions(m.essaySubmissions),
    userTemplates: (m) => saveUserTemplates(m.userTemplates),
    flashcardDecks: (m) => saveFlashcardDecks(m.flashcardDecks),
    flashcardAssignments: (m) => saveFlashcardAssignments(m.flashcardAssignments),
    flashcardReviews: (m) => saveFlashcardReviews(m.flashcardReviews),
    standardMasteryTargets: (m) => saveStandardMasteryTargets(m.standardMasteryTargets),
    newsFlashes: (m) => saveNewsFlashes(m.newsFlashes),
    newsFlashReads: (m) => saveNewsFlashReads(m.newsFlashReads),
    questionBank: (m) => saveQuestionBank(m.questionBank),
    documentComments: (m) => saveDocumentComments(m.documentComments),
    documentMarks: (m) => saveDocumentMarks(m.documentMarks),
    notificationDismissals: (m) => saveNotificationDismissals(m.notificationDismissals),
    comparativeMatchups: (m) => saveComparativeMatchups(m.comparativeMatchups),
};

/** Watermarks a hydrate wants recorded once its collections are safely in the local cache. */
export interface HydrateWatermarks {
    userId: string;
    collections: Record<string, CollectionWatermark>;
}

export async function flushToLocalStorage(
    merged: StoreData,
    changedKeys?: Set<keyof StoreData>,
    watermarks?: HydrateWatermarks
) {
    const keys = new Set<keyof StoreData>(changedKeys ?? (Object.keys(COLLECTION_SAVERS) as (keyof StoreData)[]));
    // A watermark vouches for the whole cache of its collection, so the collection is persisted
    // (or confirmed already persisted) before it is recorded — even when this hydrate changed nothing
    // in it, because edits made locally since the last write are not in the cache yet.
    for (const key of Object.keys(watermarks?.collections ?? {})) keys.add(key as keyof StoreData);
    markCloudHydrated();
    for (const key of keys) {
        // The merge hands back the very same array for a collection the cloud did not change, so a
        // repeat hydrate skips re-serialising it. Only a write that fully landed is remembered.
        let lost: WithdrawnCause | null = null;
        if (!isCollectionPersisted(key, merged[key])) {
            const failuresBefore = storageWriteFailureCount();
            const partialBefore = storagePartialWriteCount();
            const generation = currentPersistGeneration();
            await COLLECTION_SAVERS[key]?.(merged);
            // A trimmed cache is not a failure to retry loudly, but it is no longer the whole
            // collection: never remember it as persisted, and never vouch for it.
            if (storageWriteFailureCount() !== failuresBefore) lost = 'write-dropped';
            else if (storagePartialWriteCount() !== partialBefore) lost = 'write-trimmed';
            if (!lost) markCollectionPersisted(key, merged[key], generation);
            else forgetPersistedCollection(key);
        }
        const watermark = watermarks?.collections[key];
        if (watermark) {
            if (!lost) commitWatermarks(watermarks!.userId, { [key]: watermark });
            else invalidateWatermark(key, { userId: watermarks!.userId, cause: lost });
        }
    }

    // Best-effort: a recording blob whose session was deleted on another device has no
    // app-level delete call to clean it up locally, so sweep for orphans after a full sync
    // or whenever speaking sessions were among the changed collections.
    if (!changedKeys || changedKeys.has('speakingSessions')) {
        const { pruneOrphanedBlobs } = await import('../services/mediaStore');
        const referencedRecordingIds = new Set(
            merged.speakingSessions.flatMap((ss) => ss.recordings?.map((r) => r.id) ?? [])
        );
        pruneOrphanedBlobs(referencedRecordingIds).catch(() => {
            // stray IndexedDB blob costs storage quota, not correctness — not worth surfacing
        });
    }
    if (!changedKeys || changedKeys.has('attachments')) {
        const { pruneOrphanedAttachmentBlobs } = await import('../services/attachmentStore');
        pruneOrphanedAttachmentBlobs(new Set(merged.attachments.map((a) => a.id))).catch(() => {
            // same as above: an orphaned attachment blob only costs storage quota
        });
    }
    if (!changedKeys || changedKeys.has('exportTemplates')) {
        const { pruneOrphanedExportTemplateBlobs } = await import('../services/exportTemplateStore');
        pruneOrphanedExportTemplateBlobs(new Set(merged.exportTemplates.map((t) => t.id))).catch(() => {
            // same as above: an orphaned template blob only costs storage quota
        });
    }
    if (!changedKeys || changedKeys.has('studentRubrics') || changedKeys.has('peerReviews')) {
        const { pruneOrphanedFeedbackAudio, referencedFeedbackAudioKeys } =
            await import('../services/feedbackAudioStore');
        pruneOrphanedFeedbackAudio(referencedFeedbackAudioKeys(merged.studentRubrics, merged.peerReviews)).catch(() => {
            // same as above: a recording the server already holds only costs storage quota
        });
    }
}

export function useContextOrThrow<T>(ctx: React.Context<T | null>, hookName: string): T {
    const value = useContext(ctx);
    if (!value) throw new Error(`${hookName} must be used within AppProvider`);
    return value;
}
