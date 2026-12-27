import { describe, it, expect, vi, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { loadStore } from '../../../store/storage';
import type { Student, StudentRubric } from '../../../types';

const adapter = storageSync.adapter;

afterEach(() => vi.restoreAllMocks());

describe('StorageSync.pushAll', () => {
    it('upserts students before grade rows and reports a failed student upsert', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const order: string[] = [];
        vi.spyOn(adapter, 'upsertStudent').mockImplementation(async () => {
            order.push('student');
            return { success: false, error: 'student rejected' };
        });
        vi.spyOn(adapter, 'upsertStudentRubric').mockImplementation(async () => {
            order.push('grade');
            return { success: true };
        });
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });

        const empty = Object.fromEntries(
            Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])
        ) as ReturnType<typeof loadStore>;
        const state = {
            ...empty,
            students: [{ id: 's1' } as Student],
            studentRubrics: [{ id: 'g1', studentId: 's1', rubricId: 'r1', entries: [] } as unknown as StudentRubric],
        };
        const result = await storageSync.pushAll(state);

        expect(order).toEqual(['student', 'grade']);
        expect(result).toEqual({ success: false, error: 'student rejected' });
    });

    it('skips school-shared library rows, so colleagues items are never pushed as own', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const upsertScale = vi.spyOn(adapter, 'upsertGradeScale').mockResolvedValue({ success: true });
        const pushTemplate = vi.spyOn(storageSync.attachmentSync, 'pushExportTemplate').mockResolvedValue(undefined);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });
        vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('user1');

        const empty = Object.fromEntries(
            Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])
        ) as ReturnType<typeof loadStore>;
        const ownScale = { id: 'gs-own', name: 'Own', type: 'custom' as const, ranges: [] };
        const sharedScale = {
            id: 'gs-shared',
            name: 'Shared',
            type: 'custom' as const,
            ranges: [],
            schoolShared: true,
        };
        const ownTemplate = {
            id: 'et-own',
            name: 'Own',
            dataUrl: '',
            levelHeaders: [],
            size: 1,
            addedAt: '2026-01-01T00:00:00.000Z',
        };
        const sharedTemplate = {
            ...ownTemplate,
            id: 'et-shared',
            name: 'Shared',
            schoolShared: true,
        };
        const result = await storageSync.pushAll({
            ...empty,
            gradeScales: [ownScale, sharedScale],
            exportTemplates: [ownTemplate, sharedTemplate],
        });

        expect(upsertScale).toHaveBeenCalledTimes(1);
        expect(upsertScale).toHaveBeenCalledWith(ownScale);
        expect(pushTemplate).toHaveBeenCalledTimes(1);
        expect(pushTemplate).toHaveBeenCalledWith(ownTemplate, expect.any(Function));
        expect(result).toEqual({ success: true });
    });

    it('uploads folders on the first push, so local folders reach the cloud (#850)', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const upsertFolder = vi.spyOn(adapter, 'upsertFolder').mockResolvedValue({ success: true });
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });

        const empty = Object.fromEntries(
            Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])
        ) as ReturnType<typeof loadStore>;
        const folder = {
            id: 'f1',
            name: 'Essays',
            kind: 'rubric' as const,
            createdAt: '2024-01-01T00:00:00.000Z',
        };
        const result = await storageSync.pushAll({ ...empty, folders: [folder] });

        expect(upsertFolder).toHaveBeenCalledWith(folder);
        expect(result).toEqual({ success: true });
    });
});

