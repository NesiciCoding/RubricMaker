import type { Attachment, ExportTemplate } from '../types';
import type { StoreData } from '../store/storage';
import { exportFullBackup } from '../store/storage';
import { getDb } from '../services/database/lazyDb';
import { getBlob, putBlob } from '../services/mediaStore';
import { getAttachmentBlob, putAttachmentBlob } from '../services/attachmentStore';
import { getExportTemplateBlob, putExportTemplateBlob } from '../services/exportTemplateStore';
import { getFeedbackAudioBlob } from '../services/feedbackAudioStore';

export type BackupFileKind = 'attachment' | 'exportTemplate' | 'feedbackAudio' | 'recording';

export interface BackupManifestEntry {
    kind: BackupFileKind;
    id: string;
    path: string;
    mimeType: string;
    studentRubricId?: string;
    criterionId?: string;
}

interface BackupManifest {
    version: 1;
    createdAt: string;
    files: BackupManifestEntry[];
}

export interface BackupRecordingFile {
    id: string;
    blob: Blob;
    mimeType: string;
}

export interface BackupArchiveResult {
    blob: Blob;
    filename: string;
    includedFiles: number;
    missingFiles: number;
}

export interface BackupArchiveDeps {
    resolveUrl(kind: BackupFileKind, storagePath: string): Promise<string | null>;
    fetchBlob(url: string): Promise<Blob | null>;
    getLocalRecording(id: string): Promise<{ blob: Blob; mimeType: string } | null>;
    getLocalAttachment(id: string): Promise<Blob | null>;
    getLocalExportTemplate(id: string): Promise<Blob | null>;
    getLocalFeedbackAudio(key: string): Promise<Blob | null>;
}

export interface BackupAttachmentFile {
    id: string;
    blob: Blob;
}

export interface ParsedBackupFile {
    json: string;
    data: Record<string, unknown>;
    recordings: BackupRecordingFile[];
    /** The archive's attachment files, also inline in `json` for a device that cannot store them; see stageBackupFiles. */
    attachments: BackupAttachmentFile[];
    /** The archive's export-template files, inline in `json` the same way. */
    exportTemplates: BackupAttachmentFile[];
}

async function defaultResolveUrl(kind: BackupFileKind, storagePath: string): Promise<string | null> {
    try {
        const db = getDb();
        if (!db || !db.storageSync.isConnected()) return null;
        const adapter = db.storageSync.adapter;
        switch (kind) {
            case 'attachment':
                return await adapter.getAttachmentSignedUrl(storagePath);
            case 'exportTemplate':
                return await adapter.getExportTemplateSignedUrl(storagePath);
            case 'feedbackAudio':
                return await adapter.getFeedbackAudioSignedUrl(storagePath);
            case 'recording':
                return await adapter.getRecordingSignedUrl(storagePath);
        }
    } catch {
        return null;
    }
}

async function defaultFetchBlob(url: string): Promise<Blob | null> {
    try {
        const response = await fetch(url);
        if (!response.ok) return null;
        return await response.blob();
    } catch {
        return null;
    }
}

async function defaultGetLocalRecording(id: string): Promise<{ blob: Blob; mimeType: string } | null> {
    try {
        const record = await getBlob(id);
        return record ? { blob: record.blob, mimeType: record.mimeType } : null;
    } catch {
        return null;
    }
}

const defaultDeps: BackupArchiveDeps = {
    resolveUrl: defaultResolveUrl,
    fetchBlob: defaultFetchBlob,
    getLocalRecording: defaultGetLocalRecording,
    getLocalAttachment: getAttachmentBlob,
    getLocalExportTemplate: getExportTemplateBlob,
    getLocalFeedbackAudio: getFeedbackAudioBlob,
};

const pathSegment = (value: string) => encodeURIComponent(value);

async function fetchStoredBlob(
    deps: BackupArchiveDeps,
    kind: BackupFileKind,
    storagePath: string | undefined,
    fallbackUrl: string | undefined
): Promise<Blob | null> {
    let url: string | null = null;
    if (storagePath) url = await deps.resolveUrl(kind, storagePath).catch(() => null);
    if (!url && fallbackUrl && !fallbackUrl.startsWith('data:')) url = fallbackUrl;
    if (!url) return null;
    return deps.fetchBlob(url).catch(() => null);
}

