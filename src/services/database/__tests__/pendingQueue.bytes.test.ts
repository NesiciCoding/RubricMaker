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

    it('does not queue a write whose push failed after the account changed', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const userId = vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('teacher-1');
        vi.spyOn(storageSync.attachmentSync, 'pushAttachment').mockImplementation(async () => {
            userId.mockReturnValue('teacher-2');
            throw new Error('offline');
        });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const att: Attachment = {
            id: 'a-late',
            name: 'scan.pdf',
            mimeType: 'application/pdf',
            dataUrl: `data:application/pdf;base64,${btoa('%PDF')}`,
            size: 4,
            addedAt: '2026-01-01T00:00:00.000Z',
        };

        await storageSync.pushOne('attachment', 'upsert', att, att.id).catch(() => undefined);

        expect(loadPendingQueue()).toEqual([]);
    });

    it('keeps the bytes and reports a failed write that even slimmed cannot be queued', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('teacher-1');
        vi.spyOn(storageSync.attachmentSync, 'pushAttachment').mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const setItem = Storage.prototype.setItem;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
            if (key === 'rm_pending_sync') throw new DOMException('full', 'QuotaExceededError');
            setItem.call(this, key, value);
        });
        const att: Attachment = {
            id: 'a-stuck',
            name: 'scan.pdf',
            mimeType: 'application/pdf',
            dataUrl: `data:application/pdf;base64,${btoa('%PDF')}`,
            size: 4,
            addedAt: '2026-01-01T00:00:00.000Z',
        };
        const { hasUnqueuedWrites } = await import('../../pendingQueueBytes');
        expect(hasUnqueuedWrites()).toBe(false);

        await storageSync.pushOne('attachment', 'upsert', att, att.id);

        expect(loadPendingQueue()).toEqual([]);
        expect(await (await media.getBlob('att_a-stuck'))!.blob.text()).toBe('%PDF');
        expect(hasUnqueuedWrites()).toBe(true);
        clearLocalData();
        expect(hasUnqueuedWrites()).toBe(false);
    });

    it('queues a failed write too large for the queue once its bytes are on the device', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('teacher-1');
        vi.spyOn(storageSync.attachmentSync, 'pushAttachment').mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const setItem = Storage.prototype.setItem;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
            if (key === 'rm_pending_sync' && value.length > 10_000)
                throw new DOMException('full', 'QuotaExceededError');
            setItem.call(this, key, value);
        });
        const att: Attachment = {
            id: 'a-big',
            name: 'scan.pdf',
            mimeType: 'application/pdf',
            dataUrl: `data:application/pdf;base64,${btoa('%PDF'.repeat(5_000))}`,
            size: 20_000,
            addedAt: '2026-01-01T00:00:00.000Z',
        };

        await storageSync.pushOne('attachment', 'upsert', att, att.id);

        expect(loadPendingQueue()).toMatchObject([{ entity: 'attachment', payload: { ...att, dataUrl: '' } }]);
        expect(await (await media.getBlob('att_a-big'))!.blob.text()).toBe('%PDF'.repeat(5_000));
    });
});
