/**
 * Sync baseline harness (audit phase 0). Inert unless SYNC_BASELINE=1.
 *
 *   SYNC_BASELINE=1 npx vitest run src/services/database/__tests__/syncBaseline.measure.test.ts
 *
 * Drives the real StorageSync + SupabaseAdapter against an in-memory PostgREST fake that counts
 * requests and uncompressed JSON bytes, honours the local `max_rows = 1000` cap, and models latency
 * as RTT + bytes/bandwidth. It measures request shape, not a real network or Postgres.
 */
import 'fake-indexeddb/auto';
import { describe, it, beforeAll, beforeEach, expect, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { serialize } from 'node:v8';
import { storageSync } from '../StorageSync';
import {
    addToPendingQueue,
    commitWatermarks,
    loadStore,
    storageWriteFailureCount,
    STUDENT_RUBRICS_SNAPSHOT_KEY,
} from '../../../store/storage';
import { getSnapshot } from '../../snapshotCache';
import { mergeStoreData } from '../../../utils/syncMerge';
import { flushToLocalStorage } from '../../../context/storeCore';

type Row = Record<string, unknown>;
type Req = {
    table: string;
    op: string;
    rows: number;
    down: number;
    wire: number;
    up: number;
    start: number;
    end: number;
};

const RTT_MS = Number(process.env.SYNC_RTT_MS ?? 40);
const BYTES_PER_MS = Number(process.env.SYNC_KBPS ?? 5000); // ~5 MB/s
const MAX_ROWS = 1000;

class FakeDb {
    tables: Record<string, Row[]> = {};
    log: Req[] = [];
    from(table: string) {
        return new Query(this, table);
    }
    inflight = 0;
    pipeFreeAt = 0;
    reset() {
        this.log = [];
        this.pipeFreeAt = 0;
    }
    async idle() {
        while (this.inflight > 0) await new Promise((r) => setTimeout(r, 5));
    }
}

class Query implements PromiseLike<unknown> {
    private op = 'select';
    private filters: Array<(r: Row) => boolean> = [];
    private from_ = 0;
    private to_ = Infinity;
    private payload: Row[] = [];
    private returning = false;
    private one = false;
    private orders: Array<[string, boolean]> = [];
    private columns: string[] | null = null;
    private countMode = false;
    private headOnly = false;
    constructor(
        private db: FakeDb,
        private table: string
    ) {}
    select(columns?: string, options?: { count?: string; head?: boolean }) {
        if (this.op !== 'select') this.returning = true;
        // PostgREST returns only the named columns, so the bytes below match what the wire would carry.
        if (columns && columns !== '*') this.columns = columns.split(',').map((c) => c.trim());
        if (options?.count) this.countMode = true;
        if (options?.head) this.headOnly = true;
        return this;
    }
    upsert(p: Row | Row[]) {
        this.op = 'upsert';
        this.payload = Array.isArray(p) ? p : [p];
        return this;
    }
    insert(p: Row | Row[]) {
        this.op = 'upsert';
        this.payload = Array.isArray(p) ? p : [p];
        return this;
    }
    update() {
        this.op = 'update';
        return this;
    }
    delete() {
        this.op = 'delete';
        return this;
    }
    eq(col: string, val: unknown) {
        this.filters.push((r) => !(col in r) || r[col] === val);
        return this;
    }
    neq() {
        return this;
    }
    in(col: string, vals: unknown[]) {
        const s = new Set(vals);
        this.filters.push((r) => !(col in r) || s.has(r[col]));
        return this;
    }
    is() {
        return this;
    }
    not() {
        return this;
    }
    or() {
        return this;
    }
    gt(col: string, val: string) {
        this.filters.push((r) => !(col in r) || String(r[col]) > val);
        return this;
    }
    gte() {
        return this;
    }
    lt() {
        return this;
    }
    lte() {
        return this;
    }
    order(col: string, opts?: { ascending?: boolean }) {
        this.orders.push([col, opts?.ascending !== false]);
        return this;
    }
    limit(n: number) {
        this.to_ = Math.min(this.to_, n - 1);
        return this;
    }
    range(a: number, b: number) {
        this.from_ = a;
        this.to_ = b;
        return this;
    }
    single() {
        this.one = true;
        return this;
    }
    maybeSingle() {
        this.one = true;
        return this;
    }
    then<A, B>(ok?: (v: unknown) => A | PromiseLike<A>, bad?: (e: unknown) => B | PromiseLike<B>) {
        return this.run().then(ok, bad);
    }
    private async run() {
        const rows = (this.db.tables[this.table] ??= []);
        const matches = rows.filter((r) => this.filters.every((f) => f(r)));
        let data: unknown = null;
        let touched = 0;
        const up = this.op === 'upsert' ? JSON.stringify(this.payload).length : 0;
        let count: number | null = null;
        if (this.op === 'select') {
            if (this.countMode) count = matches.length;
            if (this.orders.length > 0) {
                matches.sort((a, b) => {
                    for (const [col, asc] of this.orders) {
                        const x = String(a[col] ?? '');
                        const y = String(b[col] ?? '');
                        if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
                    }
                    return 0;
                });
            }
            const page = this.headOnly ? [] : matches.slice(this.from_, Math.min(this.to_ + 1, this.from_ + MAX_ROWS));
            touched = page.length;
            const projected = this.columns
                ? page.map((r) => Object.fromEntries(this.columns!.filter((c) => c in r).map((c) => [c, r[c]])))
                : page;
            data = this.one ? (projected[0] ?? null) : projected;
        } else if (this.op === 'upsert') {
            for (const p of this.payload) {
                const i = rows.findIndex((r) => r.id === p.id);
                if (i >= 0) rows[i] = { ...rows[i], ...p };
                else rows.push(p);
            }
            touched = this.payload.length;
            data = this.returning ? this.payload.map((p) => ({ id: p.id })) : null;
        } else if (this.op === 'delete') {
            const ids = new Set(matches.map((r) => r.id));
            this.db.tables[this.table] = rows.filter((r) => !ids.has(r.id));
            touched = ids.size;
            data = this.returning ? matches.map((r) => ({ id: r.id })) : null;
        }
        // What would cross the wire: the JSON body (`down`) compressed the way a proxy serves it (`wire`).
        // The caller gets a freshly parsed copy, like a real response, not the seeded objects.
        const json = data == null ? '' : JSON.stringify(data);
        const down = json.length;
        const wire = down === 0 ? 0 : gzipSync(json).length;
        if (down > 0) data = JSON.parse(json);
        const start = performance.now();
        this.db.inflight++;
        // One shared link: bodies queue behind each other, only the round trip overlaps.
        const arrive = start + RTT_MS;
        const done = Math.max(arrive, this.db.pipeFreeAt) + (wire + up) / BYTES_PER_MS;
        this.db.pipeFreeAt = done;
        await new Promise((r) => setTimeout(r, Math.max(0, done - start)));
        this.db.inflight--;
        this.db.log.push({
            table: this.table,
            op: this.op,
            rows: touched,
            down,
            wire,
            up,
            start,
            end: performance.now(),
        });
        return { data, error: null, count, status: 200 };
    }
}

const pad = (n: number) => 'x'.repeat(n);

// Deterministic, word-like text, so compression behaves as it does on real prose rather than on padding.
let lcg = 7;
const rand = () => (lcg = (lcg * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const vocabulary = Array.from({ length: 3000 }, () =>
    Array.from(
        { length: 3 + Math.floor(rand() * 7) },
        () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(rand() * 26)]
    ).join('')
);
const words = (n: number) =>
    Array.from({ length: n }, () => vocabulary[Math.floor(rand() * vocabulary.length)]).join(' ');
const nid = () =>
    Array.from(
        { length: 21 },
        () => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-'[Math.floor(rand() * 64)]
    ).join('');

/** A rubric as the app stores one: 5 criteria of 4 levels, each level with a written descriptor. */
const realisticRubric = (n: number) => ({
    id: `r${n}`,
    name: words(3),
    subject: words(1),
    description: words(12),
    gradeScaleId: nid(),
    format: {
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
    },
    attachmentIds: [],
    createdAt: iso,
    updatedAt: iso,
    totalMaxPoints: 20,
    scoringMode: 'weighted-percentage',
    criteria: Array.from({ length: 5 }, () => ({
        id: nid(),
        title: words(2),
        description: words(8),
        weight: 20,
        levels: Array.from({ length: 4 }, (_, k) => ({
            id: nid(),
            label: ['Excellent', 'Good', 'Fair', 'Poor'][k],
            minPoints: 4 - k,
            maxPoints: 4 - k,
            description: words(22),
            subItems: [],
        })),
    })),
});
const realisticScale = (n: number) => ({
    id: `scale${n}`,
    name: 'Letter grades',
    type: 'letter',
    ranges: Array.from({ length: 10 }, (_, i) => ({
        min: i * 10,
        max: i * 10 + 9,
        label: 'ABCDEFGHIJ'[i],
        color: '#abcdef',
    })),
});
const iso = '2026-11-01T10:00:00.000Z';
// Rows were last changed one minute apart, like real use; a table whose rows share one instant would
// sit entirely inside the incremental pull's safety margin.
const spread = (i: number) => new Date(Date.parse('2026-10-01T00:00:00.000Z') + i * 60_000).toISOString();

function seed(
    db: FakeDb,
    scale: { classes: number; students: number; grades: number; reviews: number; tests: number }
) {
    const owner = 'user1';
    const rubricsData = Array.from({ length: 40 }, (_, i) => realisticRubric(i));
    const scalesData = Array.from({ length: 40 }, (_, i) => realisticScale(i));
    db.tables.rubrics = rubricsData.map((r) => ({
        id: r.id,
        owner_id: owner,
        created_at: iso,
        updated_at: iso,
        data: r,
    }));
    db.tables.folders = Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, owner_id: owner, data: { id: `f${i}` } }));
    db.tables.classes = Array.from({ length: scale.classes }, (_, i) => ({
        id: `c${i}`,
        owner_id: owner,
        updated_at: spread(i),
        data: { id: `c${i}`, name: `Class ${i}`, createdAt: iso },
    }));
    db.tables.students = Array.from({ length: scale.students }, (_, i) => ({
        id: `s${i}`,
        owner_id: owner,
        class_id: `c${i % scale.classes}`,
        updated_at: spread(i),
        data: { id: `s${i}`, name: `Student ${i}`, classId: `c${i % scale.classes}`, pad: pad(300) },
    }));
    db.tables.student_rubrics = Array.from({ length: scale.grades }, (_, i) => ({
        id: `g${i}`,
        grader_id: owner,
        rubric_id: `r${i % 40}`,
        student_id: `s${i % scale.students}`,
        is_peer_review: false,
        updated_at: spread(i),
        data: {
            id: `g${i}`,
            rubricId: `r${i % 40}`,
            studentId: `s${i % scale.students}`,
            updatedAt: iso,
            gradedAt: iso,
            isPeerReview: false,
            overallComment: words(30),
            entries: rubricsData[i % 40].criteria.map((c, k) => ({
                criterionId: c.id,
                levelId: c.levels[(i + k) % 4].id,
                checkedSubItems: [],
                comment: words(14),
            })),
            // Saving a grade copies the rubric and scale into it (GradeStudent, the grading queue).
            rubricSnapshot: rubricsData[i % 40],
            gradeScaleSnapshot: scalesData[i % 40],
        },
    }));
    db.tables.flashcard_reviews = Array.from({ length: scale.reviews }, (_, i) => ({
        id: `fr${i}`,
        owner_id: owner,
        data: { id: `fr${i}`, pad: pad(220) },
    }));
    db.tables.student_tests = Array.from({ length: scale.tests }, (_, i) => ({
        id: `st${i}`,
        owner_id: owner,
        data: { id: `st${i}`, studentId: `s${i % scale.students}`, updatedAt: iso, pad: pad(1500) },
    }));
}

