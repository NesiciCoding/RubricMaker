import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Attachment, StudentRubric } from '../../types';
import * as media from '../mediaStore';
import { settlePendingQueueSlimming, slimPendingQueue, slimPendingWrite } from '../pendingQueueBytes';
import { addToPendingQueue, clearLocalData, loadPendingQueue } from '../../store/storage';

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

const owner = () => {};

async function slimmed(entity: string, action: 'upsert' | 'delete', payload: unknown): Promise<unknown> {
    const id = addToPendingQueue({ entity, action, payload, entityId: 'x' })!;
    await slimPendingWrite(id, owner);
    return loadPendingQueue().find((op) => op.id === id)?.payload;
}

describe('slimPendingWrite', () => {
    it('moves inline attachment bytes to the device store and queues metadata only', async () => {
        expect(await slimmed('attachment', 'upsert', attachment())).toEqual(attachment({ dataUrl: '' }));
        expect(await records.get('att_a1')!.blob.text()).toBe('file bytes');
        expect(await slimmed('attachmentMeta', 'upsert', attachment())).toEqual(attachment({ dataUrl: '' }));
    });

    it('moves an inline export template to its own prefix in the device store', async () => {
        const tpl = { id: 't1', name: 'Style', dataUrl: INLINE, levelHeaders: [], size: 10, addedAt: 'x' };
        expect(await slimmed('exportTemplate', 'upsert', tpl)).toEqual({ ...tpl, dataUrl: '' });
        expect(await records.get('tpl_t1')!.blob.text()).toBe('file bytes');
    });

    it('keeps the bytes inline when the device store refuses them', async () => {
        vi.spyOn(media, 'putBlob').mockRejectedValue(new Error('quota'));
        expect(await slimmed('attachment', 'upsert', attachment())).toEqual(attachment());
    });

    it('moves an inline recording to the key the boot migration would give it', async () => {
        const out = (await slimmed('studentRubric', 'upsert', grade(AUDIO))) as StudentRubric;

        const key = 'fba_sr1.c1.2026-03-01T00:00:00.000Z';
        expect(out.entries[0]).toMatchObject({ audioBlobKey: key, audioDataUrl: undefined });
        expect(await records.get(key)!.blob.text()).toBe('voice');
    });

    it('leaves deletes, second marks, metadata-only records and other entities alone', async () => {
        expect(await slimmed('studentRubric', 'upsert', grade())).toEqual(grade());
        expect(await slimmed('peerReview', 'upsert', grade(AUDIO))).toEqual(grade(AUDIO));
        expect(await slimmed('attachmentMeta', 'upsert', attachment({ dataUrl: '' }))).toEqual(
            attachment({ dataUrl: '' })
        );
        expect(await slimmed('rubric', 'delete', null)).toBeNull();
        expect(records.size).toBe(0);
    });

    it('deletes bytes written after local data was wiped and does not queue them again', async () => {
        const id = addToPendingQueue({
            entity: 'attachment',
            action: 'upsert',
            payload: attachment(),
            entityId: 'a1',
        })!;
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            const stored = await put(...args);
            clearLocalData();
            return stored;
        });

        await slimPendingWrite(id, owner);

        expect(records.has('att_a1')).toBe(false);
        expect(loadPendingQueue()).toEqual([]);
    });

    it('deletes bytes written after the account changed and leaves the entry as it was', async () => {
        const id = addToPendingQueue({
            entity: 'studentRubric',
            action: 'upsert',
            payload: grade(AUDIO),
            entityId: 'sr1',
        })!;
        let account = 'teacher-1';
        const guard = () => {
            if (account !== 'teacher-1') throw new Error('account changed');
        };
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            const stored = await put(...args);
            account = 'teacher-2';
            return stored;
        });

        await slimPendingWrite(id, guard);

        expect(records.size).toBe(0);
        expect((loadPendingQueue()[0].payload as StudentRubric).entries[0].audioDataUrl).toBe(AUDIO);
    });

    it('never deletes bytes that were on the device before it moved them', async () => {
        await media.putBlob('att_a1', new Blob(['file bytes']), 'text/plain');
        await media.putBlob('fba_sr1.c1.2026-03-01T00:00:00.000Z', new Blob(['voice']), 'audio/webm');
        const queued = [
            addToPendingQueue({ entity: 'attachment', action: 'upsert', payload: attachment(), entityId: 'a1' })!,
            addToPendingQueue({ entity: 'studentRubric', action: 'upsert', payload: grade(AUDIO), entityId: 'sr1' })!,
        ];
        const guard = () => {
            throw new Error('account changed');
        };

        for (const id of queued) await slimPendingWrite(id, guard);

        expect([...records.keys()].sort()).toEqual(['att_a1', 'fba_sr1.c1.2026-03-01T00:00:00.000Z']);
    });

    it('lets callers wait for a write still being moved', async () => {
        const id = addToPendingQueue({
            entity: 'attachment',
            action: 'upsert',
            payload: attachment(),
            entityId: 'a1',
        })!;
        let release!: () => void;
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            await new Promise<void>((r) => (release = r));
            return put(...args);
        });
        void slimPendingWrite(id, owner);
        let settled = false;
        const waiting = settlePendingQueueSlimming().then(() => (settled = true));
        await new Promise((r) => setTimeout(r, 0));
        expect(settled).toBe(false);

        release();
        await waiting;

        expect((loadPendingQueue()[0].payload as Attachment).dataUrl).toBe('');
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

    it('does not write the bytes of an entry removed while an earlier one was moved', async () => {
        addToPendingQueue({ entity: 'attachment', action: 'upsert', payload: attachment(), entityId: 'a1' });
        addToPendingQueue({
            entity: 'studentRubric',
            action: 'upsert',
            payload: grade(AUDIO),
            entityId: 'sr1',
        });
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            localStorage.setItem(
                'rm_pending_sync',
                JSON.stringify(loadPendingQueue().filter((op) => op.entity !== 'studentRubric'))
            );
            return put(...args);
        });

        await slimPendingQueue();

        expect([...records.keys()]).toEqual(['att_a1']);
    });

    it('stops and deletes what it wrote once local data is wiped', async () => {
        addToPendingQueue({ entity: 'attachment', action: 'upsert', payload: attachment(), entityId: 'a1' });
        addToPendingQueue({ entity: 'studentRubric', action: 'upsert', payload: grade(AUDIO), entityId: 'sr1' });
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            const stored = await put(...args);
            clearLocalData();
            return stored;
        });

        await slimPendingQueue();

        expect(records.size).toBe(0);
        expect(media.putBlob).toHaveBeenCalledTimes(1);
    });
});
