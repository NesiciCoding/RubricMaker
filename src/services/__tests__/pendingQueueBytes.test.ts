import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Attachment, StudentRubric } from '../../types';
import * as media from '../mediaStore';
import { slimPendingQueue, slimQueuedPayload } from '../pendingQueueBytes';
import { addToPendingQueue, loadPendingQueue } from '../../store/storage';

vi.mock('../mediaStore', async () => (await import('../../test-utils/memoryMediaStore')).memoryMediaStore());

const records = (media as unknown as { records: Map<string, media.MediaRecord> }).records;
const INLINE = `data:text/plain;base64,${btoa('file bytes')}`;
const AUDIO = `data:audio/webm;base64,${btoa('voice')}`;

function attachment(over: Partial<Attachment> = {}): Attachment {
    return { id: 'a1', name: 'f.txt', mimeType: 'text/plain', dataUrl: INLINE, size: 10, addedAt: 'x', ...over };
}
function grade(audioDataUrl?: string): StudentRubric {
    return {
        id: 'sr1',
        rubricId: 'r1',
        studentId: 's1',
        entries: [{ criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '', audioDataUrl }],
        overallComment: '',
        isPeerReview: false,
        createdAt: 'x',
        updatedAt: '2026-03-01T00:00:00.000Z',
    } as StudentRubric;
}

beforeEach(() => {
    records.clear();
    localStorage.clear();
    vi.restoreAllMocks();
});

describe('slimQueuedPayload', () => {
    it('moves inline attachment bytes to the device store and queues metadata only', async () => {
        const out = (await slimQueuedPayload('attachment', 'upsert', attachment())) as Attachment;

        expect(out).toEqual(attachment({ dataUrl: '' }));
        expect(await records.get('att_a1')!.blob.text()).toBe('file bytes');
        expect(await slimQueuedPayload('attachmentMeta', 'upsert', attachment())).toEqual(attachment({ dataUrl: '' }));
    });

    it('moves an inline export template to its own prefix in the device store', async () => {
        const tpl = { id: 't1', name: 'Style', dataUrl: INLINE, levelHeaders: [], size: 10, addedAt: 'x' };
        expect(await slimQueuedPayload('exportTemplate', 'upsert', tpl)).toEqual({ ...tpl, dataUrl: '' });
        expect(await records.get('tpl_t1')!.blob.text()).toBe('file bytes');
    });

    it('keeps the bytes inline when the device store refuses them', async () => {
        vi.spyOn(media, 'putBlob').mockRejectedValue(new Error('quota'));
        const att = attachment();
        expect(await slimQueuedPayload('attachment', 'upsert', att)).toBe(att);
    });

    it('moves an inline recording to the key the boot migration would give it', async () => {
        const out = (await slimQueuedPayload('studentRubric', 'upsert', grade(AUDIO))) as StudentRubric;

        const key = 'fba_sr1.c1.2026-03-01T00:00:00.000Z';
        expect(out.entries[0]).toMatchObject({ audioBlobKey: key, audioDataUrl: undefined });
        expect(await records.get(key)!.blob.text()).toBe('voice');
    });

    it('leaves deletes, second marks, metadata-only records and other entities alone', async () => {
        const plain = grade();
        const second = grade(AUDIO);
        const stored = attachment({ dataUrl: '' });
        expect(await slimQueuedPayload('studentRubric', 'upsert', plain)).toBe(plain);
        expect(await slimQueuedPayload('peerReview', 'upsert', second)).toBe(second);
        expect(await slimQueuedPayload('attachment', 'upsert', stored)).toBe(stored);
        expect(await slimQueuedPayload('attachment', 'delete', null)).toBeNull();
        expect(records.size).toBe(0);
    });
});

describe('slimPendingQueue', () => {
    it('rewrites queued entries that still carry bytes inline', async () => {
        addToPendingQueue({ entity: 'attachment', action: 'upsert', payload: attachment(), entityId: 'a1' });
        addToPendingQueue({ entity: 'studentRubric', action: 'upsert', payload: grade(AUDIO), entityId: 'sr1' });
        addToPendingQueue({ entity: 'rubric', action: 'delete', payload: null, entityId: 'r9' });
        const before = loadPendingQueue();

        await slimPendingQueue();

        const after = loadPendingQueue();
        expect(after.map((op) => op.id)).toEqual(before.map((op) => op.id));
        expect((after[0].payload as Attachment).dataUrl).toBe('');
        expect((after[1].payload as StudentRubric).entries[0].audioBlobKey).toMatch(/^fba_/);
        expect(after[2]).toEqual(before[2]);
        expect(localStorage.getItem('rm_pending_sync')).not.toContain('base64');
    });

    it('does not overwrite a write that replaced the entry meanwhile', async () => {
        addToPendingQueue({ entity: 'attachment', action: 'upsert', payload: attachment(), entityId: 'a1' });
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            addToPendingQueue({ entity: 'attachment', action: 'delete', payload: null, entityId: 'a1' });
            return put(...args);
        });

        await slimPendingQueue();

        expect(loadPendingQueue()).toMatchObject([{ action: 'delete', payload: null }]);
    });
});
