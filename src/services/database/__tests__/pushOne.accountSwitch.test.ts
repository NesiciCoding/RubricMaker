import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { addToPendingQueue, loadPendingQueue, getPendingSyncSummary } from '../../../store/storage';
import type { Attachment, ExportTemplate, SpeakingSession, StudentRubric } from '../../../types';

const adapter = storageSync.adapter;
const sync = storageSync as unknown as {
    attachmentSync: object;
    recordingSync: object;
};

const audio = 'data:audio/webm;base64,' + btoa('bytes');
const asRubric = (extra: object = {}) =>
    ({ id: 'g1', rubricId: 'r1', studentId: 's1', entries: [], ...extra }) as unknown as StudentRubric;

let owner: string;

beforeEach(() => {
    owner = 'account-a';
    localStorage.clear();
    vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
    vi.spyOn(adapter, 'getCurrentUserId').mockImplementation(() => owner);
});

afterEach(() => vi.restoreAllMocks());

const expectNothingQueued = () => expect(loadPendingQueue()).toEqual([]);

describe('StorageSync.pushOne — signed-in account changes mid-push', () => {
    it('does not write a grade whose audio upload finished after the account switched', async () => {
        vi.spyOn(adapter, 'uploadFeedbackAudio').mockImplementation(async (suffix: string) => {
            owner = 'account-b';
            return `account-a/${suffix}`;
        });
        const write = vi.spyOn(adapter, 'upsertStudentRubric').mockResolvedValue({ success: true });
        const sr = asRubric({ entries: [{ criterionId: 'c1', audioDataUrl: audio }] });

        await storageSync.pushOne('studentRubric', 'upsert', sr, 'g1');

        expect(write).not.toHaveBeenCalled();
        expectNothingQueued();
    });

    it('does not write an attachment row after an upload that outlived the account', async () => {
        vi.spyOn(adapter, 'uploadAttachmentFile').mockImplementation(async () => {
            owner = 'account-b';
            return 'account-a/file';
        });
        const write = vi.spyOn(adapter, 'upsertAttachment').mockResolvedValue({ success: true });
        const att = { id: 'a1', name: 'f.png', dataUrl: 'data:image/png;base64,' + btoa('x') } as Attachment;

        await storageSync.pushOne('attachment', 'upsert', att, 'a1');

        expect(write).not.toHaveBeenCalled();
        expectNothingQueued();
    });

    it('does not write attachment metadata after waiting on the create while the account switched', async () => {
        let release!: () => void;
        const gate = new Promise<void>((r) => (release = r));
        vi.spyOn(adapter, 'uploadAttachmentFile').mockImplementation(async () => {
            await gate;
            return 'account-a/file';
        });
        vi.spyOn(adapter, 'upsertAttachment').mockResolvedValue({ success: true });
        const meta = vi.spyOn(adapter, 'updateAttachmentMeta').mockResolvedValue({ success: true });
        const att = { id: 'a1', name: 'f.png', dataUrl: 'data:image/png;base64,' + btoa('x') } as Attachment;

        const create = storageSync.pushOne('attachment', 'upsert', att, 'a1');
        const update = storageSync.pushOne('attachmentMeta', 'upsert', { ...att, name: 'g.png' }, 'a1');
        owner = 'account-b';
        release();
        await Promise.all([create, update]);

        expect(meta).not.toHaveBeenCalled();
        expectNothingQueued();
    });

    it('does not write an export template row after an upload that outlived the account', async () => {
        vi.spyOn(adapter, 'uploadExportTemplateFile').mockImplementation(async () => {
            owner = 'account-b';
            return 'account-a/tpl';
        });
        const write = vi.spyOn(adapter, 'upsertExportTemplate').mockResolvedValue({ success: true });
        const tpl = { id: 't1', name: 'T', dataUrl: 'data:application/zip;base64,' + btoa('x') } as ExportTemplate;

        await storageSync.pushOne('exportTemplate', 'upsert', tpl, 't1');

        expect(write).not.toHaveBeenCalled();
        expectNothingQueued();
    });

    it('does not upload a session recording once the account switched', async () => {
        vi.spyOn(adapter, 'upsertSpeakingSession').mockImplementation(async () => {
            owner = 'account-b';
            return { success: true };
        });
        const push = vi.spyOn(sync.recordingSync as { pushRecording: () => Promise<void> }, 'pushRecording');
        const upload = vi.spyOn(adapter, 'uploadRecordingFile').mockResolvedValue('path');
        const metadata = vi.spyOn(adapter, 'upsertRecordingMetadata').mockResolvedValue({ success: true });
        const session = {
            id: 'ss1',
            recordings: [{ id: 'rec1', dataUrl: audio }],
        } as unknown as SpeakingSession;

        await storageSync.pushOne('speakingSession', 'upsert', session, 'ss1');

        expect(upload).not.toHaveBeenCalled();
        expect(metadata).not.toHaveBeenCalled();
        expect(push).not.toHaveBeenCalled();
        expectNothingQueued();
    });

    it('drops a plain write that waited behind another edit across an account switch', async () => {
        let release!: () => void;
        const gate = new Promise<void>((r) => (release = r));
        const calls: string[] = [];
        vi.spyOn(adapter, 'upsertRubric').mockImplementation(async () => {
            calls.push('rubric');
            await gate;
            return { success: true };
        });

        const first = storageSync.pushOne('rubric', 'upsert', { id: 'r1' }, 'r1');
        const second = storageSync.pushOne('rubric', 'upsert', { id: 'r1', v: 2 }, 'r1');
        owner = 'account-b';
        release();
        await Promise.all([first, second]);

        expect(calls).toEqual(['rubric']);
        expectNothingQueued();
    });

    it('still queues an ordinary failure for retry', async () => {
        vi.spyOn(adapter, 'upsertRubric').mockResolvedValue({ success: false, error: 'boom' });
        await storageSync.pushOne('rubric', 'upsert', { id: 'r1' }, 'r1');
        expect(loadPendingQueue()).toHaveLength(1);
        expect(getPendingSyncSummary()).toMatchObject({ count: 1, lastError: 'boom' });
    });
});

