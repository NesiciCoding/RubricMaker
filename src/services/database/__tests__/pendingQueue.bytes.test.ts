import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { clearLocalData, loadPendingQueue } from '../../../store/storage';
import * as media from '../../mediaStore';
import type { Attachment } from '../../../types';

vi.mock('../../mediaStore', async () => (await import('../../../test-utils/memoryMediaStore')).memoryMediaStore());

const adapter = storageSync.adapter;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('pending-sync queue and file bytes', () => {
    it('queues a failed attachment create without its bytes once they are on the device', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('teacher-1');
        vi.spyOn(storageSync.attachmentSync, 'pushAttachment').mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const att: Attachment = {
            id: 'a-q',
            name: 'scan.pdf',
            mimeType: 'application/pdf',
            dataUrl: `data:application/pdf;base64,${btoa('%PDF')}`,
            size: 4,
            addedAt: '2026-01-01T00:00:00.000Z',
        };

        await storageSync.pushOne('attachment', 'upsert', att, att.id);

        expect(loadPendingQueue()).toMatchObject([{ entity: 'attachment', payload: { ...att, dataUrl: '' } }]);
    });

    it('queues the failed write before moving its bytes, so a sign-out meanwhile still sees it', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('teacher-1');
        vi.spyOn(storageSync.attachmentSync, 'pushAttachment').mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        let queuedDuringWrite: unknown[] = [];
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            queuedDuringWrite = loadPendingQueue();
            return put(...args);
        });
        const att: Attachment = {
            id: 'a-s',
            name: 'scan.pdf',
            mimeType: 'application/pdf',
            dataUrl: `data:application/pdf;base64,${btoa('%PDF')}`,
            size: 4,
            addedAt: '2026-01-01T00:00:00.000Z',
        };

        await storageSync.pushOne('attachment', 'upsert', att, att.id);

        expect(queuedDuringWrite).toMatchObject([{ entity: 'attachment', payload: att }]);
        expect(loadPendingQueue()).toMatchObject([{ entity: 'attachment', payload: { ...att, dataUrl: '' } }]);
    });

    it('does not queue a failed write again once the account changed while its bytes were moved', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const userId = vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('teacher-1');
        vi.spyOn(storageSync.attachmentSync, 'pushAttachment').mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const put = media.putBlob;
        vi.spyOn(media, 'putBlob').mockImplementation(async (...args) => {
            const stored = await put(...args);
            userId.mockReturnValue('teacher-2');
            clearLocalData();
            return stored;
        });
        const att: Attachment = {
            id: 'a-x',
            name: 'scan.pdf',
            mimeType: 'application/pdf',
            dataUrl: `data:application/pdf;base64,${btoa('%PDF')}`,
            size: 4,
            addedAt: '2026-01-01T00:00:00.000Z',
        };

        await storageSync.pushOne('attachment', 'upsert', att, att.id);

        expect(loadPendingQueue()).toEqual([]);
        expect(await media.getBlob('att_a-x')).toBeNull();
    });
});
