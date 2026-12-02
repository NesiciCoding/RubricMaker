import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { addToPendingQueue, loadPendingQueue, loadStore } from '../../../store/storage';
import type { StudentTest, Student, DocumentMark } from '../../../types';

const adapter = storageSync.adapter;
const test_ = (id: string) =>
    ({ id, studentId: 's' + id, updatedAt: '2026-01-01T00:00:00Z' }) as unknown as StudentTest;
const ok = { success: true } as const;

beforeEach(() => {
    localStorage.clear();
    vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe('pushMany with the generic batch shapes', () => {
    it('sends a bulk upsert for a registered entity as one batched write', async () => {
        const batch = vi.spyOn(adapter, 'upsertBatch').mockResolvedValue(ok);
        const single = vi.spyOn(adapter, 'upsertStudentTest').mockResolvedValue(ok);
        await storageSync.pushMany('studentTest', 'upsert', [test_('1'), test_('2'), test_('3')], ['1', '2', '3']);
        expect(batch).toHaveBeenCalledTimes(1);
        expect(batch.mock.calls[0]).toEqual(['studentTest', [test_('1'), test_('2'), test_('3')]]);
        expect(single).not.toHaveBeenCalled();
    });

    it('sends a bulk delete as one batched delete', async () => {
        const batch = vi.spyOn(adapter, 'deleteBatch').mockResolvedValue(ok);
        const single = vi.spyOn(adapter, 'deleteStudentTest').mockResolvedValue(ok);
        await storageSync.pushMany('studentTest', 'delete', [], ['1', '2']);
        expect(batch).toHaveBeenCalledWith('studentTest', ['1', '2']);
        expect(single).not.toHaveBeenCalled();
    });

    it('falls back to one write per row, with the usual queueing, when the batch fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(adapter, 'upsertBatch').mockResolvedValue({ success: false, error: 'rls' });
        const single = vi
            .spyOn(adapter, 'upsertStudentTest')
            .mockResolvedValueOnce(ok)
            .mockResolvedValueOnce({ success: false, error: 'boom' });
        await storageSync.pushMany('studentTest', 'upsert', [test_('1'), test_('2')], ['1', '2']);
        expect(single).toHaveBeenCalledTimes(2);
        expect(loadPendingQueue().map((op) => op.entityId)).toEqual(['2']);
    });

    it('does not batch an entity without a batch shape', async () => {
        const batch = vi.spyOn(adapter, 'upsertBatch').mockResolvedValue(ok);
        const single = vi.spyOn(adapter, 'upsertSpeakingSession').mockResolvedValue(ok);
        await storageSync.pushMany('speakingSession', 'upsert', [{ id: 'a' }, { id: 'b' }], ['a', 'b']);
        expect(batch).not.toHaveBeenCalled();
        expect(single).toHaveBeenCalledTimes(2);
    });

    it('drops a queued older mark edit once a newer batched write lands', async () => {
        vi.spyOn(adapter, 'upsertBatch').mockResolvedValue(ok);
        const older = { id: 'm1', updatedAt: '2026-01-01T00:00:00Z' } as DocumentMark;
        addToPendingQueue({ entity: 'documentMark', action: 'upsert', payload: older, entityId: 'm1' });
        const newer = { ...older, updatedAt: '2026-02-01T00:00:00Z' };
        await storageSync.pushMany('documentMark', 'upsert', [newer, { ...newer, id: 'm2' }], ['m1', 'm2']);
        expect(loadPendingQueue()).toHaveLength(0);
    });
});

describe('write ordering per row', () => {
    it('runs a second write to the same row only after the first settles', async () => {
        const order: string[] = [];
        let release!: () => void;
        const gate = new Promise<void>((r) => (release = r));
        vi.spyOn(adapter, 'upsertStudentTest').mockImplementation(async (st) => {
            order.push(`start ${(st as { v?: number }).v}`);
            if ((st as { v?: number }).v === 1) await gate;
            order.push(`end ${(st as { v?: number }).v}`);
            return ok;
        });
        const first = storageSync.pushOne('studentTest', 'upsert', { ...test_('1'), v: 1 }, '1');
        const second = storageSync.pushOne('studentTest', 'upsert', { ...test_('1'), v: 2 }, '1');
        await Promise.resolve();
        expect(order).toEqual(['start 1']);
        release();
        await Promise.all([first, second]);
        expect(order).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
    });

    it('does not make writes to different rows wait for each other', async () => {
        let release!: () => void;
        const gate = new Promise<void>((r) => (release = r));
        const started: string[] = [];
        vi.spyOn(adapter, 'upsertStudentTest').mockImplementation(async (st) => {
            started.push(st.id);
            await gate;
            return ok;
        });
        const a = storageSync.pushOne('studentTest', 'upsert', test_('a'), 'a');
        const b = storageSync.pushOne('studentTest', 'upsert', test_('b'), 'b');
        await Promise.resolve();
        expect(started).toEqual(['a', 'b']);
        release();
        await Promise.all([a, b]);
    });

    it('lets a later write run even when the earlier one threw', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const upsert = vi
            .spyOn(adapter, 'upsertStudentTest')
            .mockRejectedValueOnce(new Error('network'))
            .mockResolvedValueOnce(ok);
        await Promise.all([
            storageSync.pushOne('studentTest', 'upsert', test_('1'), '1'),
            storageSync.pushOne('studentTest', 'upsert', test_('1'), '1'),
        ]);
        expect(upsert).toHaveBeenCalledTimes(2);
    });
});