type Summary = {
    requests: number;
    kbDown: number;
    kbWire: number;
    kbUp: number;
    rows: number;
    makespanMs: number;
    peakConcurrency: number;
    byTable: Record<string, number>;
};

function summarise(db: FakeDb, wall: number): Summary {
    const ev = db.log.flatMap((r) => [
        [r.start, 1],
        [r.end, -1],
    ]) as Array<[number, number]>;
    ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let cur = 0;
    let peak = 0;
    for (const [, d] of ev) peak = Math.max(peak, (cur += d));
    const byTable: Record<string, number> = {};
    for (const r of db.log) byTable[r.table] = (byTable[r.table] ?? 0) + 1;
    return {
        requests: db.log.length,
        kbDown: Math.round(db.log.reduce((a, r) => a + r.down, 0) / 1024),
        kbWire: Math.round(db.log.reduce((a, r) => a + r.wire, 0) / 1024),
        kbUp: Math.round(db.log.reduce((a, r) => a + r.up, 0) / 1024),
        rows: db.log.reduce((a, r) => a + r.rows, 0),
        makespanMs: Math.round(wall),
        peakConcurrency: peak,
        byTable,
    };
}

const SCALES = {
    medium: { classes: 8, students: 250, grades: 2000, reviews: 600, tests: 300 },
    large: { classes: 20, students: 2000, grades: 10000, reviews: 4000, tests: 1500 },
} as const;