describe('StorageSync.pushMany — signed-in account changes mid-push', () => {
    it('does not write batched grades whose audio finished after the account switched', async () => {
        vi.spyOn(adapter, 'uploadFeedbackAudio').mockImplementation(async (suffix: string) => {
            owner = 'account-b';
            return `account-a/${suffix}`;
        });
        const batch = vi.spyOn(adapter, 'upsertStudentRubrics').mockResolvedValue({ success: true });
        const single = vi.spyOn(adapter, 'upsertStudentRubric').mockResolvedValue({ success: true });
        const sr = asRubric({
            entries: [{ criterionId: 'c1', audioDataUrl: 'data:audio/webm;base64,' + btoa('batch-bytes') }],
        });

        await storageSync.pushMany('studentRubric', 'upsert', [sr], ['g1']);

        expect(batch).not.toHaveBeenCalled();
        expect(single).not.toHaveBeenCalled();
        expectNothingQueued();
    });
});

describe('StorageSync.flushPendingQueue — signed-in account changes mid-flush', () => {
    it('stops flushing and writes nothing further under the new account', async () => {
        const write = vi.spyOn(adapter, 'upsertFolder').mockImplementation(async () => {
            owner = 'account-b';
            return { success: true };
        });
        vi.spyOn(adapter, 'upsertClass').mockResolvedValue({ success: true });
        addToPendingQueue({ entity: 'folder', action: 'upsert', payload: { id: 'f1' }, entityId: 'f1' });
        addToPendingQueue({ entity: 'class', action: 'upsert', payload: { id: 'c1' }, entityId: 'c1' });

        await storageSync.flushPendingQueue();

        expect(write).toHaveBeenCalledTimes(1);
        expect(adapter.upsertClass).not.toHaveBeenCalled();
        expect(loadPendingQueue().map((op) => op.entity)).toContain('class');
    });

    it('does not write a queued upload under the new account', async () => {
        vi.spyOn(adapter, 'uploadAttachmentFile').mockImplementation(async () => {
            owner = 'account-b';
            return 'account-a/file';
        });
        const write = vi.spyOn(adapter, 'upsertAttachment').mockResolvedValue({ success: true });
        const att = { id: 'a1', name: 'f.png', dataUrl: 'data:image/png;base64,' + btoa('x') };
        addToPendingQueue({ entity: 'attachment', action: 'upsert', payload: att, entityId: 'a1' });

        await storageSync.flushPendingQueue();

        expect(write).not.toHaveBeenCalled();
    });
});
