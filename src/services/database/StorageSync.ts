import i18n from 'i18next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseAdapter } from './SupabaseAdapter';
import { AttachmentSync } from './AttachmentSync';
import { clearSignedUrlCache } from './signedUrlCache';
import { RecordingSync } from './RecordingSync';
import { FeedbackAudioSync } from './FeedbackAudioSync';
import type { DatabaseConfig, SyncStatus, SyncResult, DbUser } from './types';
import type { TimeAccommodation } from '../../types';
import type { PriorCommentHit } from '../../utils/commentRecall';
import type { RosterFetchMode } from '../../utils/rosterScope';
import type { MyRoster } from './SupabaseAdapter';
export { loadSupabaseConfig, saveSupabaseConfig, clearSupabaseConfig } from './supabaseConfig';
import { clearSupabaseConfig } from './supabaseConfig';
import type { StoreData, PendingWrite } from '../../store/storage';
import {
    addToPendingQueue,
    loadPendingQueue,
    removePendingWrites,
    clearLocalData,
    loadWatermarks,
    loadWithdrawnWatermarks,
    loadHydrateTally,
    saveHydrateTally,
    savePendingSyncError,
    type CollectionWatermark,
    DEFAULT_SETTINGS,
    migrateLegacyRubricVersions,
    mergeLegacyCommentSnippets,
} from '../../store/storage';
import { parseTime } from '../../utils/syncMerge';
import { createLimiter, mapLimit } from '../../utils/concurrency';
import { BATCH_CHUNK_SIZE } from './batchEntities';
import {
    buildHydrateReport,
    isUnexpectedFallback,
    reportMeta,
    addToTally,
    emptyHydrateTally,
    type CollectionReport,
    type FallbackReason,
    type HydrateReport,
} from './hydrateReport';
import { canApplyRow, decodeRealtimeEvent, decodeRow, hydrateCanOverwrite, ROSTER_SCOPED_TABLES } from './realtimeRows';
import {
    INCREMENTAL_SPECS,
    FULL_REFRESH_AFTER_MS,
    WATERMARK_OVERLAP_MS,
    MAX_RECONCILED_ROWS,
    type IncrementalSpec,
} from './incrementalSpecs';
import type { RowChange } from '../../utils/syncMerge';
import { logEvent } from '../logging/clientLogger';
import { queueSlimmedWrite, slimPendingWrite } from '../pendingQueueBytes';
import type {
    Rubric,
    Folder,
    RubricVersion,
    Student,
    Class,
    StudentRubric,
    Attachment,
    GradeScale,
    LinkedStandard,
    CommentBankItem,
    ExportTemplate,
    SelfAssessment,
    SpeakingSession,
    DocumentAnalysisResult,
    EssayAssignment,
    EssaySubmission,
    EssayTemplate,
    GradingTask,
    Test,
    StudentTest,
    TestAssignment,
    TestAssignmentWindow,
    StudentUpcomingAssignment,
    UserTemplate,
    Message,
    FlashcardDeck,
    FlashcardAssignment,
    FlashcardReview,
    MasteryTarget,
    NewsFlash,
    NewsFlashRead,
    QuestionBankItem,
    DocumentComment,
    DocumentMark,
    NotificationDismissal,
    ComparativeMatchup,
} from '../../types';

const LAST_SYNC_KEY = 'rm_last_sync_at';
const OWNER_KEY = 'rm_owner_uid';

// Settles each hydrate fetch on its own: a failed fetch yields undefined (and records its error)
// rather than rejecting the whole wave. Never substitute [] — mergeStoreData reads an empty array
// as "the remote has none" and deletes every local non-pending record, whereas an undefined
// collection is skipped and local data is kept.
function skipFailed<T extends readonly unknown[] | []>(
    errors: unknown[],
    fetches: T
): { -readonly [K in keyof T]: Promise<Awaited<T[K]> | undefined> } {
    return fetches.map((p) =>
        Promise.resolve(p).catch((e: unknown) => {
            errors.push(e);
            return undefined;
        })
    ) as { -readonly [K in keyof T]: Promise<Awaited<T[K]> | undefined> };
}

// A whole-account push is thousands of single-row writes; unbounded, they all hit the connection
// pool at once.
const PUSH_ALL_CONCURRENCY = 100;
const runBounded = <T>(tasks: Array<() => Promise<T>>) => mapLimit(tasks, PUSH_ALL_CONCURRENCY, (task) => task());

/**
 * Thrown when a push finds the signed-in account is no longer the one it started under. Callers drop
 * the write: re-queuing it would replay one account's edit under another.
 */
export class AccountChangedError extends Error {
    constructor() {
        super('Signed-in account changed during push');
        this.name = 'AccountChangedError';
    }
}

/**
 * What a hydrate hands back. Collections fetched in full are in `data` as before. A collection topped
 * up incrementally is not: its `incremental` row changes are laid over the current state by the
 * caller, and `watermarks` are recorded once the merged result is safely in the local cache.
 */
export interface HydrateResult {
    data: Partial<StoreData> | null;
    error?: string;
    incremental?: RowChange[];
    watermarks?: { userId: string; collections: Record<string, CollectionWatermark> };
}

interface IncrementalOutput {
    changes: RowChange[];
    watermarks: Record<string, CollectionWatermark>;
    reports: CollectionReport[];
}

type DeltaResult = { changes: RowChange[]; patched: number } | { fallback: FallbackReason };