const results: Record<string, Record<string, unknown>> = {};

describe.skipIf(!process.env.SYNC_BASELINE)('sync baseline', () => {
    const db = new FakeDb();
    beforeAll(() => {
        const a = storageSync.adapter as unknown as { client: unknown; userId: string };
        a.client = db;
        a.userId = 'user1';
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    for (const [name, scale] of Object.entries(SCALES)) {
        describe(name, () => {
            const out: Record<string, unknown> = (results[name] = {});
            beforeEach(() => {
                localStorage.clear();
                db.tables = {};
                seed(db, scale);
                db.reset();
            });

            async function measure(label: string, fn: () => Promise<unknown>) {
                db.reset();
                const t = performance.now();
                await fn();
                const wall = performance.now() - t;
                await db.idle();
                out[label] = summarise(db, wall);
            }

            it('hydrate / partial hydrate', { timeout: 300_000 }, async () => {
                let data: Awaited<ReturnType<typeof storageSync.hydrate>>['data'] = null;
                await measure('1 full hydrate (cold)', async () => {
                    data = (await storageSync.hydrate()).data;
                });
                out['1a rows delivered vs seeded'] = {
                    students: `${data!.students?.length}/${scale.students}`,
                    studentRubrics: `${data!.studentRubrics?.length}/${scale.grades}`,
                    flashcardReviews: `${data!.flashcardReviews?.length}/${scale.reviews}`,
                    studentTests: `${data!.studentTests?.length}/${scale.tests}`,
                };
                await measure('2 partial hydrate: student_rubrics (1 remote edit, or own-write echo)', () =>
                    storageSync.hydratePartial(new Set(['student_rubrics']))
                );
                await measure('3 partial hydrate: rubrics', () => storageSync.hydratePartial(new Set(['rubrics'])));

                // First pass persists the account; the measured pass then replays the same cloud
                // snapshot against that already-persisted state, which is the no-change case.
                const first = mergeStoreData(loadStore(), data!, []);
                const failuresBefore = storageWriteFailureCount();
                await flushToLocalStorage(first);
                // jsdom has a 5 MB localStorage quota and no IndexedDB, so a large grade cache can fail
                // to persist here; a collection that did not persist is (correctly) retried by the
                // measured flush below, so report the count instead of letting it pass unnoticed.
                out['4a first flush: writes dropped for quota'] = storageWriteFailureCount() - failuresBefore;
                // A count of zero does not prove the grade cache is whole (it can be trimmed without being
                // counted), so compare what the cache actually holds with what was hydrated.
                const cachedGrades =
                    (await getSnapshot<unknown[]>(STUDENT_RUBRICS_SNAPSHOT_KEY)) ??
                    (JSON.parse(localStorage.getItem('rm_student_rubrics') ?? '[]') as unknown[]);
                out['4b grades in the cache / hydrated'] = `${cachedGrades.length}/${first.studentRubrics.length}`;
                expect(cachedGrades).toHaveLength(first.studentRubrics.length);
                // The size of what an IndexedDB write of those grades carries (a structured clone stores a
                // shared object once, so grades sharing their rubric snapshot cost far less).
                out['4c grades as stored in IndexedDB (KB)'] = Math.round(
                    serialize(first.studentRubrics).length / 1024
                );
                const t0 = performance.now();
                const merged = mergeStoreData(first, data!, []);
                out['4 mergeStoreData, unchanged cloud data (ms, jsdom)'] = Math.round(performance.now() - t0);
                const setItem = vi.spyOn(Storage.prototype, 'setItem');
                const t1 = performance.now();
                await flushToLocalStorage(merged);
                const writes = setItem.mock.calls;
                out['5 flushToLocalStorage, unchanged cloud data'] = {
                    ms: Math.round(performance.now() - t1),
                    setItemCalls: writes.length,
                    kbWritten: Math.round(writes.reduce((a, c) => a + String(c[1]).length, 0) / 1024),
                };
                setItem.mockRestore();
            });

            it('realtime: one remote grade edit', { timeout: 300_000 }, async () => {
                // Before row-level events, every event refetched the whole table (scenario 2). Now an
                // event for a decodable table is applied from its own payload.
                const handlers = new Map<string, (payload: unknown) => void>();
                const channel = {
                    on: (_e: string, cfg: { table: string }, h: (payload: unknown) => void) => {
                        handlers.set(cfg.table, h);
                        return channel;
                    },
                    subscribe: () => channel,
                };
                const sync = storageSync as unknown as { startRealtimeSync(): void; stopRealtimeSync(): void };
                vi.spyOn(storageSync.adapter, 'getClient').mockReturnValue({
                    channel: () => channel,
                    removeChannel: () => {},
                } as never);
                vi.spyOn(storageSync.adapter, 'getCurrentUserId').mockReturnValue('user1');
                sync.startRealtimeSync();
                const applied: unknown[] = [];
                const off = storageSync.onRealtimeRows((c) => applied.push(...c));
                const offTables = storageSync.onRealtimeChange(async (t) => {
                    await storageSync.hydratePartial(new Set(t));
                });
                const row = db.tables.student_rubrics[0];
                const event = { eventType: 'UPDATE', new: row, old: { id: row.id }, errors: null };

                db.reset();
                const t = performance.now();
                handlers.get('student_rubrics')!(event);
                await new Promise((r) => setTimeout(r, 1000));
                await db.idle();
                const summary = summarise(db, performance.now() - t);
                out['13 realtime event for 1 grade (requests it triggers)'] = {
                    ...summary,
                    eventPayloadKB: Math.round((JSON.stringify(event).length / 1024) * 10) / 10,
                    appliedAsRows: applied.length,
                };
                off();
                offTables();
                sync.stopRealtimeSync();
            });

            it('warm boot: a second hydrate after 1% of grades changed elsewhere', { timeout: 300_000 }, async () => {
                // A first, cold hydrate stands in for the previous session: its result is what the local
                // cache holds, and its watermarks are what was recorded once that cache was persisted.
                const cold = await storageSync.hydrate();
                const cached = cold.data!;
                commitWatermarks('user1', cold.watermarks!.collections);
                storageSync.setLocalSnapshotProvider(() => cached as never);

                const grades = db.tables.student_rubrics;
                const edited = Math.max(1, Math.round(grades.length * 0.01));
                const later = '2026-12-01T00:00:00.000Z';
                for (let i = 0; i < edited; i++) {
                    grades[i].updated_at = later;
                    grades[i].data = { ...(grades[i].data as object), edited: true };
                }
                grades.splice(-5, 5);
                for (let i = 0; i < 5; i++) {
                    grades.push({
                        id: `new${i}`,
                        grader_id: 'user1',
                        rubric_id: 'r0',
                        student_id: 's0',
                        is_peer_review: false,
                        updated_at: later,
                        data: { ...(grades[0].data as object), id: `new${i}`, studentId: 's0' },
                    });
                }

                db.reset();
                const t = performance.now();
                const warm = await storageSync.hydrate();
                const wall = performance.now() - t;
                await db.idle();
                out['14 warm boot hydrate (1% of grades changed, 5 deleted, 5 added)'] = {
                    ...summarise(db, wall),
                    gradeRowChanges: warm.incremental?.filter((c) => c.key === 'studentRubrics').length ?? 0,
                    gradesRefetchedInFull: 'studentRubrics' in (warm.data ?? {}),
                };
                storageSync.setLocalSnapshotProvider(null);
            });

            it('grade pages: row order against compression', { timeout: 300_000 }, async () => {
                // The same grade rows, paged 1000 at a time as the app fetches them, in two row orders.
                const rows = [...db.tables.student_rubrics];
                const byId = [...rows].sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
                const byRubric = [...rows].sort((a, b) =>
                    a.rubric_id === b.rubric_id
                        ? String(a.id) < String(b.id)
                            ? -1
                            : 1
                        : String(a.rubric_id) < String(b.rubric_id)
                          ? -1
                          : 1
                );
                const measurePages = (list: Row[]) => {
                    let raw = 0;
                    let wire = 0;
                    for (let i = 0; i < list.length; i += MAX_ROWS) {
                        const json = JSON.stringify(list.slice(i, i + MAX_ROWS).map((r) => ({ data: r.data })));
                        raw += json.length;
                        wire += gzipSync(json).length;
                    }
                    return { kbRaw: Math.round(raw / 1024), kbWire: Math.round(wire / 1024) };
                };
                out['15 grade pages ordered by id'] = measurePages(byId);
                out['15 grade pages ordered by rubric_id, id'] = measurePages(byRubric);
            });

            it('push / flush', { timeout: 300_000 }, async () => {
                const grade = db.tables.student_rubrics[0].data;
                await measure('6 pushOne: 1 grade edit', () =>
                    storageSync.pushOne('studentRubric', 'upsert', { ...(grade as object), updatedAt: iso }, 'g0')
                );
                const t = (i: number) => ({ id: `st${i}`, studentId: `s${i}`, updatedAt: iso, pad: pad(1500) });
                await measure('7 pushMany: 30 studentRubric (batched)', () =>
                    storageSync.pushMany(
                        'studentRubric',
                        'upsert',
                        Array.from({ length: 30 }, (_, i) => ({ ...(grade as object), id: `gn${i}` })),
                        Array.from({ length: 30 }, (_, i) => `gn${i}`)
                    )
                );
                await measure('8 pushMany: 30 studentTest (no batch API)', () =>
                    storageSync.pushMany(
                        'studentTest',
                        'upsert',
                        Array.from({ length: 30 }, (_, i) => t(i)),
                        Array.from({ length: 30 }, (_, i) => `st${i}`)
                    )
                );
                await measure('9 pushMany: 30 flashcardReview (no batch API)', () =>
                    storageSync.pushMany(
                        'flashcardReview',
                        'upsert',
                        Array.from({ length: 30 }, (_, i) => ({ id: `fr${i}`, pad: pad(220) })),
                        Array.from({ length: 30 }, (_, i) => `fr${i}`)
                    )
                );
                for (let i = 0; i < 60; i++) {
                    addToPendingQueue({
                        entity: 'studentRubric',
                        action: 'upsert',
                        payload: { ...(grade as object), id: `q${i}` },
                        entityId: `q${i}`,
                    });
                }
                for (let i = 0; i < 40; i++) {
                    addToPendingQueue({ entity: 'studentTest', action: 'upsert', payload: t(i), entityId: `st${i}` });
                }
                await measure('10 flushPendingQueue: 100 queued ops (offline→online)', () =>
                    storageSync.flushPendingQueue()
                );
                const t0 = performance.now();
                for (let i = 0; i < 500; i++) {
                    addToPendingQueue({
                        entity: 'studentRubric',
                        action: 'upsert',
                        payload: { ...(grade as object), id: `o${i}` },
                        entityId: `o${i}`,
                    });
                }
                out['12 addToPendingQueue x500 (outage, ms, jsdom)'] = Math.round(performance.now() - t0);
                expect(true).toBe(true);
            });

            it('pushAll (initial migration)', { timeout: 300_000 }, async () => {
                const col = (t: string) => db.tables[t].map((r) => r.data);
                const state = {
                    ...loadStore(),
                    rubrics: col('rubrics'),
                    classes: col('classes'),
                    students: col('students'),
                    studentRubrics: col('student_rubrics'),
                    studentTests: col('student_tests'),
                    flashcardReviews: col('flashcard_reviews'),
                } as unknown as ReturnType<typeof loadStore>;
                await measure('11 pushAll: whole account', () => storageSync.pushAll(state));
            });
        });
    }

    it('writes results', () => {
        const json = JSON.stringify(
            { rttMs: RTT_MS, kbPerSec: (BYTES_PER_MS * 1000) / 1024, maxRows: MAX_ROWS, results },
            null,
            2
        );
        if (process.env.SYNC_BASELINE_OUT) writeFileSync(process.env.SYNC_BASELINE_OUT, json);
        console.log(json);
    });
});