describe('flushPendingQueue batching', () => {
    const queueUpsert = (entity: string, id: string, payload: unknown) =>
        addToPendingQueue({ entity, action: 'upsert', payload, entityId: id });

    it('sends adjacent same-entity ops as one request and keeps the queue order across entities', async () => {
        const calls: string[] = [];
        vi.spyOn(adapter, 'upsertBatch').mockImplementation(async (entity, items) => {
            calls.push(`${entity}x${items.length}`);
            return ok;
        });
        vi.spyOn(adapter, 'upsertStudent').mockImplementation(async () => {
            calls.push('student');
            return ok;
        });
        queueUpsert('studentTest', '1', test_('1'));
        queueUpsert('studentTest', '2', test_('2'));
        queueUpsert('studentTest', '3', test_('3'));
        queueUpsert('student', 's1', { id: 's1' } as Student);
        queueUpsert('flashcardReview', 'f1', { id: 'f1' });
        queueUpsert('flashcardReview', 'f2', { id: 'f2' });

        await storageSync.flushPendingQueue();

        expect(calls).toEqual(['studentTestx3', 'student', 'flashcardReviewx2']);
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('clears a landed run even when a later run fails to go through', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(adapter, 'upsertBatch').mockImplementation(async (entity) =>
            entity === 'studentTest' ? ok : { success: false, error: 'rls' }
        );
        vi.spyOn(adapter, 'upsertFlashcardReview').mockResolvedValue({ success: false, error: 'rls' });
        queueUpsert('studentTest', '1', test_('1'));
        queueUpsert('studentTest', '2', test_('2'));
        queueUpsert('flashcardReview', 'f1', { id: 'f1' });
        queueUpsert('flashcardReview', 'f2', { id: 'f2' });

        await storageSync.flushPendingQueue();

        expect(
            loadPendingQueue()
                .map((op) => op.entityId)
                .sort()
        ).toEqual(['f1', 'f2']);
    });

    it('stops without clearing the rest when the connection drops mid-flush', async () => {
        let connected = true;
        vi.spyOn(adapter, 'isConnected').mockImplementation(() => connected);
        vi.spyOn(adapter, 'upsertBatch').mockImplementation(async () => {
            connected = false;
            return ok;
        });
        queueUpsert('studentTest', '1', test_('1'));
        queueUpsert('studentTest', '2', test_('2'));
        queueUpsert('flashcardReview', 'f1', { id: 'f1' });
        await storageSync.flushPendingQueue();
        expect(loadPendingQueue()).toHaveLength(3);
    });

    it('batches queued deletes too', async () => {
        const batch = vi.spyOn(adapter, 'deleteBatch').mockResolvedValue(ok);
        addToPendingQueue({ entity: 'studentTest', action: 'delete', payload: null, entityId: 'a' });
        addToPendingQueue({ entity: 'studentTest', action: 'delete', payload: null, entityId: 'b' });
        await storageSync.flushPendingQueue();
        expect(batch).toHaveBeenCalledWith('studentTest', ['a', 'b']);
        expect(loadPendingQueue()).toHaveLength(0);
    });
});

describe('pushAll batching', () => {
    it('uploads a whole account in a few requests, retrying a failed chunk row by row', async () => {
        const empty = Object.fromEntries(
            Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])
        ) as ReturnType<typeof loadStore>;
        const tests = Array.from({ length: 450 }, (_, i) => test_(String(i)));
        const students = Array.from({ length: 250 }, (_, i) => ({ id: `s${i}`, classId: 'c' }) as Student);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue(ok);
        const batch = vi
            .spyOn(adapter, 'upsertBatch')
            .mockImplementation(async (_e, items) =>
                items.length === 200 && (items[0] as { id: string }).id === '200'
                    ? { success: false, error: 'rls' }
                    : ok
            );
        const studentsBatch = vi.spyOn(adapter, 'upsertStudents').mockResolvedValue(ok);
        const singleTest = vi.spyOn(adapter, 'upsertStudentTest').mockResolvedValue(ok);
        const singleStudent = vi.spyOn(adapter, 'upsertStudent').mockResolvedValue(ok);

        const result = await storageSync.pushAll({ ...empty, studentTests: tests, students });

        expect(result.success).toBe(true);
        expect(studentsBatch).toHaveBeenCalledTimes(2);
        expect(singleStudent).not.toHaveBeenCalled();
        expect(batch).toHaveBeenCalledTimes(3);
        expect(singleTest).toHaveBeenCalledTimes(200);
    });

    it('still reports a student rejected by access rules', async () => {
        const empty = Object.fromEntries(
            Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])
        ) as ReturnType<typeof loadStore>;
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue(ok);
        vi.spyOn(adapter, 'upsertStudents').mockResolvedValue({ success: false, error: 'nope', code: 'forbidden' });
        vi.spyOn(adapter, 'upsertStudent').mockResolvedValue({ success: false, error: 'nope', code: 'forbidden' });
        const result = await storageSync.pushAll({ ...empty, students: [{ id: 's1', classId: 'c' } as Student] });
        expect(result).toEqual({ success: false, error: 'nope' });
    });
});
