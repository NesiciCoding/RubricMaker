import type { Attachment, ExportTemplate } from '../../types';
import type { SupabaseAdapter } from './SupabaseAdapter';
import { getCachedSignedUrl, setCachedSignedUrl } from './signedUrlCache';
import { readAttachmentBlob } from '../attachmentStore';
import { readExportTemplateBlob } from '../exportTemplateStore';
import { dataUrlToBlob } from '../../utils/fileToDataUrl';

const SIGNED_URL_CACHE_PREFIX = 'rm_signed_url_';
const SIGN_BATCH_SIZE = 100;

export class AttachmentSync {
    private fileLostListeners = new Set<(id: string) => void>();

    constructor(private adapter: SupabaseAdapter) {}

    /** Fires when an attachment was just saved to the cloud without its file, which no longer exists anywhere. */
    onAttachmentFileLost(cb: (id: string) => void): () => void {
        this.fileLostListeners.add(cb);
        return () => this.fileLostListeners.delete(cb);
    }

    /**
     * The bytes a push should upload — inline, or from this device's blob store when the record has
     * none and was never uploaded; null when there is nothing to send.
     * A device read that fails throws, so the push is queued and retried rather than saved without its file.
     */
    private async attachmentBytes(att: Attachment): Promise<Blob | null> {
        if (att.dataUrl.startsWith('data:')) return dataUrlToBlob(att.dataUrl)?.blob ?? null;
        if (!att.storagePath) return readAttachmentBlob(att.id);
        return null;
    }

    /**
     * Upload an export template's .docx — inline, or from this device's blob store when the record
     * has none and was never uploaded. Returns the storage path, or null when there was nothing to send.
     */
    async uploadExportTemplate(tpl: ExportTemplate, guard?: () => void): Promise<string | null> {
        let blob: Blob | null = null;
        if (tpl.dataUrl.startsWith('data:')) blob = dataUrlToBlob(tpl.dataUrl)?.blob ?? null;
        else if (!tpl.storagePath) blob = await readExportTemplateBlob(tpl.id);
        if (!blob) return null;
        guard?.();
        return this.adapter.uploadExportTemplateFile(tpl.id, blob);
    }

    /** Resolve a storage path to a signed URL, with session-level caching. */
    async resolveAttachmentUrl(id: string, storagePath: string): Promise<string> {
        const owner = this.adapter.getCurrentUserId();
        const cached = getCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, owner);
        if (cached) return cached;
        const url = await this.adapter.getAttachmentSignedUrl(storagePath);
        if (url) setCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, url, owner);
        return url ?? '';
    }

    /**
     * Signed URLs for many attachments, keyed by attachment id: cached ones from the session cache,
     * the rest signed in batches of SIGN_BATCH_SIZE paths per request rather than one request each.
     * `shouldStop` is asked before each batch and before its URLs are kept: once it says stop (a
     * cancel, or another account signed in), no more paths are signed and nothing more is cached.
     */
    async resolveAttachmentUrls(
        items: Array<Pick<Attachment, 'id' | 'storagePath'>>,
        { shouldStop }: { shouldStop?: () => boolean } = {}
    ): Promise<Map<string, string>> {
        const owner = this.adapter.getCurrentUserId();
        const urls = new Map<string, string>();
        const unsigned: Array<{ id: string; storagePath: string }> = [];
        for (const { id, storagePath } of items) {
            if (!storagePath) continue;
            const cached = getCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, owner);
            if (cached) urls.set(id, cached);
            else unsigned.push({ id, storagePath });
        }
        for (let i = 0; i < unsigned.length; i += SIGN_BATCH_SIZE) {
            if (shouldStop?.()) break;
            const batch = unsigned.slice(i, i + SIGN_BATCH_SIZE);
            const signed = await this.adapter.getAttachmentSignedUrls(batch.map((b) => b.storagePath));
            if (shouldStop?.()) break;
            for (const { id, storagePath } of batch) {
                const url = signed.get(storagePath);
                if (!url) continue;
                setCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, url, owner);
                urls.set(id, url);
            }
        }
        return urls;
    }

    /** Update the metadata document only; corrections never rewrite the stored file. */
    async updateAttachmentMeta(att: Attachment) {
        const { dataUrl: _dataUrl, ...meta } = att;
        return this.adapter.updateAttachmentMeta(meta);
    }

    /** Push a single attachment to storage + metadata table. */
    async pushAttachment(att: Attachment, guard?: () => void): Promise<void> {
        const { dataUrl, fileLost: _fileLost, ...rest } = att;

        guard?.();
        const blob = await this.attachmentBytes(att);
        // No bytes in the record, on this device or in the cloud: the file is gone for good. The record is
        // still saved, marked, so every device can say so instead of waiting for a file that won't come.
        const fileLost = !blob && !att.storagePath && !/^https?:/.test(dataUrl);
        let storagePath: string | undefined;
        if (blob) {
            guard?.();
            storagePath = (await this.adapter.uploadAttachmentFile(att.id, blob, att.mimeType)) ?? undefined;
        }
        // The metadata row is written for whoever is signed in now, so re-check after the upload.
        guard?.();
        await this.adapter.upsertAttachment(fileLost ? { ...rest, fileLost: true } : rest, storagePath);
        if (fileLost && !att.fileLost) for (const cb of this.fileLostListeners) cb(att.id);
    }

    /** Push a single export template to storage + metadata table. */
    async pushExportTemplate(tpl: ExportTemplate, guard?: () => void): Promise<void> {
        const { dataUrl: _dataUrl, ...meta } = tpl;

        guard?.();
        const storagePath = (await this.uploadExportTemplate(tpl, guard)) ?? undefined;
        guard?.();
        await this.adapter.upsertExportTemplate(meta, storagePath);
    }

    /**
     * Hydrate attachment metadata only. The bytes are fetched when a file is opened
     * (services/attachmentStore → resolveAttachmentUrl) and then kept on the device, so a hydrate
     * makes no per-attachment signed-URL request and its records stay stable between hydrates.
     */
    async hydrateAttachments(): Promise<Attachment[]> {
        const rows = await this.adapter.fetchAttachments();
        return rows.map((row) => ({ ...row, dataUrl: '' }));
    }

    /**
     * Hydrate export template metadata only, like attachments: exports read the parsed fields, and
     * the .docx itself is fetched only when a backup needs it.
     */
    async hydrateExportTemplates(): Promise<ExportTemplate[]> {
        const rows = await this.adapter.fetchExportTemplates();
        return rows.map((row) => ({ ...row, dataUrl: '' }));
    }
}