class StorageSyncService {
    readonly adapter = new SupabaseAdapter();
    readonly attachmentSync: AttachmentSync = new AttachmentSync(this.adapter);
    private recordingSync: RecordingSync = new RecordingSync(this.adapter);
    readonly feedbackAudioSync: FeedbackAudioSync = new FeedbackAudioSync(this.adapter);
    private status: SyncStatus = 'offline';
    private lastSyncAt: string | null = localStorage.getItem(LAST_SYNC_KEY);
    private listeners: Set<() => void> = new Set();
    private authListeners: Set<(user: DbUser | null) => void> = new Set();
    private pushOneFailCount = 0;
    private signOutCount = 0;
    /**
     * Attachments whose create (upload + row insert) is still in flight, keyed by id. A correction
     * accepted while that create is pending would otherwise be written as a metadata-only update
     * before the row exists — and the create's own metadata write, captured before the upload, would
     * then land after it and put the uncorrected copy back.
     */
    private pendingAttachmentCreates = new Map<string, Promise<void>>();
    private toastFn: ((msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void) | null = null;
    private reconnectListeners: Set<() => void> = new Set();
    private realtimeListeners: Set<(tables: string[]) => void> = new Set();
    private lateHydrateListeners: Set<(result: { data: Partial<StoreData> | null; error?: string }) => void> =
        new Set();
    private pendingRealtimeTables: Set<string> = new Set();
    private networkListenerActive = false;
    private flushInProgress = false;
    private realtimeChannel: ReturnType<SupabaseClient['channel']> | null = null;
    private realtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    // Co-teaching (096): a change to a colleague's shared/co-taught rubric, test or folder — never
    // one of the teacher's own rows, see SHARED_MATERIAL_TABLES below — refreshes the
    // useSharedMaterials cache instead of a StoreData collection, so it gets its own listener set
    // and debounce rather than feeding pendingRealtimeTables/hydratePartial (whose fetchRubrics()/
    // fetchTests()/fetchFolders() are owner-scoped and would no-op for someone else's row).
    private pendingSharedMaterialTables: Set<string> = new Set();
    private sharedMaterialDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    private sharedMaterialListeners: Set<(tables: string[]) => void> = new Set();
    private realtimeRowListeners: Set<(changes: RowChange[]) => void> = new Set();
    // Raw events per table since the last tick, decoded when the debounce fires.
    private pendingRealtimeEvents: Map<string, unknown[]> = new Map();
    // True once the channel has dropped, so the next SUBSCRIBED knows events may have been missed.
    private realtimeGap = false;
    // More row events than this in one tick for a table is cheaper to refetch than to apply.
    private static readonly REALTIME_MAX_ROWS_PER_TABLE = 50;

    // Every table backing a StoreData collection, with the RLS-scoping column to filter change
    // events by so a client only receives events for rows it can already read. `filterColumn: null`
    // means no filter at all — RLS alone decides what's delivered, matching the equivalent fetch
    // (fetchClasses()/fetchStudents()/fetchStudentRubrics()/fetchStudentTests() are themselves
    // unscoped selects) — so a grade or result a co-teacher changes on a shared class's student fires
    // this listener too, not only the grader's/owner's own edits. classes/students too: a co-teacher
    // grades with the owner's track/year settings, and a stale copy falls back to the class's
    // lowest track. student_rubrics backs both studentRubrics and peerReviews (split
    // by a boolean column) — one subscription covers both, since a refresh re-fetches the whole table.
    private static readonly REALTIME_TABLES: Array<{ table: string; filterColumn: string | null }> = [
        { table: 'rubrics', filterColumn: 'owner_id' },
        { table: 'folders', filterColumn: 'owner_id' },
        { table: 'classes', filterColumn: null },
        { table: 'students', filterColumn: null },
        { table: 'student_rubrics', filterColumn: null },
        { table: 'attachments', filterColumn: 'owner_id' },
        { table: 'grade_scales', filterColumn: null },
        { table: 'comment_snippets', filterColumn: 'owner_id' },
        { table: 'comment_bank', filterColumn: 'owner_id' },
        { table: 'export_templates', filterColumn: null },
        { table: 'favorite_standards', filterColumn: 'owner_id' },
        { table: 'self_assessments', filterColumn: 'owner_id' },
        { table: 'speaking_sessions', filterColumn: 'owner_id' },
        { table: 'analysis_results', filterColumn: 'owner_id' },
        { table: 'tests', filterColumn: 'owner_id' },
        { table: 'student_tests', filterColumn: null },
        { table: 'essay_templates', filterColumn: 'owner_id' },
        { table: 'grading_tasks', filterColumn: 'owner_id' },
        { table: 'messages', filterColumn: 'owner_id' },
        { table: 'essay_batch_assignments', filterColumn: 'owner_id' },
        { table: 'essay_offline_submissions', filterColumn: 'owner_id' },
        { table: 'user_templates', filterColumn: 'owner_id' },
        { table: 'user_settings', filterColumn: 'user_id' },
        { table: 'flashcard_decks', filterColumn: 'owner_id' },
        { table: 'flashcard_assignments', filterColumn: 'owner_id' },
        { table: 'flashcard_reviews', filterColumn: 'owner_id' },
        { table: 'standard_mastery_targets', filterColumn: 'owner_id' },
        { table: 'news_flashes', filterColumn: 'owner_id' },
        { table: 'news_flash_reads', filterColumn: 'owner_id' },
        { table: 'question_bank_items', filterColumn: 'owner_id' },
        { table: 'document_comments', filterColumn: 'owner_id' },
        { table: 'notification_dismissals', filterColumn: 'owner_id' },
        { table: 'comparative_matchups', filterColumn: 'owner_id' },
    ];
    private static readonly REALTIME_DEBOUNCE_MS = 800;

    // Material sharing/co-teaching (095/096): a colleague's rubric, test or folder is readable but
    // never appears in REALTIME_TABLES's owner-scoped fetch, so it gets a second, narrower
    // subscription (owner_id <> me — RLS still decides what actually gets delivered) that feeds
    // pendingSharedMaterialTables/onSharedMaterialChange instead.
    private static readonly SHARED_MATERIAL_TABLES: readonly string[] = ['rubrics', 'tests', 'folders'];

    // Tables hydratePartial() can refresh in isolation (must stay in sync with its switch). Any
    // realtime-subscribed table NOT listed here (e.g. user_settings) degrades to a full hydrate.
    private static readonly PARTIAL_HYDRATE_TABLES = new Set<string>([
        'rubrics',
        'folders',
        'classes',
        'students',
        'student_rubrics',
        'attachments',
        'grade_scales',
        // comment_snippets / comment_bank intentionally excluded: their full hydrate lifts legacy
        // snippets into comment_bank AND back-fills them as real rows (upsertCommentBankItem). A
        // partial refresh can't replicate that safely, so a change there falls back to a full hydrate.
        'export_templates',
        'favorite_standards',
        'self_assessments',
        'speaking_sessions',
        'analysis_results',
        'tests',
        'student_tests',
        'essay_templates',
        'grading_tasks',
        'messages',
        'essay_batch_assignments',
        'essay_offline_submissions',
        'user_templates',
        'flashcard_decks',
        'flashcard_assignments',
        'flashcard_reviews',
        'standard_mastery_targets',
        'news_flashes',
        'news_flash_reads',
        'question_bank_items',
        'document_comments',
        'notification_dismissals',
        'comparative_matchups',
    ]);

    // ── Status ────────────────────────────────────────────────────────────────

    getStatus(): SyncStatus {
        return this.status;
    }
    /** Fetch progress of the in-flight full hydrate, or null when none is running. */
    getHydrateProgress(): { done: number; total: number } | null {
        return this.hydrateProgress;
    }
    getLastSyncAt(): string | null {
        return this.lastSyncAt;
    }
    isConnected(): boolean {
        return this.adapter.isConnected();
    }

    /**
     * Comment-bank hits ranked by Postgres; [] while offline (the composer ranks its local copy).
     * A failed RPC is logged and swallowed so the search box never shows an error for a nicety.
     */
    async searchPriorComments(query: string, limit = 6): Promise<PriorCommentHit[]> {
        if (!this.adapter.isConnected()) return [];
        try {
            return await this.adapter.searchPriorComments(query, limit);
        } catch (error) {
            console.warn('[sync] searchPriorComments failed', { error });
            return [];
        }
    }
    getCurrentUserId(): string | null {
        return this.adapter.getCurrentUserId();
    }

    private setStatus(s: SyncStatus) {
        this.status = s;
        this.notifyListeners();
    }

    subscribe(cb: () => void): () => void {
        this.listeners.add(cb);
        return () => this.listeners.delete(cb);
    }

    onAuthChange(cb: (user: DbUser | null) => void): () => void {
        this.authListeners.add(cb);
        return () => this.authListeners.delete(cb);
    }

    setToastFn(fn: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void) {
        this.toastFn = fn;
    }

    private notifyListeners() {
        this.listeners.forEach((cb) => cb());
    }

    private notifyAuthChange(user: DbUser | null) {
        this.authListeners.forEach((cb) => cb(user));
    }

    onNetworkReconnect(cb: () => void): () => void {
        this.reconnectListeners.add(cb);
        return () => this.reconnectListeners.delete(cb);
    }

    private notifyReconnect() {
        this.reconnectListeners.forEach((cb) => cb());
    }

    /** Receives the result of a hydrate() that outlived its timeout (see hydrate()). */
    onLateHydrate(cb: (result: HydrateResult) => void): () => void {
        this.lateHydrateListeners.add(cb);
        return () => this.lateHydrateListeners.delete(cb);
    }

    /**
     * Realtime-specific listener: receives the set of tables that changed since the last tick, so
     * the handler can refresh only those collections (via hydratePartial) instead of a full hydrate.
     * If nothing registers here, realtime falls back to a full-hydrate reconnect.
     */
    onRealtimeChange(cb: (tables: string[]) => void): () => void {
        this.realtimeListeners.add(cb);
        return () => this.realtimeListeners.delete(cb);
    }

    /**
     * Row-level changes decoded straight from realtime events, for the tables that can be applied
     * without refetching. Without a listener every event falls back to a table refresh, as before.
     */
    onRealtimeRows(cb: (changes: RowChange[]) => void): () => void {
        this.realtimeRowListeners.add(cb);
        return () => this.realtimeRowListeners.delete(cb);
    }

    /**
     * Fires when a colleague's shared or co-taught rubric, test or folder changes (see
     * SHARED_MATERIAL_TABLES) — never the teacher's own rows, which go through
     * onRealtimeChange/hydratePartial instead. useSharedMaterials uses this to refresh its cache
     * live rather than waiting for the next manual refresh/reconnect.
     */
    onSharedMaterialChange(cb: (tables: string[]) => void): () => void {
        this.sharedMaterialListeners.add(cb);
        return () => this.sharedMaterialListeners.delete(cb);
    }

    /** Start listening for browser online/offline events. Idempotent. */
    startNetworkListener(): void {
        if (this.networkListenerActive) return;
        this.networkListenerActive = true;
        window.addEventListener('online', () => {
            this.setStatus('idle');
            this.flushPendingQueue()
                .finally(() => this.notifyReconnect())
                .catch(console.warn);
        });
        window.addEventListener('offline', () => {
            this.setStatus('offline');
        });
    }

    /** Retry all queued writes that failed while offline. */
    async flushPendingQueue(): Promise<void> {
        if (this.flushInProgress) return;
        this.flushInProgress = true;
        const queue = loadPendingQueue();
        if (queue.length === 0 || !this.adapter.isConnected()) {
            this.flushInProgress = false;
            return;
        }
        this.setStatus('syncing');
        // The queue belongs to whoever is signed in as the flush starts.
        const owner = this.adapter.getCurrentUserId();
        try {
            // Queue order is kept (a grade needs its student to exist first), but a run of adjacent
            // ops on the same entity and action goes out as one request where a batch shape exists.
            // Each run is cleared from the queue as soon as it lands, so an interrupted flush does
            // not replay what already went through.
            let i = 0;
            while (i < queue.length) {
                if (!this.adapter.isConnected()) break;
                let j = i + 1;
                while (
                    j < queue.length &&
                    j - i < BATCH_CHUNK_SIZE &&
                    queue[j].entity === queue[i].entity &&
                    queue[j].action === queue[i].action
                ) {
                    j++;
                }
                const run = queue.slice(i, j);
                i = j;
                const landed = await this.flushRun(run, owner);
                if (landed.length > 0) removePendingWrites(landed);
                if (landed.length < run.length) break;
            }
        } finally {
            this.flushInProgress = false;
            this.setStatus('idle');
        }
    }

    /**
     * Pushes one run of queued ops; resolves with the ids of those that provably went through. If the
     * account changes part-way it stops there: the rest stay queued (they replay correctly if the same
     * account signs back in, and are wiped with the local data if a different one does).
     */
    private async flushRun(run: PendingWrite[], owner: string | null): Promise<string[]> {
        const { entity, action } = run[0];
        const guard = this.ownerGuard(owner);
        const idOf = (op: PendingWrite) =>
            op.entityId ?? (op.payload as { id?: string } | null)?.id ?? (op.payload as { guid?: string } | null)?.guid;
        const landed: string[] = [];
        try {
            if (run.length > 1) {
                const ids = run.map(idOf);
                if (ids.every((id): id is string => id !== undefined)) {
                    const keys = ids.map((id) => StorageSyncService.writeKey(entity, id));
                    const batched = await this.serialize(keys, () =>
                        action === 'upsert'
                            ? this.tryBatchUpsert(
                                  entity,
                                  run.map((op) => op.payload),
                                  ids,
                                  guard
                              )
                            : this.tryBatchDelete(entity, ids, guard)
                    );
                    if (batched) return this.adapter.isConnected() ? run.map((op) => op.id) : [];
                }
            }
            for (const op of run) {
                if (!this.adapter.isConnected()) break;
                await this.pushGuarded(op.entity, op.action, op.payload, op.entityId, owner);
                // A failed push is queued again inside pushOneNow and returns normally — only count it
                // when still connected, because a disconnect during the call returns early without
                // syncing or re-queuing.
                if (!this.adapter.isConnected()) break;
                landed.push(op.id);
            }
        } catch (e) {
            if (!(e instanceof AccountChangedError)) throw e;
            this.reportDroppedForAccount(`queued ${entity} ${action}`);
        }
        return landed;
    }

    // ── Connection ────────────────────────────────────────────────────────────

    /**
     * Initialise the Supabase client for auth/OAuth without connecting for data sync.
     * Called on app startup so existing sessions and OAuth callbacks are detected.
     */
    async initAuth(config: DatabaseConfig): Promise<boolean> {
        const ok = await this.adapter.initClient(config);
        if (ok) {
            this.adapter.setAuthChangeListener((user) => {
                this.notifyAuthChange(user);
                this.notifyListeners();
            });
        }
        return ok;
    }

    /** True if the adapter has an active session (real or anonymous). */
    hasSession(): boolean {
        return this.adapter.hasSession();
    }

    async configure(config: DatabaseConfig): Promise<boolean> {
        const ok = await this.adapter.connect(config);
        if (ok) {
            // startRealtimeSync() is a no-op while a channel already exists, so without
            // this, configure() called twice without an intervening disconnect()/signOut()
            // (e.g. an owner switch) would leave the realtime subscription scoped to the
            // previous user's uid.
            this.stopRealtimeSync();
            this.guardOwnerSwitch();
            this.setStatus('idle');
            this.adapter.setAuthChangeListener((user) => {
                this.notifyAuthChange(user);
                this.notifyListeners();
            });
            this.startNetworkListener();
            this.startRealtimeSync();
            // Flush any writes that failed in a previous session. Awaited (not fire-and-forget)
            // so a subsequent hydrate() can't race a GET against an in-flight queued write and
            // pull a snapshot that predates it — flushPendingQueue() itself short-circuits
            // near-instantly when the queue is empty, so this costs nothing in the common case.
            await this.flushPendingQueue().catch(console.warn);
        } else {
            this.setStatus('error');
        }
        return ok;
    }

    /**
     * Subscribes to Postgres change events on every synced table (RLS, plus a per-row filter for
     * most tables, scope what's delivered to the current user) so edits made on another device —
     * or, for student_rubrics/student_tests and shared rubrics/tests/folders, by a co-teacher or
     * sharing colleague — show up without waiting for reconnect or next login. Bursts of changes
     * are debounced into a single refresh — this is a "something changed, go refetch" signal, not
     * a delta transport, so it reuses the already-correct hydrate()+mergeStoreData() pipeline (via
     * the reconnect-listener callback) instead of hand-decoding ~20 different row shapes into app
     * objects a second time.
     */
    private startRealtimeSync(): void {
        const client = this.adapter.getClient();
        const uid = this.adapter.getCurrentUserId();
        if (!client || !uid || this.realtimeChannel) return;
        const channel = client.channel(`sync:${uid}`);
        for (const { table, filterColumn } of StorageSyncService.REALTIME_TABLES) {
            channel.on(
                'postgres_changes',
                filterColumn
                    ? { event: '*', schema: 'public', table, filter: `${filterColumn}=eq.${uid}` }
                    : { event: '*', schema: 'public', table },
                (payload?: unknown) => this.onRealtimeEvent(table, payload)
            );
        }
        // Second binding, same channel: a colleague's row on rubrics/tests/folders (owner_id <>
        // me) — RLS (095/096) still decides what's actually delivered — refreshes
        // useSharedMaterials instead of hydratePartial (see SHARED_MATERIAL_TABLES above).
        for (const table of StorageSyncService.SHARED_MATERIAL_TABLES) {
            channel.on(
                'postgres_changes',
                { event: '*', schema: 'public', table, filter: `owner_id=neq.${uid}` },
                () => {
                    this.pendingSharedMaterialTables.add(table);
                    this.scheduleSharedMaterialRefresh();
                }
            );
        }
        this.realtimeGap = false;
        channel.subscribe((status: string) => {
            // A channel we already tore down (sign-out, owner switch) is not a dropped connection.
            if (this.realtimeChannel !== channel) return;
            if (status === 'SUBSCRIBED') {
                // Events sent while the channel was down are never replayed, and a row-level apply
                // cannot repair a gap the way a whole-table refetch did — so re-sync everything.
                if (this.realtimeGap) {
                    this.realtimeGap = false;
                    this.notifyReconnect();
                }
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                this.realtimeGap = true;
            }
        });
        this.realtimeChannel = channel;
    }

    private stopRealtimeSync(): void {
        if (this.realtimeDebounceTimer) {
            clearTimeout(this.realtimeDebounceTimer);
            this.realtimeDebounceTimer = null;
        }
        if (this.sharedMaterialDebounceTimer) {
            clearTimeout(this.sharedMaterialDebounceTimer);
            this.sharedMaterialDebounceTimer = null;
        }
        this.pendingRealtimeTables.clear();
        this.pendingRealtimeEvents.clear();
        this.pendingSharedMaterialTables.clear();
        if (this.realtimeChannel) {
            const channel = this.realtimeChannel;
            // Detach first so the CLOSED this triggers is not mistaken for a dropped connection.
            this.realtimeChannel = null;
            this.adapter.getClient()?.removeChannel(channel);
        }
    }

    private scheduleSharedMaterialRefresh(): void {
        if (this.sharedMaterialDebounceTimer) clearTimeout(this.sharedMaterialDebounceTimer);
        this.sharedMaterialDebounceTimer = setTimeout(() => {
            this.sharedMaterialDebounceTimer = null;
            const changed = Array.from(this.pendingSharedMaterialTables);
            this.pendingSharedMaterialTables.clear();
            if (changed.length > 0) this.sharedMaterialListeners.forEach((cb) => cb(changed));
        }, StorageSyncService.REALTIME_DEBOUNCE_MS);
    }

    private onRealtimeEvent(table: string, payload?: unknown): void {
        if (!payload || this.realtimeRowListeners.size === 0 || !this.canApplyRows(table)) {
            this.pendingRealtimeTables.add(table);
        } else {
            const events = this.pendingRealtimeEvents.get(table) ?? [];
            events.push(payload);
            this.pendingRealtimeEvents.set(table, events);
        }
        this.scheduleRealtimeRefresh();
    }

    /** Roster-scoped pulls narrow their rows for an admin's "mine" view; an event can't know that. */
    private canApplyRows(table: string): boolean {
        if (!canApplyRow(table)) return false;
        return !(this.rosterFetch !== 'all' && ROSTER_SCOPED_TABLES.has(table));
    }

    private scheduleRealtimeRefresh(): void {
        if (this.realtimeDebounceTimer) clearTimeout(this.realtimeDebounceTimer);
        this.realtimeDebounceTimer = setTimeout(() => {
            this.realtimeDebounceTimer = null;
            const refetch = new Set(this.pendingRealtimeTables);
            this.pendingRealtimeTables.clear();
            const rowChanges: RowChange[] = [];
            for (const [table, events] of this.pendingRealtimeEvents) {
                // The refetch waits for the hydrate, so its older copy cannot land on top of this one.
                const decoded =
                    events.length > StorageSyncService.REALTIME_MAX_ROWS_PER_TABLE ||
                    (this.hydratesRunning > 0 && hydrateCanOverwrite(table))
                        ? null
                        : this.decodeAll(table, events);
                if (decoded) rowChanges.push(...decoded);
                else refetch.add(table);
            }
            this.pendingRealtimeEvents.clear();

            if (rowChanges.length > 0) this.realtimeRowListeners.forEach((cb) => cb(rowChanges));
            if (refetch.size === 0) return;
            // Prefer the targeted path: refresh only the collections whose tables changed
            // (a remote edit to one rubric shouldn't re-pull all ~30 tables). If nothing is
            // registered for it, fall back to a full-hydrate reconnect, which — like
            // onNetworkReconnect — hydrates, merges against pending writes, and flushes.
            const changed = Array.from(refetch);
            if (this.realtimeListeners.size > 0) {
                this.realtimeListeners.forEach((cb) => cb(changed));
            } else {
                this.notifyReconnect();
            }
        }, StorageSyncService.REALTIME_DEBOUNCE_MS);
    }

    /** Every event for a table decoded, or null if any of them can't be applied safely. */
    private decodeAll(table: string, events: unknown[]): RowChange[] | null {
        const out: RowChange[] = [];
        for (const event of events) {
            let changes: RowChange[] | null;
            try {
                changes = decodeRealtimeEvent(table, event as never);
            } catch {
                changes = null;
            }
            if (!changes) return null;
            out.push(...changes);
        }
        return out;
    }

    private wipedLocalDataOnConfigure = false;

    /** True when the last configure() wiped local data because a different user signed in. */
    didWipeLocalData(): boolean {
        return this.wipedLocalDataOnConfigure;
    }

    // Local data (including the pending-sync queue) always belongs to exactly one
    // account. If a different user signs in on this browser, wipe it BEFORE the
    // pending queue is flushed so the previous user's edits are never pushed into
    // the new user's account.
    private guardOwnerSwitch(): void {
        this.wipedLocalDataOnConfigure = false;
        try {
            const uid = this.adapter.getCurrentUserId();
            if (!uid) return;
            // An anonymous session is a fallback identity (connect() calls
            // signInAnonymously() whenever it can't read a real session — including
            // a transient race right after a page reload, before Supabase-js has
            // finished restoring the persisted session from storage), not a
            // genuine different user. Never wipe — or overwrite the stored owner —
            // because of one; a later reconnect with the real session should still
            // compare against the last known real owner.
            if (this.adapter.isAnonymousSession()) return;
            const previousOwner = localStorage.getItem(OWNER_KEY);
            if (previousOwner && previousOwner !== uid) {
                void clearLocalData();
                this.lastSyncAt = null;
                this.wipedLocalDataOnConfigure = true;
            }
            localStorage.setItem(OWNER_KEY, uid);
        } catch {
            // storage unavailable — skip the guard
        }
    }

    disconnect() {
        this.stopRealtimeSync();
        this.adapter.disconnect();
        this.setStatus('offline');
        clearSupabaseConfig();
    }

    /** Recordings whose only copy is on this device; read it while still signed in. */
    deviceOnlyRecordingIds(): Promise<string[]> {
        return this.recordingSync.deviceOnlyRecordingIds();
    }

    /** Bumped when a sign-out starts, while the adapter can still report the account that is leaving. */
    getSignOutCount(): number {
        return this.signOutCount;
    }

    async signOut(): Promise<void> {
        this.signOutCount++;
        this.stopRealtimeSync();
        clearSignedUrlCache();
        try {
            await this.adapter.signOut();
        } finally {
            clearSignedUrlCache();
        }
        this.setStatus('offline');
        clearSupabaseConfig();
    }

    async signInWithGoogle(): Promise<{ error?: string }> {
        return this.adapter.signInWithGoogle();
    }

    async signInWithMicrosoftPersonal(): Promise<{ error?: string }> {
        return this.adapter.signInWithMicrosoftPersonal();
    }

    async signInWithAzureAD(): Promise<{ error?: string }> {
        return this.adapter.signInWithAzureAD();
    }

    // ── Profile management (pass-through to adapter) ──────────────────────────

    async fetchMyProfile(): Promise<DbUser | null> {
        return this.adapter.fetchMyProfile();
    }

    async updateMyProfile(updates: { displayName?: string }): Promise<SyncResult> {
        return this.adapter.updateMyProfile(updates);
    }

    async fetchAllProfiles(): Promise<DbUser[]> {
        return this.adapter.fetchAllProfiles();
    }

    async updateUserRole(userId: string, role: 'admin' | 'teacher' | 'student'): Promise<SyncResult> {
        return this.adapter.updateUserRole(userId, role);
    }

    // ── Schools ───────────────────────────────────────────────────────────────

    async fetchSchools() {
        return this.adapter.fetchSchools();
    }
    async createSchool(name: string, retentionYears: number) {
        return this.adapter.createSchool(name, retentionYears);
    }
    async joinSchool(schoolId: string) {
        return this.adapter.joinSchool(schoolId);
    }
    async updateSchool(schoolId: string, updates: { name?: string; retentionYears?: number }) {
        return this.adapter.updateSchool(schoolId, updates);
    }
    async deleteSchool(schoolId: string) {
        return this.adapter.deleteSchool(schoolId);
    }
    async fetchSchoolMembers(schoolId: string) {
        return this.adapter.fetchSchoolMembers(schoolId);
    }
    async removeSchoolMember(schoolId: string, profileId: string) {
        return this.adapter.removeSchoolMember(schoolId, profileId);
    }

    // ── Essay management (pass-through to adapter) ───────────────────────────

    async saveEssayAssignment(a: EssayAssignment): Promise<SyncResult> {
        return this.adapter.saveEssayAssignment(a);
    }

    /** Set/reset a student's portal login password — the OTP-email alternative. */
    async setStudentPassword(studentEmail: string, password: string): Promise<SyncResult> {
        return this.adapter.setStudentPassword(studentEmail, password);
    }

    async notifyStudentMessage(studentId: string, contextLabel: string | null, bodyPreview: string): Promise<void> {
        return this.adapter.notifyStudentMessage(studentId, contextLabel, bodyPreview);
    }

    async notifyStudentGraded(studentId: string, rubricName: string): Promise<void> {
        return this.adapter.notifyStudentGraded(studentId, rubricName);
    }

    async deleteEssayAssignment(teacherKey: string): Promise<SyncResult> {
        return this.adapter.deleteEssayAssignment(teacherKey);
    }

    async fetchEssaySubmissions(teacherKey: string) {
        return this.adapter.fetchEssaySubmissions(teacherKey);
    }

    async fetchEssaySubmissionsForStudent(rubricId: string, studentId: string) {
        return this.adapter.fetchEssaySubmissionsForStudent(rubricId, studentId);
    }

    async fetchAllEssaySubmissions() {
        return this.adapter.fetchAllEssaySubmissions();
    }

    async fetchMyMarkedDocuments() {
        return this.adapter.fetchMyMarkedDocuments();
    }

    async fetchMyEssayAssignments() {
        return this.adapter.fetchMyEssayAssignments();
    }

    async saveTestAssignment(a: TestAssignment): Promise<SyncResult> {
        return this.adapter.saveTestAssignment(a);
    }

    async deleteTestAssignments(testId: string, studentIds: string[]): Promise<SyncResult> {
        return this.adapter.deleteTestAssignments(testId, studentIds);
    }

    async fetchMyTestAssignments() {
        return this.adapter.fetchMyTestAssignments();
    }

    async fetchAssignedTestContent(testId: string): Promise<Test | null> {
        return this.adapter.fetchAssignedTestContent(testId);
    }

    async fetchMyReadAloudAccommodation(studentId: string): Promise<boolean> {
        return this.adapter.fetchMyReadAloudAccommodation(studentId);
    }

    async fetchMyTimeAccommodation(studentId: string): Promise<TimeAccommodation | undefined> {
        return this.adapter.fetchMyTimeAccommodation(studentId);
    }

    async fetchTestAssignmentTeacherKeys(testId: string): Promise<Record<string, string>> {
        return this.adapter.fetchTestAssignmentTeacherKeys(testId);
    }

    async fetchTestAssignmentWindows(testId: string): Promise<Record<string, TestAssignmentWindow>> {
        return this.adapter.fetchTestAssignmentWindows(testId);
    }

    async fetchMyUpcomingAssignments(): Promise<StudentUpcomingAssignment[]> {
        return this.adapter.fetchMyUpcomingAssignments();
    }

    async setPlacementOverride(assignmentId: string, direction: 'up' | 'down'): Promise<void> {
        return this.adapter.setPlacementOverride(assignmentId, direction);
    }

    async fetchConvergedPlacementSessions() {
        return this.adapter.fetchConvergedPlacementSessions();
    }

    async fetchMyMessages() {
        return this.adapter.fetchMyMessages();
    }

    async sendMessageAsStudent(m: Message): Promise<SyncResult> {
        return this.adapter.sendMessageAsStudent(m);
    }

    async markMessagesReadByStudent(ids: string[]): Promise<SyncResult> {
        return this.adapter.markMessagesReadByStudent(ids);
    }

    async fetchMyFlashcardAssignments(): Promise<FlashcardAssignment[]> {
        return this.adapter.fetchMyFlashcardAssignments();
    }

    async fetchAssignedFlashcardDeck(deckId: string): Promise<FlashcardDeck | null> {
        return this.adapter.fetchAssignedFlashcardDeck(deckId);
    }

    async fetchMyFlashcardReview(deckId: string, studentId: string): Promise<FlashcardReview | null> {
        return this.adapter.fetchMyFlashcardReview(deckId, studentId);
    }

    // Phase 18.4: fetched only when the version-history UI opens, never as part
    // of hydrate() — see fetchRubrics()'s much larger sibling above.
    async fetchRubricVersions(rubricId: string): Promise<RubricVersion[]> {
        return this.adapter.fetchRubricVersions(rubricId);
    }

    async saveFlashcardReviewAsStudent(r: FlashcardReview): Promise<SyncResult> {
        return this.adapter.saveFlashcardReviewAsStudent(r);
    }

    // Portal student's own authored decks (migration 068).
    async fetchMyStudentFlashcardDecks(studentId: string): Promise<FlashcardDeck[]> {
        return this.adapter.fetchMyStudentFlashcardDecks(studentId);
    }

    async saveFlashcardDeckAsStudent(d: FlashcardDeck): Promise<SyncResult> {
        return this.adapter.saveFlashcardDeckAsStudent(d);
    }

    async deleteFlashcardDeckAsStudent(id: string): Promise<SyncResult> {
        return this.adapter.deleteFlashcardDeckAsStudent(id);
    }

    async fetchMyNewsFlashes(): Promise<NewsFlash[]> {
        return this.adapter.fetchMyNewsFlashes();
    }

    async markNewsFlashReadAsStudent(r: NewsFlashRead): Promise<SyncResult> {
        return this.adapter.markNewsFlashReadAsStudent(r);
    }

    async fetchEssayAssignmentByKey(teacherKey: string) {
        return this.adapter.fetchEssayAssignmentByKey(teacherKey);
    }

    async deleteEssaySubmission(submissionId: string, storagePath: string): Promise<SyncResult> {
        return this.adapter.deleteEssaySubmission(submissionId, storagePath);
    }

    async getEssaySignedUrl(storagePath: string): Promise<string | null> {
        return this.adapter.getEssaySignedUrl(storagePath);
    }

    // ── Hydration (DB → app state) ────────────────────────────────────────────

    private static readonly HYDRATE_TIMEOUT_MS = 8000;
    // Number of fetches tracked across the hydrate pool — a unit test pins done === total.
    static readonly HYDRATE_FETCH_COUNT = 36;
    private static readonly HYDRATE_CONCURRENCY = 18;
    private hydrationGeneration = 0;
    private rosterFetch: RosterFetchMode = 'all';
    /** Settles when the last started full pull does — see the wait in hydratePartial. */
    private hydrateSettled: Promise<void> = Promise.resolve();
    private hydratesRunning = 0;
    private hydrateProgress: { done: number; total: number } | null = null;

    /**
     * Narrows every roster pull (hydrate, partial hydrate, realtime refresh) to the classes this
     * user owns or co-teaches. Set by AppContext from the roster scope before the first hydrate.
     */
    setRosterFetch(mode: RosterFetchMode): void {
        this.rosterFetch = mode;
    }

    /**
     * Resolves when no full pull is in flight — including one that started while waiting, since a
     * hydrate begun before a scope change carries the wider roster and must merge first.
     */
    private async waitForHydrate(): Promise<void> {
        let settled = this.hydrateSettled;
        await settled;
        while (settled !== this.hydrateSettled) {
            settled = this.hydrateSettled;
            await settled;
        }
    }

    /** The roster every narrowed pull filters on; `undefined` asks for the whole school. */
    private async myRoster(): Promise<MyRoster | undefined> {
        if (this.rosterFetch !== 'mine') return undefined;
        // A failed lookup must not cost the user their roster, and an admin who teaches nothing
        // has nothing to narrow to — their view resolves to the whole school anyway.
        const roster = await this.adapter.resolveMyRoster().catch(() => undefined);
        return roster && roster.classIds.length > 0 ? roster : undefined;
    }

    async hydrate(): Promise<HydrateResult> {
        const gen = ++this.hydrationGeneration;
        const impl = this._hydrateImpl(gen);
        this.hydratesRunning++;
        this.hydrateSettled = impl.then(
            () => void this.hydratesRunning--,
            () => void this.hydratesRunning--
        );
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), StorageSyncService.HYDRATE_TIMEOUT_MS);
        });
        try {
            const result = await Promise.race([impl, timeout]);
            if (result) return result;
        } finally {
            clearTimeout(timer);
        }
        // A large account on a cold cache (fresh private window) can take longer than the
        // timeout. Don't drop that pull: let the caller enter the app on local data and hand
        // the cloud snapshot to onLateHydrate listeners when it lands. The status stays
        // 'syncing' (and the progress indicator up) until then.
        void impl.then((late) => {
            if (gen === this.hydrationGeneration) this.lateHydrateListeners.forEach((cb) => cb(late));
        });
        return { data: null };
    }

    /** Quota-safe last-sync bookkeeping: a full localStorage must never throw into a hydrate. */
    private stampLastSync(): void {
        const now = new Date().toISOString();
        this.lastSyncAt = now;
        try {
            localStorage.setItem(LAST_SYNC_KEY, now);
        } catch {
            // Quota full or storage blocked — last-sync is advisory, the data is already merged.
        }
    }

    private trackHydrate<T extends readonly unknown[] | []>(
        gen: number,
        fetches: T
    ): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
        fetches.forEach((p) =>
            Promise.resolve(p).then(
                () => {
                    if (gen !== this.hydrationGeneration || !this.hydrateProgress) return;
                    this.hydrateProgress = { ...this.hydrateProgress, done: this.hydrateProgress.done + 1 };
                    this.notifyListeners();
                },
                () => {}
            )
        );
        return Promise.all(fetches);
    }

    private async _hydrateImpl(gen: number): Promise<HydrateResult> {
        if (!this.adapter.isConnected()) {
            this.hydrateProgress = null;
            return { data: null };
        }
        this.hydrateProgress = { done: 0, total: StorageSyncService.HYDRATE_FETCH_COUNT };
        this.setStatus('syncing');
        const fetchErrors: unknown[] = [];
        try {
            // One bounded pool for every collection rather than two serial waves: the second wave's
            // eleven requests no longer wait on the slowest of the first, the roster lookup only
            // delays the four roster-scoped pulls, and the heaviest tables start first. The cap keeps
            // the burst at or below the old first wave's size, which a flaky offline-sync e2e once
            // objected to.
            const limit = createLimiter(StorageSyncService.HYDRATE_CONCURRENCY);
            const a = this.adapter;
            const rosterPromise = this.myRoster();
            const startedAt = performance.now();
            const topped: IncrementalOutput = { changes: [], watermarks: {}, reports: [] };
            // Runs inside a pool slot already (via `scoped` or `limit`), so it must not take another.
            const topUp = <T>(id: IncrementalSpec['id'], full: () => Promise<T[]>) =>
                this.fetchIncrementally(
                    INCREMENTAL_SPECS.find((s) => s.id === id)!,
                    full,
                    topped
                );
            const scoped = async <T>(fetch: (roster: MyRoster | undefined) => Promise<T>) => {
                const roster = await rosterPromise;
                return limit(() => fetch(roster));
            };
            const [
                studentRubrics,
                peerReviews,
                students,
                flashcardReviews,
                studentTests,
                attachments,
                rubrics,
                messages,
                folders,
                classes,
                gradeScales,
                commentSnippets,
                commentBank,
                exportTemplates,
                favoriteStandards,
                selfAssessments,
                speakingSessions,
                analysisResults,
                tests,
                essayTemplates,
                gradingTasks,
                essayAssignments,
                essaySubmissions,
                userTemplates,
                settings,
                profileFull,
                flashcardDecks,
                flashcardAssignments,
                standardMasteryTargets,
                newsFlashes,
                newsFlashReads,
                questionBank,
                documentComments,
                documentMarks,
                notificationDismissals,
                comparativeMatchups,
            ] = await this.trackHydrate(
                gen,
                skipFailed(fetchErrors, [
                    scoped((r) => topUp('studentRubrics', () => a.fetchStudentRubrics(r))),
                    scoped((r) => topUp('peerReviews', () => a.fetchPeerReviews(r))),
                    scoped((r) => topUp('students', () => a.fetchStudents(r))),
                    limit(() => a.fetchFlashcardReviews()),
                    limit(() => a.fetchStudentTests()),
                    limit(() => topUp('attachments', () => this.attachmentSync.hydrateAttachments())),
                    limit(() => a.fetchRubrics()),
                    limit(() => a.fetchMessages()),
                    limit(() => a.fetchFolders()),
                    scoped((r) => topUp('classes', () => a.fetchClasses(r))),
                    limit(() => a.fetchGradeScales()),
                    limit(() => a.fetchCommentSnippets()),
                    limit(() => a.fetchCommentBank()),
                    limit(() => this.attachmentSync.hydrateExportTemplates()),
                    limit(() => a.fetchFavoriteStandards()),
                    limit(() => topUp('selfAssessments', () => a.fetchSelfAssessments())),
                    limit(() => topUp('speakingSessions', () => a.fetchSpeakingSessions())),
                    limit(() => topUp('analysisResults', () => a.fetchAnalysisResults())),
                    limit(() => a.fetchTests()),
                    limit(() => a.fetchEssayTemplates()),
                    limit(() => a.fetchGradingTasks()),
                    limit(() => a.fetchEssayBatchAssignments()),
                    limit(() => a.fetchEssayOfflineSubmissions()),
                    limit(() => a.fetchUserTemplates()),
                    limit(() => a.fetchSettings()),
                    // school-aware profile fetched in-parallel here (one round-trip), rather than a
                    // second sequential profiles query after the fetches.
                    limit(() => a.fetchMyProfileWithSchool()),
                    limit(() => a.fetchFlashcardDecks()),
                    limit(() => a.fetchFlashcardAssignments()),
                    limit(() => a.fetchStandardMasteryTargets()),
                    limit(() => a.fetchNewsFlashes()),
                    limit(() => a.fetchNewsFlashReads()),
                    limit(() => a.fetchQuestionBank()),
                    limit(() => a.fetchDocumentComments()),
                    limit(() => a.fetchDocumentMarks()),
                    limit(() => a.fetchNotificationDismissals()),
                    limit(() => a.fetchComparativeMatchups()),
                ])
            );

            // Back-compat read path (Phase 18.4): rubrics synced before this phase still
            // carry an embedded `versions` array in their jsonb row. Lift it into the
            // dedicated per-rubric version store on first sight and strip it here so it
            // never re-enters app state.
            const migratedRubrics = rubrics?.map(migrateLegacyRubricVersions);

            // Back-compat read path (comment-bank consolidation): any pre-existing
            // `comment_snippets` rows get lifted into `commentBank` on every hydrate —
            // intentionally not one-time, since the remote table itself is left in
            // place (not deleted) rather than forcing a destructive backfill; this is
            // cheap and a no-op once nothing is left to migrate. Newly-lifted items are
            // also pushed to `comment_bank` (fire-and-forget, idempotent upsert) so they
            // become real rows — otherwise they'd stay purely in-memory (recomputed every
            // hydrate) and could never be marked shared-with-department.
            // Needs both fetches: without the snippets, the bank would lack the lifted items and
            // the merge would delete their local copies — so a failure in either skips commentBank.
            const mergedCommentBank =
                commentBank && commentSnippets && mergeLegacyCommentSnippets(commentSnippets, commentBank);
            if (mergedCommentBank && commentBank && mergedCommentBank !== commentBank) {
                const existingIds = new Set(commentBank.map((item) => item.id));
                mergedCommentBank
                    .filter((item) => !existingIds.has(item.id))
                    .forEach((item) => this.adapter.upsertCommentBankItem(item));
            }

            // The profile.role is authoritative; always override whatever userRole
            // is stored in user_settings so the DB is the single source of truth.
            // If the profile has no school_id the user needs to complete onboarding.
            // A failed settings fetch (undefined) keeps local settings rather than resetting
            // them to defaults; null means the user genuinely has no settings row yet.
            let mergedSettings =
                settings === undefined
                    ? undefined
                    : profileFull?.role
                      ? {
                            ...DEFAULT_SETTINGS,
                            ...(settings ?? {}),
                            userRole: profileFull.role,
                            userId: profileFull.id,
                            ...(profileFull.email ? { userEmail: profileFull.email } : {}),
                        }
                      : (settings ?? undefined);

            if (mergedSettings && profileFull) {
                if (profileFull.role === 'student') {
                    // Students don't create/join a school during onboarding — their
                    // profile.role being set is enough to consider onboarding complete,
                    // and it persists in the DB so re-logging in never re-prompts them.
                    const schoolName = profileFull.schoolId
                        ? await this.adapter.fetchSchoolName(profileFull.schoolId)
                        : undefined;
                    mergedSettings = {
                        ...mergedSettings,
                        needsOnboarding: false,
                        schoolId: profileFull.schoolId,
                        schoolName,
                    };
                } else if (!profileFull.schoolId) {
                    mergedSettings = { ...mergedSettings, needsOnboarding: true };
                } else {
                    mergedSettings = {
                        ...mergedSettings,
                        needsOnboarding: false,
                        schoolId: profileFull.schoolId,
                        schoolName: await this.adapter.fetchSchoolName(profileFull.schoolId),
                    };
                }
            }

            const result: Partial<StoreData> = {
                rubrics: migratedRubrics,
                folders,
                classes: classes?.length ? classes : undefined,
                students,
                studentRubrics,
                peerReviews,
                gradeScales: gradeScales?.length ? gradeScales : undefined,
                commentBank: mergedCommentBank?.length ? mergedCommentBank : undefined,
                exportTemplates,
                favoriteStandards,
                selfAssessments,
                speakingSessions,
                analysisResults,
                tests,
                studentTests,
                essayTemplates,
                gradingTasks,
                essayAssignments,
                essaySubmissions,
                userTemplates,
                messages,
                flashcardDecks,
                flashcardAssignments,
                flashcardReviews,
                standardMasteryTargets,
                newsFlashes,
                newsFlashReads,
                questionBank,
                documentComments,
                documentMarks,
                notificationDismissals,
                comparativeMatchups,
                attachments,
                ...(mergedSettings ? { settings: mergedSettings as StoreData['settings'] } : {}),
            };

            // Remove undefined keys so the caller can merge cleanly with defaults
            Object.keys(result).forEach((k) => {
                if (result[k as keyof StoreData] === undefined) delete result[k as keyof StoreData];
            });

            // Final generation check: all async work (including post-profile fetches)
            // is complete. Only write side effects if this hydration is still active.
            if (gen !== this.hydrationGeneration) return { data: null };
            this.publishHydrateReport(topped, startedAt);
            if (fetchErrors.length > 0) {
                console.error('[sync] hydrate: some collections failed to load', fetchErrors);
                logEvent(
                    'sync',
                    'hydrate',
                    { failedCollections: fetchErrors.length, error: String(fetchErrors[0]) },
                    'error'
                );
                this.hydrateProgress = null;
                this.setStatus('error');
                return {
                    data: result,
                    error: `${fetchErrors.length} collection(s) failed to load`,
                    ...this.incrementalExtras(topped),
                };
            }
            this.stampLastSync();
            this.hydrateProgress = null;
            this.setStatus('idle');

            return { data: result, ...this.incrementalExtras(topped) };
        } catch (e) {
            console.error('[sync] hydrate failed', e);
            logEvent('sync', 'hydrate', { error: String(e) }, 'error');
            if (gen === this.hydrationGeneration) {
                this.hydrateProgress = null;
                this.setStatus('error');
            }
            return { data: null, error: String(e) };
        }
    }

    private lastHydrateReport: HydrateReport | null = null;
    // (collection, reason) pairs already sent to the error log this session, so a reconnect loop
    // reports a persistent problem once instead of using up the session's small error allowance.
    private reportedFallbacks = new Set<string>();

    /** How the most recent full hydrate went, per collection: topped up from a watermark, or fetched in full and why. */
    getHydrateReport(): HydrateReport | null {
        return this.lastHydrateReport;
    }

    private publishHydrateReport(out: IncrementalOutput, startedAt: number): void {
        const report = buildHydrateReport(out.reports, performance.now() - startedAt);
        this.lastHydrateReport = report;
        saveHydrateTally(addToTally(loadHydrateTally() ?? emptyHydrateTally(), report));
        // Recorded only in stress-test builds; the production logger keeps `error` rows alone.
        logEvent('sync', 'hydrate:report', reportMeta(report));
        for (const c of report.collections) {
            if (!c.reason || !isUnexpectedFallback(c.reason)) continue;
            const key = `${c.id}:${c.reason}`;
            if (this.reportedFallbacks.has(key)) continue;
            this.reportedFallbacks.add(key);
            // An unexpected fallback is safe but means the incremental saving is silently lost, which is
            // worth seeing in production; the payload is two identifiers, nothing a person wrote.
            logEvent('error', 'sync:incremental-fallback', { collection: c.id, reason: c.reason }, 'warn');
        }
    }

    /** Reads the app's current collections, so a delta can be checked against what the cache holds. */
    private localSnapshotProvider: (() => Partial<StoreData>) | null = null;

    setLocalSnapshotProvider(provider: (() => Partial<StoreData>) | null): void {
        this.localSnapshotProvider = provider;
    }

    private incrementalExtras(out: IncrementalOutput): Pick<HydrateResult, 'incremental' | 'watermarks'> {
        const userId = this.adapter.getCurrentUserId();
        return {
            ...(out.changes.length > 0 ? { incremental: out.changes } : {}),
            ...(userId && Object.keys(out.watermarks).length > 0
                ? { watermarks: { userId, collections: out.watermarks } }
                : {}),
        };
    }

    /**
     * Brings one collection up to date: topped up from the rows changed since its watermark when the
     * local cache can be vouched for, otherwise fetched in full. Resolves with the collection's rows
     * for a full fetch, or undefined when the changes went into `out` instead.
     *
     * The server's newest `updated_at` is read first, before any rows, so every row at or below that
     * mark is in whatever is fetched next; the mark becomes the new watermark once the caller has
     * the result safely persisted. Any failure of the delta path falls back to the full fetch.
     */
    private async fetchIncrementally<T>(
        spec: IncrementalSpec,
        full: () => Promise<T[]>,
        out: IncrementalOutput
    ): Promise<T[] | undefined> {
        const started = performance.now();
        const userId = this.adapter.getCurrentUserId();
        const report = (r: Omit<CollectionReport, 'id' | 'ms'>) =>
            out.reports.push({ id: spec.id, ms: Math.round(performance.now() - started), ...r });
        const fullFetch = async (reason: FallbackReason, horizon: string | null): Promise<T[]> => {
            const rows = await full();
            if (horizon && userId && this.rosterFetch === 'all') {
                out.watermarks[spec.id] = { wm: horizon, fullAt: new Date().toISOString() };
            }
            report({ mode: 'full', reason, upserts: 0, deletes: 0, patched: 0 });
            return rows;
        };

        // A narrowed admin view fetches only part of the table, so no watermark can describe it.
        if (!userId || this.rosterFetch !== 'all') {
            return fullFetch(this.rosterFetch !== 'all' ? 'roster-narrowed' : 'no-watermark', null);
        }
        let horizon: string | null;
        try {
            horizon = await this.adapter.fetchMaxUpdatedAt(spec);
        } catch {
            return fullFetch('horizon-failed', null);
        }

        const saved = loadWatermarks(userId)[spec.id];
        const local = this.localSnapshotProvider?.()[spec.id] as Array<{ id: string }> | undefined;
        const fresh =
            !!saved &&
            Number.isFinite(Date.parse(saved.fullAt)) &&
            Date.now() - Date.parse(saved.fullAt) < FULL_REFRESH_AFTER_MS;
        let reason: FallbackReason | null = null;
        if (!horizon) reason = 'empty';
        else if (!saved) reason = loadWithdrawnWatermarks(userId)[spec.id] ?? 'no-watermark';
        else if (!fresh) reason = 'stale-watermark';
        else if (!local) reason = 'no-local-state';

        if (!reason && horizon && saved && local) {
            try {
                const result = await this.deltaChanges(spec, saved.wm, horizon, local);
                if ('changes' in result) {
                    out.changes.push(...result.changes);
                    out.watermarks[spec.id] = { wm: horizon, fullAt: saved.fullAt };
                    report({
                        mode: 'delta',
                        upserts: result.changes.filter((c) => c.action === 'upsert').length - result.patched,
                        deletes: result.changes.filter((c) => c.action === 'delete').length,
                        patched: result.patched,
                    });
                    return undefined;
                }
                reason = result.fallback;
            } catch (e) {
                console.warn(`[sync] incremental ${spec.id} failed, fetching in full`, e);
                reason = 'delta-failed';
            }
        }
        return fullFetch(reason ?? 'delta-failed', horizon);
    }

    /**
     * The row changes that bring `local` up to date, or the reason the delta cannot be trusted and the
     * collection should be refetched whole.
     *
     * Rows changed since the watermark come straight from `updated_at`. A row that was deleted leaves
     * no trace there, so the server's exact count of rows at or below the horizon is compared with what
     * the cache will hold at or below it: when they agree nothing was deleted (every surviving row is
     * either unchanged and cached, or in the delta); when they differ the ids are compared to find the
     * deleted rows and any the cache lacks. Bounding both sides by the horizon keeps a row added
     * elsewhere during the hydrate from cancelling out a deletion this device never heard about.
     */
    private async deltaChanges(
        spec: IncrementalSpec,
        watermark: string,
        horizon: string,
        local: Array<{ id: string }>
    ): Promise<DeltaResult> {
        const since = new Date(Date.parse(watermark) - WATERMARK_OVERLAP_MS).toISOString();
        let changes: RowChange[] = [];
        const seen = new Set<string>();
        const upsert = (row: Record<string, unknown>): boolean => {
            const decoded = decodeRow(spec.table, row);
            if (!decoded || decoded.key !== spec.id || typeof row.id !== 'string') return false;
            changes.push({ key: spec.id, action: 'upsert', id: row.id, item: decoded.item });
            seen.add(row.id);
            return true;
        };
        const horizonMs = Date.parse(horizon);
        const pastHorizon = new Set<string>();
        for (const row of await this.adapter.fetchChangedRows(spec, since)) {
            if (!upsert(row)) return { fallback: 'undecodable-row' };
            if (Date.parse(row.updated_at as string) > horizonMs) pastHorizon.add(row.id as string);
        }

        // Unsent local creations are not on the server yet, so they must not count against it.
        const unsent = new Set<string>();
        for (const op of loadPendingQueue()) {
            if (op.entity !== spec.pendingEntity || op.action !== 'upsert') continue;
            const id = op.entityId ?? (op.payload as { id?: string } | null)?.id;
            if (id) unsent.add(id);
        }
        let patched = 0;
        const localIds = new Set(local.map((item) => item.id));
        const expected = new Set(seen);
        for (const id of localIds) if (!unsent.has(id)) expected.add(id);
        for (const id of pastHorizon) expected.delete(id);

        if (expected.size !== (await this.adapter.countRows(spec, horizon))) {
            const remoteIds = new Set(await this.adapter.fetchRowIds(spec));
            // A row the delta returned can be deleted before the ids are read; it must not come back.
            changes = changes.filter((c) => remoteIds.has(c.id));
            for (const id of seen) if (!remoteIds.has(id)) seen.delete(id);
            for (const id of localIds) {
                if (!unsent.has(id) && !remoteIds.has(id)) changes.push({ key: spec.id, action: 'delete', id });
            }
            const missing = [...remoteIds].filter((id) => !localIds.has(id) && !seen.has(id));
            // A cache missing a large share of a large collection is cheaper to rebuild than to patch.
            if (
                missing.length > MAX_RECONCILED_ROWS ||
                (remoteIds.size >= 100 && missing.length > remoteIds.size * 0.2)
            ) {
                return { fallback: 'too-many-missing' };
            }
            if (missing.length > 0) {
                for (const row of await this.adapter.fetchRowsByIds(spec, missing)) {
                    if (!upsert(row)) return { fallback: 'undecodable-row' };
                    patched++;
                }
            }
        }
        return { changes, patched };
    }

    /**
     * Targeted realtime refresh: fetch only the collections backing the tables that changed and
     * return a Partial<StoreData> the caller merges exactly like a full hydrate (mergeStoreData
     * skips absent keys). Returns { fullFallback: true } for any table it can't refresh in
     * isolation — an unknown table, or `user_settings`, whose hydrate needs the profile/onboarding
     * machinery in _hydrateImpl — so the caller does a full hydrate instead and never silently
     * drops an update. Any fetch error also degrades to a full fallback.
     */
    async hydratePartial(tables: Set<string>): Promise<{ data: Partial<StoreData> | null; fullFallback?: boolean }> {
        if (!this.adapter.isConnected()) return { data: null };
        // Validate up front: if any table isn't independently refreshable (unknown, or user_settings
        // which needs the profile/onboarding machinery), fall back to a full hydrate before starting
        // any fetch — so an early return never leaves in-flight fetches floating.
        for (const table of tables) {
            if (!StorageSyncService.PARTIAL_HYDRATE_TABLES.has(table)) return { data: null, fullFallback: true };
        }
        // Runs *after* any full pull still in flight, so a boot hydrate started on the wider scope
        // cannot deliver its rows after this narrower refresh and win the merge it should have lost.
        await this.waitForHydrate();
        const roster = await this.myRoster();
        const a = this.adapter;
        const result: Partial<StoreData> = {};
        const jobs: Array<Promise<void>> = [];
        try {
            for (const table of tables) {
                switch (table) {
                    case 'rubrics':
                        jobs.push(
                            a.fetchRubrics().then((r) => {
                                result.rubrics = r.map(migrateLegacyRubricVersions);
                            })
                        );
                        break;
                    case 'folders':
                        jobs.push(a.fetchFolders().then((x) => void (result.folders = x)));
                        break;
                    case 'classes':
                        jobs.push(
                            a.fetchClasses(roster).then((c) => {
                                if (c.length) result.classes = c;
                            })
                        );
                        break;
                    case 'students':
                        jobs.push(a.fetchStudents(roster).then((s) => void (result.students = s)));
                        break;
                    case 'student_rubrics':
                        jobs.push(a.fetchStudentRubrics(roster).then((r) => void (result.studentRubrics = r)));
                        jobs.push(a.fetchPeerReviews(roster).then((r) => void (result.peerReviews = r)));
                        break;
                    case 'attachments':
                        jobs.push(this.attachmentSync.hydrateAttachments().then((x) => void (result.attachments = x)));
                        break;
                    case 'grade_scales':
                        jobs.push(
                            a.fetchGradeScales().then((g) => {
                                if (g.length) result.gradeScales = g;
                            })
                        );
                        break;
                    case 'export_templates':
                        jobs.push(
                            this.attachmentSync.hydrateExportTemplates().then((x) => void (result.exportTemplates = x))
                        );
                        break;
                    case 'favorite_standards':
                        jobs.push(a.fetchFavoriteStandards().then((x) => void (result.favoriteStandards = x)));
                        break;
                    case 'self_assessments':
                        jobs.push(a.fetchSelfAssessments().then((x) => void (result.selfAssessments = x)));
                        break;
                    case 'speaking_sessions':
                        jobs.push(a.fetchSpeakingSessions().then((x) => void (result.speakingSessions = x)));
                        break;
                    case 'analysis_results':
                        jobs.push(a.fetchAnalysisResults().then((x) => void (result.analysisResults = x)));
                        break;
                    case 'tests':
                        jobs.push(a.fetchTests().then((x) => void (result.tests = x)));
                        break;
                    case 'student_tests':
                        jobs.push(a.fetchStudentTests().then((x) => void (result.studentTests = x)));
                        break;
                    case 'essay_templates':
                        jobs.push(a.fetchEssayTemplates().then((x) => void (result.essayTemplates = x)));
                        break;
                    case 'grading_tasks':
                        jobs.push(a.fetchGradingTasks().then((x) => void (result.gradingTasks = x)));
                        break;
                    case 'messages':
                        jobs.push(a.fetchMessages().then((x) => void (result.messages = x)));
                        break;
                    case 'essay_batch_assignments':
                        jobs.push(a.fetchEssayBatchAssignments().then((x) => void (result.essayAssignments = x)));
                        break;
                    case 'essay_offline_submissions':
                        jobs.push(a.fetchEssayOfflineSubmissions().then((x) => void (result.essaySubmissions = x)));
                        break;
                    case 'user_templates':
                        jobs.push(a.fetchUserTemplates().then((x) => void (result.userTemplates = x)));
                        break;
                    case 'flashcard_decks':
                        jobs.push(a.fetchFlashcardDecks().then((x) => void (result.flashcardDecks = x)));
                        break;
                    case 'flashcard_assignments':
                        jobs.push(a.fetchFlashcardAssignments().then((x) => void (result.flashcardAssignments = x)));
                        break;
                    case 'flashcard_reviews':
                        jobs.push(a.fetchFlashcardReviews().then((x) => void (result.flashcardReviews = x)));
                        break;
                    case 'standard_mastery_targets':
                        jobs.push(
                            a.fetchStandardMasteryTargets().then((x) => void (result.standardMasteryTargets = x))
                        );
                        break;
                    case 'news_flashes':
                        jobs.push(a.fetchNewsFlashes().then((x) => void (result.newsFlashes = x)));
                        break;
                    case 'news_flash_reads':
                        jobs.push(a.fetchNewsFlashReads().then((x) => void (result.newsFlashReads = x)));
                        break;
                    case 'question_bank_items':
                        jobs.push(a.fetchQuestionBank().then((x) => void (result.questionBank = x)));
                        break;
                    case 'document_comments':
                        jobs.push(a.fetchDocumentComments().then((x) => void (result.documentComments = x)));
                        break;
                    case 'document_marks':
                        jobs.push(a.fetchDocumentMarks().then((x) => void (result.documentMarks = x)));
                        break;
                    case 'notification_dismissals':
                        jobs.push(
                            a.fetchNotificationDismissals().then((x) => void (result.notificationDismissals = x))
                        );
                        break;
                    case 'comparative_matchups':
                        jobs.push(a.fetchComparativeMatchups().then((x) => void (result.comparativeMatchups = x)));
                        break;
                    default:
                        // Unknown table, or user_settings (needs the full-hydrate profile machinery).
                        return { data: null, fullFallback: true };
                }
            }
            await Promise.all(jobs);
            // Mirror _hydrateImpl's bookkeeping so "last synced" reflects the partial refresh too.
            // Quota-safe: a full localStorage must not turn a successful partial refresh into a
            // full-hydrate fallback (the setItem throw used to land in the catch below).
            this.stampLastSync();
            this.notifyListeners();
            return { data: result };
        } catch (e) {
            // Offline (or a dropped network): a full hydrate would fail the same way, so skip
            // the fallback and let the next reconnect/realtime tick retry instead of spamming
            // a full 35-fetch hydrate that can only log "Failed to fetch" again.
            if (typeof navigator !== 'undefined' && !navigator.onLine) return { data: null };
            console.warn('[sync] hydratePartial failed, falling back to full hydrate', {
                tables: Array.from(tables),
                error: e,
            });
            return { data: null, fullFallback: true };
        }
    }

    /**
     * Splits `items` into request-sized chunks, one task each. A chunk goes up as one batched write
     * when `batch` is given; if that fails, its rows are retried one by one, so a single rejected
     * row costs only itself — as it did when every row was its own request.
     */
    private chunkTasks<T>(
        items: T[],
        perRow: (item: T) => Promise<SyncResult>,
        batch: ((chunk: T[]) => Promise<SyncResult>) | null,
        guard: () => void = () => {}
    ): Array<() => Promise<SyncResult[]>> {
        const tasks: Array<() => Promise<SyncResult[]>> = [];
        const size = batch ? BATCH_CHUNK_SIZE : 1;
        for (let i = 0; i < items.length; i += size) {
            const chunk = items.slice(i, i + size);
            tasks.push(async () => {
                // `guard` throws if the work must not continue (the signed-in account changed); it is
                // checked before every write, including each retry after a failed batch.
                guard();
                if (batch) {
                    try {
                        const res = await batch(chunk);
                        if (res.success) return [res];
                    } catch {
                        // fall through to per-row
                    }
                }
                const results: SyncResult[] = [];
                for (const item of chunk) {
                    guard();
                    results.push(await perRow(item));
                }
                return results;
            });
        }
        return tasks;
    }

    // ── Push all (local → DB, used for initial migration) ────────────────────

    async pushAll(state: StoreData): Promise<SyncResult> {
        if (!this.adapter.isConnected()) return { success: false, error: 'Not connected' };
        this.setStatus('syncing');
        try {
            const a = this.adapter;
            // Bounded, so some writes only start after others finish. If the signed-in account
            // changed by then they must not run: they would write this account's rows into the new one.
            const assertOwner = this.ownerGuard(a.getCurrentUserId());
            const runOwned = <T>(tasks: Array<() => Promise<T>>) =>
                runBounded(
                    tasks.map((task) => async () => {
                        assertOwner();
                        return task();
                    })
                );
            const chunks = <T>(
                items: T[],
                perRow: (item: T) => Promise<SyncResult>,
                batch: ((chunk: T[]) => Promise<SyncResult>) | null
            ) => this.chunkTasks(items, perRow, batch, assertOwner);
            const batchOf = (entity: string) => (chunk: unknown[]) => a.upsertBatch(entity, chunk);
            // Grade rows are only accepted for students that already exist server-side.
            const prereqFailure = (
                await runOwned([
                    ...chunks(state.rubrics, (r) => a.upsertRubric(r), batchOf('rubric')),
                    ...chunks(
                        state.classes,
                        (c) => a.upsertClass(c),
                        (c) => a.upsertClasses(c)
                    ),
                    ...chunks(
                        state.students,
                        (s) => a.upsertStudent(s),
                        (c) => a.upsertStudents(c)
                    ),
                ])
            )
                .flat()
                .find((r) => !r.success);
            const ups: Array<() => Promise<unknown>> = [
                ...chunks(state.folders, (f) => a.upsertFolder(f), batchOf('folder')),
                ...chunks(
                    state.studentRubrics,
                    async (sr) => {
                        const prepared = await this.feedbackAudioSync.prepareForPush(sr, assertOwner);
                        assertOwner();
                        return a.upsertStudentRubric(prepared);
                    },
                    async (chunk) => {
                        const prepared = await Promise.all(
                            chunk.map((sr) => this.feedbackAudioSync.prepareForPush(sr, assertOwner))
                        );
                        assertOwner();
                        return a.upsertStudentRubrics(prepared);
                    }
                ),
                ...chunks(state.peerReviews, (sr) => a.upsertPeerReview(sr), batchOf('peerReview')),
                ...chunks(
                    state.gradeScales.filter((gs) => !gs.schoolShared),
                    (gs) => a.upsertGradeScale(gs),
                    batchOf('gradeScale')
                ),
                ...chunks(state.commentBank, (cb) => a.upsertCommentBankItem(cb), batchOf('commentBankItem')),
                ...chunks(state.favoriteStandards, (fs) => a.upsertFavoriteStandard(fs), null),
                ...chunks(state.selfAssessments, (sa) => a.upsertSelfAssessment(sa), batchOf('selfAssessment')),
                ...chunks(state.speakingSessions, (ss) => a.upsertSpeakingSession(ss), null),
                ...chunks(state.analysisResults, (ar) => a.upsertAnalysisResult(ar), batchOf('analysisResult')),
                ...chunks(state.tests, (t) => a.upsertTest(t), batchOf('test')),
                ...chunks(state.studentTests, (st) => a.upsertStudentTest(st), batchOf('studentTest')),
                ...chunks(state.essayTemplates, (et) => a.upsertEssayTemplate(et), batchOf('essayTemplate')),
                ...chunks(state.gradingTasks, (gt) => a.upsertGradingTask(gt), batchOf('gradingTask')),
                ...chunks(
                    state.essayAssignments,
                    (x) => a.upsertEssayBatchAssignment(`${x.teacherKey}:${x.studentId}`, x),
                    batchOf('essayBatchAssignment')
                ),
                ...chunks(
                    state.essaySubmissions,
                    (x) => a.upsertEssayOfflineSubmission(x),
                    batchOf('essayOfflineSubmission')
                ),
                ...chunks(state.userTemplates, (ut) => a.upsertUserTemplate(ut), batchOf('userTemplate')),
                ...chunks(state.messages, (m) => a.upsertMessage(m), null),
                ...chunks(state.flashcardDecks, (d) => a.upsertFlashcardDeck(d), batchOf('flashcardDeck')),
                ...chunks(
                    state.flashcardAssignments,
                    (x) => a.upsertFlashcardAssignment(x),
                    batchOf('flashcardAssignment')
                ),
                ...chunks(state.flashcardReviews, (r) => a.upsertFlashcardReview(r), batchOf('flashcardReview')),
                ...chunks(
                    state.standardMasteryTargets,
                    (t) => a.upsertStandardMasteryTarget(t),
                    batchOf('standardMasteryTarget')
                ),
                ...chunks(state.newsFlashes, (f) => a.upsertNewsFlash(f), batchOf('newsFlash')),
                ...chunks(state.newsFlashReads, (r) => a.upsertNewsFlashRead(r), batchOf('newsFlashRead')),
                ...chunks(state.questionBank, (q) => a.upsertQuestionBankItem(q), batchOf('questionBankItem')),
                ...chunks(state.documentComments, (c) => a.upsertDocumentComment(c), batchOf('documentComment')),
                ...chunks(state.documentMarks, (m) => a.upsertDocumentMark(m), batchOf('documentMark')),
                ...chunks(
                    state.notificationDismissals,
                    (d) => a.upsertNotificationDismissal(d),
                    batchOf('notificationDismissal')
                ),
                ...chunks(
                    state.comparativeMatchups,
                    (m) => a.upsertComparativeMatchup(m),
                    batchOf('comparativeMatchup')
                ),
                () => a.saveSettings(state.settings),
            ];
            await runOwned(ups);

            // Upload file attachments (sequential to avoid memory spikes)
            for (const att of state.attachments) {
                await this.attachmentSync.pushAttachment(att, assertOwner);
            }
            for (const tpl of state.exportTemplates) {
                if (tpl.schoolShared) continue;
                await this.attachmentSync.pushExportTemplate(tpl, assertOwner);
            }
            for (const ss of state.speakingSessions) {
                if (ss.recordings?.length) {
                    await this.recordingSync.pushSessionRecordings(ss.recordings, ss.id, assertOwner);
                }
            }

            if (prereqFailure) {
                this.setStatus('error');
                return { success: false, error: prereqFailure.error };
            }

            this.stampLastSync();
            this.setStatus('idle');
            return { success: true };
        } catch (e: unknown) {
            this.setStatus('error');
            return { success: false, error: String(e) };
        }
    }

    /**
     * Drops a queued `entity:id` write that a direct, successful push just made stale, so a later
     * reconnect-flush can't replay it over what the server now holds. `confirmedUpdatedAt` is the
     * `updatedAt` of the payload that just landed; omit it for a confirmed delete, which supersedes
     * any queued write for the id outright (there is nothing left on the server to be stale about).
     * A queued payload whose own `updatedAt` can't be compared (missing/invalid, on either side) is
     * left in place rather than guessed away — see mergeCollection's same last-write-wins rule.
     */
    private dropStaleQueuedWrite(entity: string, id: string, confirmedUpdatedAt?: string): void {
        const stale = loadPendingQueue().filter((op) => {
            if (op.entity !== entity) return false;
            const opId = op.entityId ?? (op.payload as { id?: string } | null)?.id;
            if (opId !== id) return false;
            if (confirmedUpdatedAt === undefined) return true;
            const queuedTime = parseTime((op.payload as { updatedAt?: string } | null)?.updatedAt);
            const confirmedTime = parseTime(confirmedUpdatedAt);
            if (queuedTime === null || confirmedTime === null) return false;
            return queuedTime <= confirmedTime;
        });
        if (stale.length > 0) removePendingWrites(stale.map((op) => op.id));
    }

    // ── Push one (fire-and-forget after a mutation) ───────────────────────────

    /** Last write in flight for each `entity:id`, so a later write to the same row waits its turn. */
    private writeTails = new Map<string, Promise<unknown>>();

    private static writeKey(entity: string, id: string | undefined, payload?: unknown): string {
        const fallback =
            (payload as { id?: string; guid?: string } | null)?.id ?? (payload as { guid?: string } | null)?.guid;
        return `${entity}:${id ?? fallback ?? 'singleton'}`;
    }

    /**
     * Runs `run` once every earlier write to any of `keys` has settled. Two edits to one row go out
     * in the order they were made — in flight at once, they can land out of order and leave the
     * older one as the stored copy. Writes to different rows never wait on each other.
     */
    private serialize<T>(keys: string[], run: () => Promise<T>): Promise<T> {
        const prior = keys.map((k) => this.writeTails.get(k)).filter((p): p is Promise<unknown> => p !== undefined);
        const result = prior.length > 0 ? Promise.allSettled(prior).then(run) : run();
        const tail = result.then(
            () => undefined,
            () => undefined
        );
        for (const k of keys) this.writeTails.set(k, tail);
        void tail.then(() => {
            for (const k of keys) if (this.writeTails.get(k) === tail) this.writeTails.delete(k);
        });
        return result;
    }

    private ownerGuard(owner: string | null): () => void {
        return () => {
            if (this.adapter.getCurrentUserId() !== owner) throw new AccountChangedError();
        };
    }

    private reportDroppedForAccount(what: string): void {
        console.warn(`[sync] ${what} dropped: the signed-in account changed`);
        logEvent('sync', 'push:dropped-account-changed', { what }, 'warn');
    }

    /** Pushes under `owner`, letting AccountChangedError reach the caller (the queue flush needs to see it). */
    private pushGuarded(
        entity: string,
        action: 'upsert' | 'delete',
        payload: unknown,
        id: string | undefined,
        owner: string | null
    ): Promise<void> {
        return this.serialize([StorageSyncService.writeKey(entity, id, payload)], () =>
            this.pushOneNow(entity, action, payload, id, this.ownerGuard(owner))
        );
    }

    pushOne(entity: string, action: 'upsert' | 'delete', payload: unknown, id?: string): Promise<void> {
        if (!this.adapter.isConnected()) return Promise.resolve();
        // The account is taken now, not when the write gets its turn: it may wait behind an earlier
        // write to the same row, or on an upload, and the account can change in between.
        return this.pushGuarded(entity, action, payload, id, this.adapter.getCurrentUserId()).catch((e: unknown) => {
            if (!(e instanceof AccountChangedError)) throw e;
            this.reportDroppedForAccount(`${entity} ${action}`);
        });
    }

    private async pushOneNow(
        entity: string,
        action: 'upsert' | 'delete',
        payload: unknown,
        id: string | undefined,
        guard: () => void
    ): Promise<void> {
        if (!this.adapter.isConnected()) return;
        guard();
        let result: SyncResult | undefined;
        const startedAt = Date.now();
        try {
            switch (entity) {
                case 'rubric':
                    if (action === 'upsert') result = await this.adapter.upsertRubric(payload as Rubric);
                    else if (id) result = await this.adapter.deleteRubric(id);
                    break;
                case 'folder':
                    if (action === 'upsert') result = await this.adapter.upsertFolder(payload as Folder);
                    else if (id) result = await this.adapter.deleteFolder(id);
                    break;
                case 'rubricVersion':
                    // Delete here mirrors the local per-rubric auto-version cap (a single
                    // evicted row), not a whole-rubric wipe — that's still the FK's
                    // ON DELETE CASCADE when the rubric itself is deleted.
                    if (action === 'upsert') {
                        const v = payload as RubricVersion & { rubricId: string };
                        result = await this.adapter.upsertRubricVersion(v.rubricId, v);
                    } else if (id) {
                        result = await this.adapter.deleteRubricVersion(id);
                    }
                    break;
                case 'class':
                    if (action === 'upsert') result = await this.adapter.upsertClass(payload as Class);
                    else if (id) result = await this.adapter.deleteClass(id);
                    break;
                case 'student':
                    if (action === 'upsert') result = await this.adapter.upsertStudent(payload as Student);
                    else if (id) result = await this.adapter.deleteStudent(id);
                    break;
                case 'studentRubric':
                    if (action === 'upsert') {
                        const prepared = await this.feedbackAudioSync.prepareForPush(payload as StudentRubric, guard);
                        guard();
                        result = await this.adapter.upsertStudentRubric(prepared);
                    } else if (id) result = await this.adapter.deleteStudentRubric(id);
                    break;
                case 'peerReview':
                    if (action === 'upsert') result = await this.adapter.upsertPeerReview(payload as StudentRubric);
                    else if (id) result = await this.adapter.deletePeerReview(id);
                    break;
                case 'attachment':
                    if (action === 'upsert') {
                        const creation = this.attachmentSync.pushAttachment(payload as Attachment, guard);
                        if (id) this.pendingAttachmentCreates.set(id, creation);
                        try {
                            await creation;
                        } finally {
                            if (id) this.pendingAttachmentCreates.delete(id);
                        }
                    } else if (id) result = await this.adapter.deleteAttachment(id);
                    break;
                case 'attachmentMeta':
                    if (action === 'upsert') {
                        // A create must be acknowledged first: the row has to exist, and its own
                        // (pre-correction) metadata write has to land before this one. A failed
                        // create leaves the update to fail and queue behind it, as before.
                        const pendingCreate = id ? this.pendingAttachmentCreates.get(id) : undefined;
                        if (pendingCreate) await pendingCreate.catch(() => {});
                        guard();
                        result = await this.attachmentSync.updateAttachmentMeta(payload as Attachment);
                    }
                    break;
                case 'gradeScale':
                    if (action === 'upsert') result = await this.adapter.upsertGradeScale(payload as GradeScale);
                    else if (id) result = await this.adapter.deleteGradeScale(id);
                    break;
                case 'commentBankItem':
                    if (action === 'upsert')
                        result = await this.adapter.upsertCommentBankItem(payload as CommentBankItem);
                    else if (id) result = await this.adapter.deleteCommentBankItem(id);
                    break;
                case 'documentComment':
                    if (action === 'upsert')
                        result = await this.adapter.upsertDocumentComment(payload as DocumentComment);
                    else if (id) result = await this.adapter.deleteDocumentComment(id);
                    break;
                case 'documentMark':
                    if (action === 'upsert') result = await this.adapter.upsertDocumentMark(payload as DocumentMark);
                    else if (id) result = await this.adapter.deleteDocumentMark(id);
                    // A direct push races the pending queue: an earlier edit to this same mark can
                    // still be sitting there after failing once, while this (later) edit just
                    // landed straight away. Left alone, the next reconnect-flush would replay that
                    // stale queued payload and silently overwrite what the server just accepted.
                    if (result?.success && id) {
                        this.dropStaleQueuedWrite(
                            'documentMark',
                            id,
                            action === 'upsert' ? (payload as DocumentMark).updatedAt : undefined
                        );
                    }
                    break;
                case 'notificationDismissal':
                    if (action === 'upsert')
                        result = await this.adapter.upsertNotificationDismissal(payload as NotificationDismissal);
                    else if (id) result = await this.adapter.deleteNotificationDismissal(id);
                    break;
                case 'comparativeMatchup':
                    if (action === 'upsert')
                        result = await this.adapter.upsertComparativeMatchup(payload as ComparativeMatchup);
                    else if (id) result = await this.adapter.deleteComparativeMatchup(id);
                    break;
                case 'exportTemplate':
                    if (action === 'upsert')
                        await this.attachmentSync.pushExportTemplate(payload as ExportTemplate, guard);
                    else if (id) result = await this.adapter.deleteExportTemplate(id);
                    break;
                case 'favoriteStandard':
                    if (action === 'upsert')
                        result = await this.adapter.upsertFavoriteStandard(payload as LinkedStandard);
                    else if (id) result = await this.adapter.removeFavoriteStandard(id);
                    break;
                case 'selfAssessment':
                    if (action === 'upsert')
                        result = await this.adapter.upsertSelfAssessment(payload as SelfAssessment);
                    else if (id) result = await this.adapter.deleteSelfAssessment(id);
                    break;
                case 'speakingSession':
                    if (action === 'upsert') {
                        const session = payload as SpeakingSession;
                        result = await this.adapter.upsertSpeakingSession(session);
                        if (session.recordings?.length) {
                            await this.recordingSync.pushSessionRecordings(session.recordings, session.id, guard);
                        }
                    } else if (id) {
                        await this.recordingSync.deleteSessionRecordingsById(id);
                        result = await this.adapter.deleteSpeakingSession(id);
                    }
                    break;
                case 'analysisResult':
                    if (action === 'upsert')
                        result = await this.adapter.upsertAnalysisResult(payload as DocumentAnalysisResult);
                    else if (id) result = await this.adapter.deleteAnalysisResult(id);
                    break;
                case 'test':
                    if (action === 'upsert') result = await this.adapter.upsertTest(payload as Test);
                    else if (id) result = await this.adapter.deleteTest(id);
                    break;
                case 'studentTest':
                    if (action === 'upsert') result = await this.adapter.upsertStudentTest(payload as StudentTest);
                    else if (id) result = await this.adapter.deleteStudentTest(id);
                    break;
                case 'essayTemplate':
                    if (action === 'upsert') result = await this.adapter.upsertEssayTemplate(payload as EssayTemplate);
                    else if (id) result = await this.adapter.deleteEssayTemplate(id);
                    break;
                case 'gradingTask':
                    if (action === 'upsert') result = await this.adapter.upsertGradingTask(payload as GradingTask);
                    else if (id) result = await this.adapter.deleteGradingTask(id);
                    break;
                case 'message':
                    if (action === 'upsert') result = await this.adapter.upsertMessage(payload as Message);
                    break;
                case 'essayBatchAssignment':
                    if (action === 'upsert') {
                        const a = payload as EssayAssignment;
                        result = await this.adapter.upsertEssayBatchAssignment(`${a.teacherKey}:${a.studentId}`, a);
                    } else if (id) result = await this.adapter.deleteEssayBatchAssignment(id);
                    break;
                case 'essayOfflineSubmission':
                    if (action === 'upsert')
                        result = await this.adapter.upsertEssayOfflineSubmission(payload as EssaySubmission);
                    else if (id) result = await this.adapter.deleteEssayOfflineSubmission(id);
                    break;
                case 'userTemplate':
                    if (action === 'upsert') result = await this.adapter.upsertUserTemplate(payload as UserTemplate);
                    else if (id) result = await this.adapter.deleteUserTemplate(id);
                    break;
                case 'flashcardDeck':
                    if (action === 'upsert') result = await this.adapter.upsertFlashcardDeck(payload as FlashcardDeck);
                    else if (id) result = await this.adapter.deleteFlashcardDeck(id);
                    break;
                case 'flashcardAssignment':
                    if (action === 'upsert')
                        result = await this.adapter.upsertFlashcardAssignment(payload as FlashcardAssignment);
                    else if (id) result = await this.adapter.deleteFlashcardAssignment(id);
                    break;
                case 'flashcardReview':
                    // Teacher-session pushes only (local-mode study data, deck-delete
                    // cascade); the portal student writes through
                    // saveFlashcardReviewAsStudent instead, never through the diff effect.
                    if (action === 'upsert')
                        result = await this.adapter.upsertFlashcardReview(payload as FlashcardReview);
                    else if (id) result = await this.adapter.deleteFlashcardReview(id);
                    break;
                case 'standardMasteryTarget':
                    if (action === 'upsert')
                        result = await this.adapter.upsertStandardMasteryTarget(payload as MasteryTarget);
                    else if (id) result = await this.adapter.deleteStandardMasteryTarget(id);
                    break;
                case 'newsFlash':
                    if (action === 'upsert') result = await this.adapter.upsertNewsFlash(payload as NewsFlash);
                    else if (id) result = await this.adapter.deleteNewsFlash(id);
                    break;
                case 'newsFlashRead':
                    // Teacher-session pushes only, mirroring flashcardReview; the portal
                    // student writes through markNewsFlashReadAsStudent instead.
                    if (action === 'upsert') result = await this.adapter.upsertNewsFlashRead(payload as NewsFlashRead);
                    break;
                case 'questionBankItem':
                    if (action === 'upsert') {
                        const item = payload as QuestionBankItem;
                        const itemId = item?.id ?? id;
                        if (!itemId) {
                            // Legacy id-less item stuck in the queue: it can never satisfy the NOT NULL
                            // id column, so retrying forever only re-fails on every reconnect.
                            console.warn('[sync] dropping unsyncable questionBankItem without an id');
                            return;
                        }
                        result = await this.adapter.upsertQuestionBankItem({ ...item, id: itemId });
                    } else if (id) result = await this.adapter.deleteQuestionBankItem(id);
                    break;
                case 'settings':
                    if (action === 'upsert')
                        result = await this.adapter.saveSettings(payload as import('../../types').AppSettings);
                    break;
            }
            if (result && !result.success && result.code === 'forbidden') {
                // Access rules refused this write; retrying can never succeed. Say so once instead
                // of parking it in the pending queue, which would re-attempt it on every reconnect
                // while the next hydrate quietly reverted the local copy.
                console.warn(`[sync] pushOne(${entity}, ${action}) rejected by access rules`, result.error);
                logEvent('sync', `pushOne:${entity}:${action}:forbidden`, { id, error: result.error }, 'warn');
                this.toastFn?.(i18n.t('toast.sync_not_allowed'), 'warning');
                return;
            }
            if (result && !result.success) {
                throw new Error(result.error || `sync ${entity} ${action} rejected`);
            }
            this.pushOneFailCount = 0;
            logEvent('sync', `pushOne:${entity}:${action}`, { id, ms: Date.now() - startedAt });
        } catch (e) {
            if (e instanceof AccountChangedError) throw e;
            console.warn(`[sync] pushOne(${entity}, ${action}) failed`, e);
            logEvent('sync', `pushOne:${entity}:${action}`, { id, error: String(e) }, 'warn');
            // Failed under an account that is gone: replaying it later would write into the new one.
            guard();
            // Queued before its bytes move to the device store, so a sign-out in between sees it.
            const op = { entity, action, payload, entityId: id };
            const opId = addToPendingQueue(op);
            if (opId) await slimPendingWrite(opId, guard);
            else await queueSlimmedWrite(op, guard);
            savePendingSyncError(e instanceof Error ? e.message : String(e));
            this.pushOneFailCount++;
            if (this.pushOneFailCount === 3 && this.toastFn) {
                this.toastFn(i18n.t('toast.sync_push_failed'), 'warning');
            }
        }
    }

    /**
     * Batch variant of pushOne for bulk mutations (e.g. assigning a rubric to a whole class):
     * collapses N single-row requests into one array upsert / one `delete().in(...)` for entities
     * that support it, and falls back to per-row pushOne for everything else — and on batch failure,
     * so the pending-queue retry semantics are preserved unchanged.
     */
    async pushMany(entity: string, action: 'upsert' | 'delete', payloads: unknown[], ids: string[]): Promise<void> {
        if (!this.adapter.isConnected()) return;
        const guard = this.ownerGuard(this.adapter.getCurrentUserId());
        const n = action === 'upsert' ? payloads.length : ids.length;
        const keys = Array.from({ length: n }, (_, i) =>
            StorageSyncService.writeKey(entity, ids[i], action === 'upsert' ? payloads[i] : null)
        );
        try {
            await this.serialize(keys, async () => {
                guard();
                if (action === 'upsert' && payloads.length > 0) {
                    if (await this.tryBatchUpsert(entity, payloads, ids, guard)) return;
                } else if (action === 'delete' && ids.length > 0) {
                    if (await this.tryBatchDelete(entity, ids, guard)) return;
                }
                // Per-row fallback: unsupported entity, or a failed batch (pushOne re-queues on its own failure).
                for (let i = 0; i < n; i++) {
                    await this.pushOneNow(entity, action, action === 'upsert' ? payloads[i] : null, ids[i], guard);
                }
            });
        } catch (e) {
            if (!(e instanceof AccountChangedError)) throw e;
            this.reportDroppedForAccount(`${entity} ${action} batch`);
        }
    }

    private async tryBatchUpsert(
        entity: string,
        payloads: unknown[],
        ids: string[] | undefined,
        guard: () => void
    ): Promise<boolean> {
        try {
            guard();
            if (entity === 'studentRubric') {
                const prepared = await Promise.all(
                    (payloads as StudentRubric[]).map((sr) => this.feedbackAudioSync.prepareForPush(sr, guard))
                );
                guard();
                const res = await this.adapter.upsertStudentRubrics(prepared);
                if (!res.success) throw new Error(res.error);
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:upsert`, { count: payloads.length });
                return true;
            }
            if (entity === 'student') {
                const res = await this.adapter.upsertStudents(payloads as Student[]);
                if (!res.success) throw new Error(res.error);
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:upsert`, { count: payloads.length });
                return true;
            }
            if (entity === 'class') {
                const res = await this.adapter.upsertClasses(payloads as Class[]);
                if (!res.success) throw new Error(res.error);
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:upsert`, { count: payloads.length });
                return true;
            }
            if (this.adapter.canBatch(entity, 'upsert')) {
                const res = await this.adapter.upsertBatch(entity, payloads);
                if (!res.success) throw new Error(res.error);
                // Same race pushOne guards against: an earlier failed edit to these marks may still
                // be queued, and replaying it after this newer write would overwrite it.
                if (entity === 'documentMark') {
                    (payloads as DocumentMark[]).forEach((m, i) =>
                        this.dropStaleQueuedWrite('documentMark', ids?.[i] ?? m.id, m.updatedAt)
                    );
                }
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:upsert`, { count: payloads.length });
                return true;
            }
        } catch (e) {
            if (e instanceof AccountChangedError) throw e;
            console.warn(`[sync] batch upsert ${entity} failed, retrying per-row`, e);
        }
        return false;
    }

    private async tryBatchDelete(entity: string, ids: string[], guard: () => void): Promise<boolean> {
        try {
            guard();
            if (entity === 'studentRubric') {
                const res = await this.adapter.deleteStudentRubrics(ids);
                if (!res.success) throw new Error(res.error);
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:delete`, { count: ids.length });
                return true;
            }
            if (entity === 'student') {
                const res = await this.adapter.deleteStudents(ids);
                if (!res.success) throw new Error(res.error);
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:delete`, { count: ids.length });
                return true;
            }
            if (entity === 'class') {
                const res = await this.adapter.deleteClasses(ids);
                if (!res.success) throw new Error(res.error);
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:delete`, { count: ids.length });
                return true;
            }
            if (this.adapter.canBatch(entity, 'delete')) {
                const res = await this.adapter.deleteBatch(entity, ids);
                if (!res.success) throw new Error(res.error);
                if (entity === 'documentMark') ids.forEach((id) => this.dropStaleQueuedWrite('documentMark', id));
                this.pushOneFailCount = 0;
                logEvent('sync', `pushMany:${entity}:delete`, { count: ids.length });
                return true;
            }
        } catch (e) {
            if (e instanceof AccountChangedError) throw e;
            console.warn(`[sync] batch delete ${entity} failed, retrying per-row`, e);
        }
        return false;
    }
}

export const storageSync = new StorageSyncService();
