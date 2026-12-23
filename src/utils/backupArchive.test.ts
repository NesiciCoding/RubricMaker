import { describe, it, expect, vi, beforeEach } from 'vitest';
import JSZip from 'jszip';
import type { Attachment, ExportTemplate, SpeakingSession, StudentRubric } from '../types';
import { loadStore, type StoreData } from '../store/storage';
import {
    createBackupArchive,
    parseBackupFile,
    restoreBackupRecordings,
    stageBackupFiles,
    type BackupArchiveDeps,
} from './backupArchive';

const mockPutBlob = vi.hoisted(() => vi.fn(async () => ({})));

vi.mock('../services/mediaStore', () => ({
    getBlob: vi.fn(async () => null),
    putBlob: mockPutBlob,
}));

function makeStore(overrides: Partial<StoreData>): StoreData {
    return { ...loadStore(), ...overrides };
}

function makeDeps(
    blobs: Map<string, Blob>,
    localRecordings: Map<string, Blob> = new Map(),
    localAttachments: Map<string, Blob> = new Map(),
    localFeedbackAudio: Map<string, Blob> = new Map(),
    localExportTemplates: Map<string, Blob> = new Map()
): BackupArchiveDeps {
    return {
        resolveUrl: vi.fn(async (kind: string, storagePath: string) => `https://signed.example/${kind}/${storagePath}`),
        fetchBlob: vi.fn(async (url: string) => blobs.get(url) ?? null),
        getLocalRecording: vi.fn(async (id: string) => {
            const blob = localRecordings.get(id);
            return blob ? { blob, mimeType: blob.type || 'audio/webm' } : null;
        }),
        getLocalAttachment: vi.fn(async (id: string) => localAttachments.get(id) ?? null),
        getLocalFeedbackAudio: vi.fn(async (key: string) => localFeedbackAudio.get(key) ?? null),
        getLocalExportTemplate: vi.fn(async (id: string) => localExportTemplates.get(id) ?? null),
    };
}

function makeStoreWithFiles(): StoreData {
    const attachment = {
        id: 'att1',
        name: 'essay.pdf',
        mimeType: 'application/pdf',
        dataUrl: 'https://expired.example/att1',
        size: 3,
        addedAt: '2026-01-01T00:00:00.000Z',
        storagePath: 'u/att1',
    } as Attachment & { storagePath?: string };
    const template = {
        id: 'tpl1',
        name: 'Style',
        dataUrl: 'https://expired.example/tpl1',
        levelHeaders: [],
        size: 3,
        addedAt: '2026-01-01T00:00:00.000Z',
        storagePath: 'u/tpl1',
    } as ExportTemplate & { storagePath?: string };
    const rubric = {
        id: 'sr1',
        entries: [{ criterionId: 'crit1', audioStoragePath: 'u/sr1/crit1' }],
    } as unknown as StudentRubric;
    const session = {
        id: 'sess1',
        recordings: [
            { id: 'rec-cloud', mimeType: 'audio/webm', storagePath: 'u/rec-cloud', synced: true },
            { id: 'rec-local', mimeType: 'video/webm' },
        ],
    } as unknown as SpeakingSession;
    return makeStore({
        attachments: [attachment],
        exportTemplates: [template],
        studentRubrics: [rubric],
        speakingSessions: [session],
    });
}

function recordingBlobsFrom(parsed: Awaited<ReturnType<typeof parseBackupFile>>): Map<string, Blob> {
    return new Map(parsed.recordings.map((recording) => [recording.id, recording.blob]));
}