function listOf<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
}

function mimeFor(blob: Blob, fallback: string | undefined): string {
    return blob.type || fallback || 'application/octet-stream';
}

/**
 * Build a portable ZIP backup from the given (live) store state.
 *
 * Files already stored inline as data URLs stay in backup.json. Files kept on this device
 * (attachments, export templates, voice feedback not yet uploaded) or in the cloud (attachments, export templates, voice feedback, recordings) go into the ZIP
 * and listed in manifest.json so a restore does not depend on expiring signed URLs.
 * Files that cannot be read are counted in `missingFiles` instead of being silently lost.
 */
export async function createBackupArchive(
    store: StoreData,
    deps: BackupArchiveDeps = defaultDeps
): Promise<BackupArchiveResult> {
    const files: Array<{ path: string; blob: Blob }> = [];
    const entries: BackupManifestEntry[] = [];
    let missingFiles = 0;

    for (const attachment of listOf<Attachment & { storagePath?: string }>(store.attachments)) {
        if (!attachment || typeof attachment.id !== 'string') continue;
        if (typeof attachment.dataUrl === 'string' && attachment.dataUrl.startsWith('data:')) continue;
        const blob =
            (await deps.getLocalAttachment(attachment.id).catch(() => null)) ??
            (await fetchStoredBlob(deps, 'attachment', attachment.storagePath, attachment.dataUrl));
        if (!blob) {
            missingFiles++;
            continue;
        }
        const path = `files/attachments/${pathSegment(attachment.id)}`;
        const mimeType = mimeFor(blob, attachment.mimeType);
        files.push({ path, blob });
        entries.push({ kind: 'attachment', id: attachment.id, path, mimeType });
    }

    for (const template of listOf<ExportTemplate>(store.exportTemplates)) {
        if (!template || typeof template.id !== 'string') continue;
        if (typeof template.dataUrl === 'string' && template.dataUrl.startsWith('data:')) continue;
        const blob =
            (await deps.getLocalExportTemplate(template.id).catch(() => null)) ??
            (await fetchStoredBlob(deps, 'exportTemplate', template.storagePath, template.dataUrl));
        if (!blob) {
            missingFiles++;
            continue;
        }
        const path = `files/export-templates/${pathSegment(template.id)}`;
        const mimeType = mimeFor(blob, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        files.push({ path, blob });
        entries.push({ kind: 'exportTemplate', id: template.id, path, mimeType });
    }

    for (const rubric of listOf<{
        id?: string;
        entries?: Array<{
            criterionId?: string;
            audioDataUrl?: string;
            audioStoragePath?: string;
            audioBlobKey?: string;
        }>;
    }>(store.studentRubrics)) {
        if (!rubric || typeof rubric.id !== 'string' || !Array.isArray(rubric.entries)) continue;
        for (const entry of rubric.entries) {
            if (!entry || typeof entry.criterionId !== 'string') continue;
            if (typeof entry.audioDataUrl === 'string' && entry.audioDataUrl.startsWith('data:')) continue;
            if (!entry.audioStoragePath && !entry.audioDataUrl && !entry.audioBlobKey) continue;
            const local = entry.audioBlobKey
                ? await deps.getLocalFeedbackAudio(entry.audioBlobKey).catch(() => null)
                : null;
            const blob =
                local ?? (await fetchStoredBlob(deps, 'feedbackAudio', entry.audioStoragePath, entry.audioDataUrl));
            if (!blob) {
                missingFiles++;
                continue;
            }
            const path = `files/feedback-audio/${pathSegment(rubric.id)}/${pathSegment(entry.criterionId)}`;
            const mimeType = mimeFor(blob, 'audio/webm');
            files.push({ path, blob });
            entries.push({
                kind: 'feedbackAudio',
                id: `${rubric.id}/${entry.criterionId}`,
                path,
                mimeType,
                studentRubricId: rubric.id,
                criterionId: entry.criterionId,
            });
        }
    }

    for (const session of listOf<{
        recordings?: Array<{ id?: string; mimeType?: string; storagePath?: string }>;
    }>(store.speakingSessions)) {
        if (!session || !Array.isArray(session.recordings)) continue;
        for (const recording of session.recordings) {
            if (!recording || typeof recording.id !== 'string') continue;
            const local = await deps.getLocalRecording(recording.id).catch(() => null);
            let blob: Blob | null = local?.blob ?? null;
            if (!blob && recording.storagePath) {
                blob = await fetchStoredBlob(deps, 'recording', recording.storagePath, undefined);
            }
            if (!blob) {
                missingFiles++;
                continue;
            }
            const path = `files/recordings/${pathSegment(recording.id)}`;
            const mimeType = mimeFor(blob, recording.mimeType ?? local?.mimeType);
            files.push({ path, blob });
            entries.push({ kind: 'recording', id: recording.id, path, mimeType });
        }
    }

    // Loaded on demand so the ZIP library stays out of the main bundle.
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('backup.json', exportFullBackup(store));
    const manifest: BackupManifest = { version: 1, createdAt: new Date().toISOString(), files: entries };
    zip.file('manifest.json', JSON.stringify(manifest, null, 2));
    for (const file of files) zip.file(file.path, file.blob);
    const blob = await zip.generateAsync({ type: 'blob' });
    return {
        blob,
        filename: 'rubric-maker-backup.zip',
        includedFiles: files.length,
        missingFiles,
    };
}

async function readFileBuffer(file: File): Promise<ArrayBuffer> {
    if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read backup file'));
        reader.readAsArrayBuffer(file);
    });
}

