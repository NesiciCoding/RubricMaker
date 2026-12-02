import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync, AccountChangedError } from '../StorageSync';
import { addToPendingQueue, loadPendingQueue } from '../../../store/storage';
import type { Student, StudentRubric, StudentTest } from '../../../types';

const adapter = storageSync.adapter;
const sync = storageSync as unknown as {
    attachmentSync: unknown;
    recordingSync: { pushSessionRecordings: (...a: unknown[]) => Promise<unknown> };
};

let owner: string;
const ok = { success: true } as const;
const test_ = (id: string) =>
    ({ id, studentId: 's' + id, updatedAt: '2026-01-01T00:00:00Z' }) as unknown as StudentTest;
const audio = (text: string) => 'data:audio/webm;base64,' + btoa(text);
const grade = (id: string, ...clips: string[]) =>
    ({
        id,
        rubricId: 'r1',
        studentId: 's1',
        entries: clips.map((c, i) => ({ criterionId: `c${i}`, audioDataUrl: audio(c) })),
    }) as unknown as StudentRubric;

beforeEach(() => {
    localStorage.clear();
    owner = 'account-a';
    vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
    vi.spyOn(adapter, 'getCurrentUserId').mockImplementation(() => owner);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const gate = () => {
    let release!: () => void;
    const promise = new Promise<void>((r) => (release = r));
    return { promise, release };
};

describe('pushOne across an account change', () => {
    it('drops a write that was waiting behind another to the same row, without queueing it', async () => {
        const g = gate();
        const upsert = vi.spyOn(adapter, 'upsertStudentTest').mockImplementation(async () => {
            await g.promise;
            return ok;
        });
        const first = storageSync.pushOne('studentTest', 'upsert', test_('1'), '1');
        const second = storageSync.pushOne('studentTest', 'upsert', test_('1'), '1');
        owner = 'account-b';
        g.release();
        await Promise.all([first, second]);

        expect(upsert).toHaveBeenCalledTimes(1);
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('writes no attachment metadata when the account changes during the file upload', async () => {
        vi.spyOn(adapter, 'uploadAttachmentFile').mockImplementation(async () => {
            owner = 'account-b';
            return 'account-a/a1';
        });
        const meta = vi.spyOn(adapter, 'upsertAttachment').mockResolvedValue(ok);
        await storageSync.pushOne(
            'attachment',
            'upsert',
            {
                id: 'a1',
                name: 'f',
                mimeType: 'text/plain',
                size: 1,
                addedAt: 'x',
                dataUrl: 'data:text/plain;base64,aGk=',
            },
            'a1'
        );
        expect(meta).not.toHaveBeenCalled();
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('uploads no further voice feedback once the account changed after the first clip', async () => {
        const upload = vi.spyOn(adapter, 'uploadFeedbackAudio').mockImplementation(async (suffix: string) => {
            owner = 'account-b';
            return `account-a/${suffix}`;
        });
        const write = vi.spyOn(adapter, 'upsertStudentRubric').mockResolvedValue(ok);
        await storageSync.pushOne('studentRubric', 'upsert', grade('g1', 'one', 'two'), 'g1');
        expect(upload).toHaveBeenCalledTimes(1);
        expect(write).not.toHaveBeenCalled();
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('hands the guard to the recording upload of a speaking session', async () => {
        vi.spyOn(adapter, 'upsertSpeakingSession').mockResolvedValue(ok);
        const push = vi.spyOn(sync.recordingSync, 'pushSessionRecordings').mockResolvedValue([]);
        await storageSync.pushOne(
            'speakingSession',
            'upsert',
            { id: 'ss1', recordings: [{ id: 'rec1' }] } as never,
            'ss1'
        );
        const guard = push.mock.calls[0][2] as () => void;
        expect(() => guard()).not.toThrow();
        owner = 'account-b';
        expect(() => guard()).toThrow(AccountChangedError);
    });

    it('still queues a write that failed for an ordinary reason', async () => {
        vi.spyOn(adapter, 'upsertStudentTest').mockResolvedValue({ success: false, error: 'network' });
        await storageSync.pushOne('studentTest', 'upsert', test_('1'), '1');
        expect(loadPendingQueue().map((op) => op.entityId)).toEqual(['1']);
    });

    it('never rejects, so a fire-and-forget caller sees no unhandled rejection', async () => {
        vi.spyOn(adapter, 'upsertStudentTest').mockImplementation(async () => {
            owner = 'account-b';
            return ok;
        });
        vi.spyOn(adapter, 'uploadFeedbackAudio').mockImplementation(async () => {
            owner = 'account-b';
            return 'x';
        });
        await expect(
            storageSync.pushOne('studentRubric', 'upsert', grade('g', 'a', 'b'), 'g')
        ).resolves.toBeUndefined();
    });
});

describe('pushMany across an account change', () => {
    it('neither batches nor retries row by row once the account changed while audio was prepared', async () => {
        const upload = vi.spyOn(adapter, 'uploadFeedbackAudio').mockImplementation(async (suffix: string) => {
            owner = 'account-b';
            return `account-a/${suffix}`;
        });
        const batch = vi.spyOn(adapter, 'upsertStudentRubrics').mockResolvedValue(ok);
        const single = vi.spyOn(adapter, 'upsertStudentRubric').mockResolvedValue(ok);
        const grades = [grade('g1', 'one', 'two'), grade('g2', 'three')];

        await expect(storageSync.pushMany('studentRubric', 'upsert', grades, ['g1', 'g2'])).resolves.toBeUndefined();

        // Grades are prepared side by side: the first upload changes the account, so the second
        // grade's upload is refused before it starts.
        expect(upload).toHaveBeenCalledTimes(1);
        expect(batch).not.toHaveBeenCalled();
        expect(single).not.toHaveBeenCalled();
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('drops a batch that was waiting behind another write to one of its rows', async () => {
        const g = gate();
        vi.spyOn(adapter, 'upsertStudentTest').mockImplementation(async () => {
            await g.promise;
            return ok;
        });
        const batch = vi.spyOn(adapter, 'upsertBatch').mockResolvedValue(ok);
        const first = storageSync.pushOne('studentTest', 'upsert', test_('1'), '1');
        const many = storageSync.pushMany('studentTest', 'upsert', [test_('1'), test_('2')], ['1', '2']);
        owner = 'account-b';
        g.release();
        await Promise.all([first, many]);
        expect(batch).not.toHaveBeenCalled();
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('does not retry per row after a failed batch when the account changed during it', async () => {
        vi.spyOn(adapter, 'upsertBatch').mockImplementation(async () => {
            owner = 'account-b';
            return { success: false, error: 'rls' };
        });
        const single = vi.spyOn(adapter, 'upsertStudentTest').mockResolvedValue(ok);
        await storageSync.pushMany('studentTest', 'upsert', [test_('1'), test_('2')], ['1', '2']);
        expect(single).not.toHaveBeenCalled();
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('still falls back to per-row writes, with the usual queueing, when the account is unchanged', async () => {
        vi.spyOn(adapter, 'upsertBatch').mockResolvedValue({ success: false, error: 'rls' });
        const single = vi
            .spyOn(adapter, 'upsertStudentTest')
            .mockResolvedValueOnce(ok)
            .mockResolvedValueOnce({ success: false, error: 'boom' });
        await storageSync.pushMany('studentTest', 'upsert', [test_('1'), test_('2')], ['1', '2']);
        expect(single).toHaveBeenCalledTimes(2);
        expect(loadPendingQueue().map((op) => op.entityId)).toEqual(['2']);
    });
});

describe('flushPendingQueue across an account change', () => {
    const queue = (entity: string, id: string, payload: unknown) =>
        addToPendingQueue({ entity, action: 'upsert', payload, entityId: id });

    it('stops at the change, keeps what has not been sent, and requeues nothing', async () => {
        vi.spyOn(adapter, 'upsertBatch').mockImplementation(async () => {
            owner = 'account-b';
            return ok;
        });
        const student = vi.spyOn(adapter, 'upsertStudent').mockResolvedValue(ok);
        queue('studentTest', '1', test_('1'));
        queue('studentTest', '2', test_('2'));
        queue('student', 's1', { id: 's1', classId: 'c' } as Student);

        await storageSync.flushPendingQueue();

        expect(student).not.toHaveBeenCalled();
        expect(loadPendingQueue().map((op) => op.entityId)).toEqual(['s1']);
    });

    it('lets the same account pick the remainder up later', async () => {
        vi.spyOn(adapter, 'upsertBatch').mockImplementation(async () => {
            owner = 'account-b';
            return ok;
        });
        const student = vi.spyOn(adapter, 'upsertStudent').mockResolvedValue(ok);
        queue('studentTest', '1', test_('1'));
        queue('studentTest', '2', test_('2'));
        queue('student', 's1', { id: 's1', classId: 'c' } as Student);
        await storageSync.flushPendingQueue();

        owner = 'account-a';
        await storageSync.flushPendingQueue();
        expect(student).toHaveBeenCalledTimes(1);
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('does not write a queued row for an account that signed in after the flush began', async () => {
        const g = gate();
        vi.spyOn(adapter, 'upsertStudent').mockImplementation(async () => {
            await g.promise;
            return ok;
        });
        const test = vi.spyOn(adapter, 'upsertStudentTest').mockResolvedValue(ok);
        queue('student', 's1', { id: 's1', classId: 'c' } as Student);
        queue('studentTest', '1', test_('1'));
        const flush = storageSync.flushPendingQueue();
        owner = 'account-b';
        g.release();
        await flush;
        expect(test).not.toHaveBeenCalled();
        expect(loadPendingQueue().map((op) => op.entityId)).toContain('1');
    });
});
