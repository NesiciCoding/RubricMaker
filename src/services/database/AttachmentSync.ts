import type { Attachment, ExportTemplate } from '../../types';
import type { SupabaseAdapter } from './SupabaseAdapter';
import { getCachedSignedUrl, setCachedSignedUrl } from './signedUrlCache';
import { readAttachmentBlob } from '../attachmentStore';
import { readExportTemplateBlob } from '../exportTemplateStore';
import { dataUrlToBlob } from '../../utils/fileToDataUrl';

const SIGNED_URL_CACHE_PREFIX = 'rm_signed_url_';
const SIGN_BATCH_SIZE = 100;

export class AttachmentSync {
    constructor(private adapter: SupabaseAdapter) {}

    /**
     * Upload an attachment's bytes — inline, or from this device's blob store when the record has
     * none and was never uploaded. Returns the storage path, or null when there was nothing to send.
     * A device read that fails throws, so the push is queued and retried rather than saved without its file.
     */
    async uploadAttachment(att: Attachment, guard?: () => void): Promise<string | null> {
        let blob: Blob | null = null;
        if (att.dataUrl.startsWith('data:')) blob = dataUrlToBlob(att.dataUrl)?.blob ?? null;
        else if (!att.storagePath) blob = await readAttachmentBlob(att.id);
        if (!blob) return null;
        guard?.();
        return this.adapter.uploadAttachmentFile(att.id, blob, att.mimeType);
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
        const cached = getCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id);
        if (cached) return cached;
        const url = await this.adapter.getAttachmentSignedUrl(storagePath);
        if (url) setCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, url);
        return url ?? '';
    }

    /**
     * Signed URLs for many attachments, keyed by attachment id: cached ones from the session cache,
     * the rest signed in batches of SIGN_BATCH_SIZE paths per request rather than one request each.
     */
    async resolveAttachmentUrls(items: Array<Pick<Attachment, 'id' | 'storagePath'>>): Promise<Map<string, string>> {
        const urls = new Map<string, string>();
        const unsigned: Array<{ id: string; storagePath: string }> = [];
        for (const { id, storagePath } of items) {
            if (!storagePath) continue;
            const cached = getCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id);
            if (cached) urls.set(id, cached);
            else unsigned.push({ id, storagePath });
        }
        for (let i = 0; i < unsigned.length; i += SIGN_BATCH_SIZE) {
            const batch = unsigned.slice(i, i + SIGN_BATCH_SIZE);
            const signed = await this.adapter.getAttachmentSignedUrls(batch.map((b) => b.storagePath));
            for (const { id, storagePath } of batch) {
                const url = signed.get(storagePath);
                if (!url) continue;
                setCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, url);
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
        const { dataUrl: _dataUrl, ...meta } = att;

        guard?.();
        const storagePath = (await this.uploadAttachment(att, guard)) ?? undefined;
        // The metadata row is written for whoever is signed in now, so re-check after the upload.
        guard?.();
        await this.adapter.upsertAttachment(meta, storagePath);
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