function isZipBuffer(bytes: Uint8Array, fileName: string): boolean {
    if (fileName.toLowerCase().endsWith('.zip')) return true;
    return (
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
            (bytes[2] === 0x05 && bytes[3] === 0x06) ||
            (bytes[2] === 0x07 && bytes[3] === 0x08))
    );
}

function bytesToBase64(bytes: Uint8Array): string {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

function isManifestEntry(value: unknown): value is BackupManifestEntry {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const entry = value as Record<string, unknown>;
    return (
        typeof entry.kind === 'string' &&
        typeof entry.id === 'string' &&
        typeof entry.path === 'string' &&
        typeof entry.mimeType === 'string'
    );
}

/**
 * Read a .json or .zip backup into the JSON string `importBackup` expects.
 *
 * For ZIP archives, file bytes from manifest.json are folded back into the backup data
 * as data URLs (attachments, templates, voice feedback) and returned as recording blobs
 * to store in IndexedDB before the import pushes to the cloud.
 */
export async function parseBackupFile(file: File): Promise<ParsedBackupFile> {
    const buffer = await readFileBuffer(file);
    const bytes = new Uint8Array(buffer);
    if (!isZipBuffer(bytes, file.name)) {
        const text = new TextDecoder().decode(bytes);
        const parsed = JSON.parse(text) as unknown;
        return {
            json: text,
            data: parsed as Record<string, unknown>,
            recordings: [],
            attachments: [],
            exportTemplates: [],
        };
    }

    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buffer);
    const backupFile = zip.file('backup.json');
    if (!backupFile) throw new Error('Backup archive has no backup.json');
    const parsed = JSON.parse(await backupFile.async('string')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid backup archive');
    }
    const data = parsed as Record<string, unknown>;
    const recordings: BackupRecordingFile[] = [];
    const attachments: BackupAttachmentFile[] = [];
    const exportTemplates: BackupAttachmentFile[] = [];
    const manifestFile = zip.file('manifest.json');
    if (!manifestFile) return { json: JSON.stringify(data), data, recordings, attachments, exportTemplates };

    let manifestFiles: unknown[];
    try {
        const manifest = JSON.parse(await manifestFile.async('string')) as { files?: unknown };
        manifestFiles = Array.isArray(manifest.files) ? manifest.files : [];
    } catch {
        manifestFiles = [];
    }

    for (const rawEntry of manifestFiles) {
        if (!isManifestEntry(rawEntry)) continue;
        const entry = rawEntry;
        const zipped = zip.file(entry.path);
        if (!zipped) continue;
        let fileBytes: Uint8Array;
        try {
            fileBytes = await zipped.async('uint8array');
        } catch {
            continue;
        }
        const mimeType = entry.mimeType || 'application/octet-stream';
        const dataUrl = `data:${mimeType};base64,${bytesToBase64(fileBytes)}`;

        if (entry.kind === 'attachment') {
            const attachment = listOf<Record<string, unknown>>(data.attachments).find(
                (item) => item && item.id === entry.id
            );
            if (!attachment) continue;
            attachment.dataUrl = dataUrl;
            delete attachment.storagePath;
            attachments.push({ id: entry.id, blob: new Blob([fileBytes.slice()], { type: mimeType }) });
        } else if (entry.kind === 'exportTemplate') {
            const template = listOf<Record<string, unknown>>(data.exportTemplates).find(
                (item) => item && item.id === entry.id
            );
            if (!template) continue;
            template.dataUrl = dataUrl;
            delete template.storagePath;
            exportTemplates.push({ id: entry.id, blob: new Blob([fileBytes.slice()], { type: mimeType }) });
        } else if (entry.kind === 'feedbackAudio') {
            if (typeof entry.studentRubricId !== 'string' || typeof entry.criterionId !== 'string') continue;
            const rubric = listOf<Record<string, unknown>>(data.studentRubrics).find(
                (item) => item && item.id === entry.studentRubricId
            );
            const criterion = listOf<Record<string, unknown>>(rubric?.entries).find(
                (item) => item && item.criterionId === entry.criterionId
            );
            if (!criterion) continue;
            criterion.audioDataUrl = dataUrl;
            delete criterion.audioStoragePath;
            delete criterion.audioBlobKey;
        } else if (entry.kind === 'recording') {
            let restored = false;
            for (const session of listOf<Record<string, unknown>>(data.speakingSessions)) {
                const recording = listOf<Record<string, unknown>>(session?.recordings).find(
                    (item) => item && item.id === entry.id
                );
                if (!recording) continue;
                recording.synced = false;
                delete recording.storagePath;
                restored = true;
                break;
            }
            if (!restored) continue;
            if (!recordings.some((item) => item.id === entry.id)) {
                const copy = new Uint8Array(fileBytes.length);
                copy.set(fileBytes);
                recordings.push({
                    id: entry.id,
                    blob: new Blob([copy], { type: mimeType }),
                    mimeType,
                });
            }
        }
    }

    return { json: JSON.stringify(data), data, recordings, attachments, exportTemplates };
}