describe('StorageSync.pushAll concurrency', () => {
    it('never has more than a bounded number of writes in flight', async () => {
        let active = 0;
        let peak = 0;
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });
        vi.spyOn(adapter, 'upsertFolder').mockImplementation(async () => {
            peak = Math.max(peak, ++active);
            await new Promise((r) => setTimeout(r, 1));
            active--;
            return { success: true };
        });
        const empty = Object.fromEntries(
            Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])
        ) as ReturnType<typeof loadStore>;
        const folders = Array.from({ length: 400 }, (_, i) => ({ id: `f${i}`, name: `F${i}` }));

        const result = await storageSync.pushAll({ ...empty, folders } as unknown as ReturnType<typeof loadStore>);

        expect(result.success).toBe(true);
        expect(peak).toBeLessThanOrEqual(100);
        expect(peak).toBeGreaterThan(1);
    });

    it('stops writing when the signed-in account changes mid-upload', async () => {
        let owner = 'account-a';
        let calls = 0;
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockImplementation(() => owner);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });
        vi.spyOn(adapter, 'upsertFavoriteStandard').mockImplementation(async () => {
            if (++calls === 5) owner = 'account-b';
            await new Promise((r) => setTimeout(r, 2));
            return { success: true };
        });
        const empty = Object.fromEntries(
            Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])
        ) as ReturnType<typeof loadStore>;
        const favoriteStandards = Array.from({ length: 400 }, (_, i) => ({ guid: `g${i}` }));

        const result = await storageSync.pushAll({
            ...empty,
            favoriteStandards,
        } as unknown as ReturnType<typeof loadStore>);

        expect(result.success).toBe(false);
        expect(calls).toBeLessThanOrEqual(100);
    });

    const emptyState = () =>
        Object.fromEntries(Object.entries(loadStore()).map(([k, v]) => [k, Array.isArray(v) ? [] : v])) as ReturnType<
            typeof loadStore
        >;

    it('does not retry a failed batch row by row once the account has changed', async () => {
        let owner = 'account-a';
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockImplementation(() => owner);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });
        vi.spyOn(adapter, 'upsertBatch').mockImplementation(async () => {
            owner = 'account-b';
            return { success: false, error: 'rls' };
        });
        const single = vi.spyOn(adapter, 'upsertFolder').mockResolvedValue({ success: true });
        const folders = Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, name: `F${i}` }));

        const result = await storageSync.pushAll({
            ...emptyState(),
            folders,
        } as unknown as ReturnType<typeof loadStore>);

        expect(result.success).toBe(false);
        expect(single).not.toHaveBeenCalled();
    });

    it('does not write grades once the account changed while their audio was being prepared', async () => {
        let owner = 'account-a';
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockImplementation(() => owner);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });
        vi.spyOn(storageSync.feedbackAudioSync, 'prepareForPush').mockImplementation(async (sr) => {
            owner = 'account-b';
            return sr;
        });
        const batch = vi.spyOn(adapter, 'upsertStudentRubrics').mockResolvedValue({ success: true });
        const single = vi.spyOn(adapter, 'upsertStudentRubric').mockResolvedValue({ success: true });
        const studentRubrics = [{ id: 'g1', rubricId: 'r1', studentId: 's1', entries: [] }];

        const result = await storageSync.pushAll({
            ...emptyState(),
            studentRubrics,
        } as unknown as ReturnType<typeof loadStore>);

        expect(result.success).toBe(false);
        expect(batch).not.toHaveBeenCalled();
        expect(single).not.toHaveBeenCalled();
    });

    it("stops uploading a grade's remaining audio once the account changes after the first file", async () => {
        let owner = 'account-a';
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockImplementation(() => owner);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });
        const upload = vi.spyOn(adapter, 'uploadFeedbackAudio').mockImplementation(async (suffix: string) => {
            owner = 'account-b';
            return `account-a/${suffix}`;
        });
        const batch = vi.spyOn(adapter, 'upsertStudentRubrics').mockResolvedValue({ success: true });
        const audio = 'data:audio/webm;base64,' + btoa('bytes');
        const studentRubrics = [
            {
                id: 'g1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [
                    { criterionId: 'c1', audioDataUrl: audio },
                    { criterionId: 'c2', audioDataUrl: 'data:audio/webm;base64,' + btoa('other-bytes') },
                ],
            },
        ];

        const result = await storageSync.pushAll({
            ...emptyState(),
            studentRubrics,
        } as unknown as ReturnType<typeof loadStore>);

        expect(result.success).toBe(false);
        expect(upload).toHaveBeenCalledTimes(1);
        expect(batch).not.toHaveBeenCalled();
    });

    it('checks the account before each sequential file upload', async () => {
        let owner = 'account-a';
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockImplementation(() => owner);
        vi.spyOn(adapter, 'saveSettings').mockResolvedValue({ success: true });
        const attachmentSync = (storageSync as unknown as { attachmentSync: { pushAttachment: unknown } })
            .attachmentSync;
        const push = vi
            .spyOn(
                attachmentSync as { pushAttachment: (a: unknown, g?: () => void) => Promise<void> },
                'pushAttachment'
            )
            .mockImplementation(async (_att, guard) => {
                owner = 'account-b';
                guard?.();
            });

        const result = await storageSync.pushAll({
            ...emptyState(),
            attachments: [{ id: 'a1' }, { id: 'a2' }],
        } as unknown as ReturnType<typeof loadStore>);

        expect(result.success).toBe(false);
        expect(push).toHaveBeenCalledTimes(1);
    });
});