describe('createBackupArchive', () => {
    beforeEach(() => {
        mockPutBlob.mockClear();
    });

    it('packages cloud files, feedback audio, and recordings with a manifest', async () => {
        const store = makeStoreWithFiles();
        const blobs = new Map<string, Blob>([
            ['https://signed.example/attachment/u/att1', new Blob(['PDF'], { type: 'application/pdf' })],
            [
                'https://signed.example/exportTemplate/u/tpl1',
                new Blob(['DOC'], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
            ],
            ['https://signed.example/feedbackAudio/u/sr1/crit1', new Blob(['WAV'], { type: 'audio/webm' })],
            ['https://signed.example/recording/u/rec-cloud', new Blob(['CLOUD'], { type: 'audio/webm' })],
        ]);
        const local = new Map([['rec-local', new Blob(['LOCAL'], { type: 'video/webm' })]]);

        const result = await createBackupArchive(store, makeDeps(blobs, local));

        expect(result.filename).toBe('rubric-maker-backup.zip');
        expect(result.includedFiles).toBe(5);
        expect(result.missingFiles).toBe(0);
        const zip = await JSZip.loadAsync(result.blob);
        expect(zip.file('backup.json')).not.toBeNull();
        const manifest = JSON.parse(await zip.file('manifest.json')!.async('string')) as {
            version: number;
            files: Array<{ kind: string; id: string; path: string }>;
        };
        expect(manifest.version).toBe(1);
        expect(manifest.files).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ kind: 'attachment', id: 'att1', path: 'files/attachments/att1' }),
                expect.objectContaining({ kind: 'exportTemplate', id: 'tpl1', path: 'files/export-templates/tpl1' }),
                expect.objectContaining({
                    kind: 'feedbackAudio',
                    studentRubricId: 'sr1',
                    criterionId: 'crit1',
                    path: 'files/feedback-audio/sr1/crit1',
                }),
                expect.objectContaining({ kind: 'recording', id: 'rec-cloud', path: 'files/recordings/rec-cloud' }),
                expect.objectContaining({ kind: 'recording', id: 'rec-local', path: 'files/recordings/rec-local' }),
            ])
        );
        expect(zip.file('files/recordings/rec-local')).not.toBeNull();
    });

    it('round-trips files back into backup metadata and recording blobs', async () => {
        const store = makeStoreWithFiles();
        const blobs = new Map<string, Blob>([
            ['https://signed.example/attachment/u/att1', new Blob(['PDF'])],
            ['https://signed.example/exportTemplate/u/tpl1', new Blob(['DOC'])],
            ['https://signed.example/feedbackAudio/u/sr1/crit1', new Blob(['WAV'])],
            ['https://signed.example/recording/u/rec-cloud', new Blob(['CLOUD'])],
        ]);
        const local = new Map([['rec-local', new Blob(['LOCAL'])]]);
        const result = await createBackupArchive(store, makeDeps(blobs, local));

        const parsed = await parseBackupFile(new File([result.blob], 'rubric-maker-backup.zip'));
        const data = parsed.data as {
            attachments: Array<Record<string, unknown>>;
            exportTemplates: Array<Record<string, unknown>>;
            studentRubrics: Array<{ entries: Array<Record<string, unknown>> }>;
            speakingSessions: Array<{ recordings: Array<Record<string, unknown>> }>;
        };
        expect(data.attachments[0].dataUrl).toBe(`data:application/pdf;base64,${btoa('PDF')}`);
        expect(data.attachments[0]).not.toHaveProperty('storagePath');
        expect(data.exportTemplates[0].dataUrl).toBe(
            `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${btoa('DOC')}`
        );
        expect(data.exportTemplates[0]).not.toHaveProperty('storagePath');
        expect(data.studentRubrics[0].entries[0].audioDataUrl).toBe(`data:audio/webm;base64,${btoa('WAV')}`);
        expect(data.studentRubrics[0].entries[0]).not.toHaveProperty('audioStoragePath');
        for (const recording of data.speakingSessions[0].recordings) {
            expect(recording.synced).toBe(false);
            expect(recording).not.toHaveProperty('storagePath');
        }

        expect(parsed.recordings.map((recording) => recording.id)).toEqual(['rec-cloud', 'rec-local']);
        expect(new Set(recordingBlobsFrom(parsed).keys())).toEqual(new Set(['rec-cloud', 'rec-local']));
        await restoreBackupRecordings(parsed.recordings);
        expect(mockPutBlob).toHaveBeenCalledTimes(2);
        expect(mockPutBlob).toHaveBeenCalledWith('rec-cloud', expect.any(Blob), 'audio/webm');
        expect(mockPutBlob).toHaveBeenCalledWith('rec-local', expect.any(Blob), 'video/webm');
    });

    it('restores attachment files into the device store instead of the backup JSON, keeping refused ones inline', async () => {
        const store = makeStoreWithFiles();
        const blobs = new Map([['https://signed.example/attachment/u/att1', new Blob(['PDF'])]]);
        const parsed = await parseBackupFile(
            new File([(await createBackupArchive(store, makeDeps(blobs))).blob], 'rubric-maker-backup.zip')
        );
        expect(parsed.attachments.map((file) => file.id)).toEqual(['att1']);
        expect(await parsed.attachments[0].blob.text()).toBe('PDF');

        const staged = JSON.parse(await stageBackupFiles(parsed.json, { ...parsed, exportTemplates: [] }));
        expect(mockPutBlob).toHaveBeenCalledWith('att_att1', expect.any(Blob), 'application/pdf');
        expect(staged.attachments[0].dataUrl).toBe('');

        mockPutBlob.mockRejectedValueOnce(new Error('QuotaExceededError'));
        expect(await stageBackupFiles(parsed.json, { ...parsed, exportTemplates: [] })).toBe(parsed.json);
    });

    it('restores export-template files into the device store too, so a restore need not fit them in localStorage', async () => {
        const store = makeStoreWithFiles();
        const blobs = new Map([
            ['https://signed.example/attachment/u/att1', new Blob(['PDF'])],
            ['https://signed.example/exportTemplate/u/tpl1', new Blob(['DOC'])],
        ]);
        const parsed = await parseBackupFile(
            new File([(await createBackupArchive(store, makeDeps(blobs))).blob], 'rubric-maker-backup.zip')
        );
        expect(parsed.exportTemplates.map((file) => file.id)).toEqual(['tpl1']);
        expect(await parsed.exportTemplates[0].blob.text()).toBe('DOC');

        mockPutBlob.mockClear();
        mockPutBlob.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('QuotaExceededError'));
        const staged = JSON.parse(await stageBackupFiles(parsed.json, parsed));
        expect(mockPutBlob).toHaveBeenCalledWith('tpl_tpl1', expect.any(Blob), expect.any(String));
        expect(staged.attachments[0].dataUrl).toBe('');
        expect(staged.exportTemplates[0].dataUrl).toMatch(/^data:/);

        mockPutBlob.mockClear();
        const allStored = JSON.parse(await stageBackupFiles(parsed.json, parsed));
        expect(allStored.exportTemplates[0].dataUrl).toBe('');
    });

    it('packages an attachment kept only on this device without asking the cloud for it', async () => {
        const attachment: Attachment = {
            id: 'att-local',
            name: 'essay.pdf',
            mimeType: 'application/pdf',
            dataUrl: '',
            size: 5,
            addedAt: '2026-01-01T00:00:00.000Z',
        };
        const deps = makeDeps(
            new Map(),
            new Map(),
            new Map([['att-local', new Blob(['LOCAL'], { type: 'application/pdf' })]])
        );

        const result = await createBackupArchive(makeStore({ attachments: [attachment] }), deps);

        expect(result.missingFiles).toBe(0);
        expect(deps.resolveUrl).not.toHaveBeenCalledWith('attachment', expect.anything());
        const zip = await JSZip.loadAsync(result.blob);
        expect(await zip.file('files/attachments/att-local')!.async('string')).toBe('LOCAL');
    });

    it('packages an export template kept on this device without downloading it', async () => {
        const template: ExportTemplate = {
            id: 'tpl-local',
            name: 'House style',
            kind: 'style',
            dataUrl: '',
            storagePath: 'u/tpl-local',
            levelHeaders: [],
            size: 5,
            addedAt: '2026-01-01T00:00:00.000Z',
        };
        const deps = makeDeps(
            new Map(),
            new Map(),
            new Map(),
            new Map(),
            new Map([['tpl-local', new Blob(['LOCAL'])]])
        );

        const result = await createBackupArchive(makeStore({ exportTemplates: [template] }), deps);

        expect(result.missingFiles).toBe(0);
        expect(deps.resolveUrl).not.toHaveBeenCalled();
        const zip = await JSZip.loadAsync(result.blob);
        expect(await zip.file('files/export-templates/tpl-local')!.async('string')).toBe('LOCAL');
    });

    it('packages voice feedback kept only on this device and restores it inline', async () => {
        const rubric = {
            id: 'sr-local',
            entries: [{ criterionId: 'crit1', audioBlobKey: 'fba_k1' }],
        } as unknown as StudentRubric;
        const deps = makeDeps(
            new Map(),
            new Map(),
            new Map(),
            new Map([['fba_k1', new Blob(['VOICE'], { type: 'audio/webm' })]])
        );

        const result = await createBackupArchive(makeStore({ studentRubrics: [rubric] }), deps);

        expect(result.missingFiles).toBe(0);
        expect(deps.resolveUrl).not.toHaveBeenCalled();
        const parsed = await parseBackupFile(new File([result.blob], 'rubric-maker-backup.zip'));
        const entry = (parsed.data as { studentRubrics: Array<{ entries: Array<Record<string, unknown>> }> })
            .studentRubrics[0].entries[0];
        expect(entry.audioDataUrl).toBe(`data:audio/webm;base64,${btoa('VOICE')}`);
        expect(entry).not.toHaveProperty('audioBlobKey');
    });

    it('keeps inline data URLs in backup.json and counts unreadable cloud files as missing', async () => {
        const inline = {
            id: 'att-inline',
            name: 'inline.txt',
            mimeType: 'text/plain',
            dataUrl: 'data:text/plain;base64,QQ==',
            size: 1,
            addedAt: '2026-01-01T00:00:00.000Z',
        } as Attachment;
        const template = {
            id: 'tpl-missing',
            name: 'Missing',
            dataUrl: 'https://expired.example/tpl',
            levelHeaders: [],
            size: 1,
            addedAt: '2026-01-01T00:00:00.000Z',
        } as ExportTemplate;
        const rubric = {
            id: 'sr1',
            entries: [{ criterionId: 'crit1', audioStoragePath: 'u/sr1/crit1' }],
        } as unknown as StudentRubric;
        const store = makeStore({
            attachments: [inline],
            exportTemplates: [template],
            studentRubrics: [rubric],
        });
        const deps: BackupArchiveDeps = {
            resolveUrl: vi.fn(async () => null),
            fetchBlob: vi.fn(async () => null),
            getLocalRecording: vi.fn(async () => null),
            getLocalAttachment: vi.fn(async () => null),
            getLocalFeedbackAudio: vi.fn(async () => null),
            getLocalExportTemplate: vi.fn(async () => null),
        };

        const result = await createBackupArchive(store, deps);

        expect(result.includedFiles).toBe(0);
        expect(result.missingFiles).toBe(2);
        expect(deps.fetchBlob).toHaveBeenCalledTimes(1);
        expect(deps.fetchBlob).toHaveBeenCalledWith('https://expired.example/tpl');
        const zip = await JSZip.loadAsync(result.blob);
        const manifest = JSON.parse(await zip.file('manifest.json')!.async('string')) as {
            files: unknown[];
        };
        expect(manifest.files).toEqual([]);
    });
});

describe('parseBackupFile', () => {
    it('accepts a plain JSON backup', async () => {
        const raw = '{"rubrics":[]}';
        const parsed = await parseBackupFile(new File([raw], 'backup.json', { type: 'application/json' }));
        expect(parsed.json).toBe(raw);
        expect(parsed.data).toEqual({ rubrics: [] });
        expect(parsed.recordings).toEqual([]);
    });

    it('rejects a ZIP without backup.json', async () => {
        const zip = new JSZip();
        zip.file('other.txt', 'x');
        const blob = await zip.generateAsync({ type: 'blob' });
        await expect(parseBackupFile(new File([blob], 'backup.zip'))).rejects.toThrow(/backup\.json/);
    });
});