/**
 * Puts the archive's attachment and export-template files in the device blob store and drops their
 * inline copies from the backup JSON, so the restore does not have to fit them in localStorage. A
 * file the store refuses stays inline.
 */
export async function stageBackupFiles(
    json: string,
    files: Pick<ParsedBackupFile, 'attachments' | 'exportTemplates'>
): Promise<string> {
    const kinds = [
        { key: 'attachments', files: files.attachments, put: putAttachmentBlob },
        { key: 'exportTemplates', files: files.exportTemplates, put: putExportTemplateBlob },
    ];
    const stored = new Map<string, Set<string>>();
    for (const kind of kinds) {
        const ids = new Set<string>();
        for (const file of kind.files) if (await kind.put(file.id, file.blob)) ids.add(file.id);
        if (ids.size > 0) stored.set(kind.key, ids);
    }
    if (stored.size === 0) return json;
    const data = JSON.parse(json) as Record<string, unknown>;
    for (const [key, ids] of stored) {
        for (const record of listOf<Record<string, unknown>>(data[key])) {
            if (record && typeof record.id === 'string' && ids.has(record.id)) record.dataUrl = '';
        }
    }
    return JSON.stringify(data);
}

/** Put recording blobs from a backup archive back into IndexedDB before importing state. */
export async function restoreBackupRecordings(recordings: BackupRecordingFile[]): Promise<void> {
    for (const recording of recordings) {
        try {
            await putBlob(recording.id, recording.blob, recording.mimeType);
        } catch (error) {
            console.warn('[backup] failed to restore recording blob', recording.id, error);
        }
    }
}
