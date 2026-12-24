import type { StoreData } from '../../store/storage';

type CollectionKey = Exclude<keyof StoreData, 'settings'>;

/**
 * A collection that can be topped up from "rows changed since" instead of re-downloaded. Only tables
 * whose `updated_at` is bumped by a database trigger on every UPDATE qualify (migration 005):
 * a column the client sets itself (rubrics, folders, document marks) or no column at all (tests,
 * flashcards, essays, …) cannot prove a row did not change, so those stay full fetches.
 */
export interface IncrementalSpec {
    /** The StoreData collection, and the key the collection's watermark is stored under. */
    id: CollectionKey;
    table: string;
    /** Columns a row needs for `decodeRow` (the `updated_at` the watermark is built on is added). */
    columns: string;
    /** Restricts a table shared by two collections (grades and peer reviews) to this one's rows. */
    filter?: { column: string; value: boolean };
    /** Local queue entity names whose unsent upserts are not on the server yet. */
    pendingEntity: string;
}

export const INCREMENTAL_SPECS: readonly IncrementalSpec[] = [
    {
        id: 'studentRubrics',
        table: 'student_rubrics',
        columns: 'id, data, is_peer_review',
        filter: { column: 'is_peer_review', value: false },
        pendingEntity: 'studentRubric',
    },
    {
        id: 'peerReviews',
        table: 'student_rubrics',
        columns: 'id, data, is_peer_review',
        filter: { column: 'is_peer_review', value: true },
        pendingEntity: 'peerReview',
    },
    { id: 'students', table: 'students', columns: 'id, data, owner_id', pendingEntity: 'student' },
    { id: 'classes', table: 'classes', columns: 'id, data, owner_id', pendingEntity: 'class' },
    { id: 'selfAssessments', table: 'self_assessments', columns: 'id, data', pendingEntity: 'selfAssessment' },
    { id: 'speakingSessions', table: 'speaking_sessions', columns: 'id, data', pendingEntity: 'speakingSession' },
    { id: 'analysisResults', table: 'analysis_results', columns: 'id, data', pendingEntity: 'analysisResult' },
    { id: 'attachments', table: 'attachments', columns: 'id, data, storage_path', pendingEntity: 'attachment' },
];

/** A cache older than this is rebuilt from a full fetch, whatever its watermark says. */
export const FULL_REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A row's `updated_at` is its transaction's start time, so a slow transaction can commit after a
 * later one has already moved the watermark past it. Re-reading this much history on every delta
 * catches those stragglers.
 */
export const WATERMARK_OVERLAP_MS = 5 * 60 * 1000;

/** More rows than this missing from the local cache means it is faster to just refetch the collection. */
export const MAX_RECONCILED_ROWS = 500;
