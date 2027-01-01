import type { StoreData } from '../../store/storage';
import { mergesByUpdatedAt, type RowChange } from '../../utils/syncMerge';
import type { StudentRubric } from '../../types';
import { internSnapshots } from '../../utils/snapshotIntern';
import { migrateLegacyRubricVersions } from '../../store/storage';
import { SupabaseAdapter } from './SupabaseAdapter';

type Row = Record<string, unknown>;
type CollectionKey = Exclude<keyof StoreData, 'settings'>;

export type { RowChange };

interface Decoder {
    /** Collection the row belongs to; null when only the row itself can say (grades vs peer reviews). */
    key: CollectionKey | null;
    /** Builds the app object from a row exactly as the matching `fetchX` does. */
    decode(row: Row): { key: CollectionKey; item: unknown } | null;
    /** Column that identifies a row in a DELETE event, which may carry only the primary key. */
    idColumn: string;
}

const data = (key: CollectionKey): Decoder => ({
    key,
    idColumn: 'id',
    decode: (row) => (row.data === undefined || row.data === null ? null : { key, item: row.data }),
});

const withOwner = (key: CollectionKey): Decoder => ({
    key,
    idColumn: 'id',
    decode: (row) =>
        row.data === undefined || row.data === null
            ? null
            : { key, item: { ...(row.data as object), ownerId: row.owner_id as string } },
});

/** A file's metadata row: the bytes stay in the bucket, or on this device, and never in state. */
const storedFile = (key: CollectionKey): Decoder => ({
    key,
    idColumn: 'id',
    decode: (row) =>
        row.data === undefined || row.data === null
            ? null
            : {
                  key,
                  item: {
                      ...(row.data as object),
                      storagePath: (row.storage_path as string | null | undefined) ?? undefined,
                      dataUrl: '',
                  },
              },
});

/**
 * Tables whose change events can be applied row by row. Each decoder must produce what the
 * matching fetch in SupabaseAdapter produces for the same row (a test checks that), so a row that
 * arrives by event is indistinguishable from one that arrives by refetch. Tables missing here —
 * comment bank (legacy lift on hydrate), user_settings — fall back to a refetch.
 */
const DECODERS: Record<string, Decoder> = {
    rubrics: {
        key: 'rubrics',
        idColumn: 'id',
        decode: (row) =>
            row.data === undefined || row.data === null
                ? null
                : { key: 'rubrics', item: migrateLegacyRubricVersions(row.data as never) },
    },
    folders: data('folders'),
    classes: withOwner('classes'),
    students: withOwner('students'),
    student_rubrics: {
        key: null,
        idColumn: 'id',
        decode: (row) =>
            row.data === undefined || row.data === null
                ? null
                : {
                      key: row.is_peer_review === true ? 'peerReviews' : 'studentRubrics',
                      item: internSnapshots(row.data as StudentRubric),
                  },
    },
    attachments: storedFile('attachments'),
    // grade_scales and export_templates are intentionally refetched by hydratePartial: their
    // fetch also marks colleagues' school-shared rows, which a raw row event cannot tell apart.
    favorite_standards: { ...data('favoriteStandards'), idColumn: 'guid' },
    self_assessments: data('selfAssessments'),
    speaking_sessions: data('speakingSessions'),
    analysis_results: data('analysisResults'),
    tests: data('tests'),
    student_tests: data('studentTests'),
    essay_templates: data('essayTemplates'),
    grading_tasks: data('gradingTasks'),
    essay_batch_assignments: data('essayAssignments'),
    essay_offline_submissions: data('essaySubmissions'),
    user_templates: data('userTemplates'),
    flashcard_decks: data('flashcardDecks'),
    flashcard_assignments: data('flashcardAssignments'),
    flashcard_reviews: data('flashcardReviews'),
    standard_mastery_targets: data('standardMasteryTargets'),
    news_flashes: data('newsFlashes'),
    news_flash_reads: data('newsFlashReads'),
    question_bank_items: data('questionBank'),
    document_comments: data('documentComments'),
    notification_dismissals: data('notificationDismissals'),
    comparative_matchups: data('comparativeMatchups'),
    messages: {
        key: 'messages',
        idColumn: 'id',
        decode: (row) =>
            row.id === undefined ? null : { key: 'messages', item: SupabaseAdapter.rowToMessage(row as never) },
    },
};

/** Tables whose rows are filtered by the admin's roster scope when it is narrowed. */
export const ROSTER_SCOPED_TABLES: ReadonlySet<string> = new Set(['classes', 'students', 'student_rubrics']);

/** One row as the matching fetch would have produced it, or null when the row is unusable. */
export function decodeRow(table: string, row: Row): { key: CollectionKey; item: unknown } | null {
    return DECODERS[table]?.decode(row) ?? null;
}

export function canApplyRow(table: string): boolean {
    return Object.prototype.hasOwnProperty.call(DECODERS, table);
}

/**
 * Whether a hydrate still in flight could overwrite this table's rows with older copies: its
 * collection has no `updatedAt` for the merge to keep the newer one by.
 */
export function hydrateCanOverwrite(table: string): boolean {
    const key = DECODERS[table]?.key;
    return key !== null && key !== undefined && !mergesByUpdatedAt(key);
}

/**
 * Turns one change event into collection changes, or null when it cannot be applied safely (the
 * row is missing or truncated, the server flagged an error, or a delete does not say which row it
 * is) — the caller then refetches that table instead.
 */
export function decodeRealtimeEvent(
    table: string,
    event: { eventType?: string; new?: unknown; old?: unknown; errors?: unknown }
): RowChange[] | null {
    const decoder = DECODERS[table];
    if (!decoder) return null;
    if (Array.isArray(event.errors) && event.errors.length > 0) return null;

    if (event.eventType === 'DELETE') {
        const old = event.old as Row | null | undefined;
        const id = old?.[decoder.idColumn];
        if (typeof id !== 'string' || id === '') return null;
        // A grade delete does not say whether it was a grade or a peer review; removing an id from
        // the collection that does not hold it is a no-op, so remove it from both.
        const keys: CollectionKey[] = decoder.key ? [decoder.key] : ['studentRubrics', 'peerReviews'];
        return keys.map((key) => ({ key, action: 'delete', id }));
    }
    if (event.eventType !== 'INSERT' && event.eventType !== 'UPDATE') return null;

    const row = event.new as Row | null | undefined;
    if (!row || typeof row !== 'object') return null;
    const decoded = decoder.decode(row);
    if (!decoded) return null;
    const id = row[decoder.idColumn];
    if (typeof id !== 'string' || id === '') return null;
    return [{ key: decoded.key, action: 'upsert', id, item: decoded.item }];
}
