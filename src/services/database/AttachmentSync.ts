import type { Attachment, ExportTemplate } from '../../types';
import type { SupabaseAdapter } from './SupabaseAdapter';
import { getCachedSignedUrl, setCachedSignedUrl } from './signedUrlCache';
import { readAttachmentBlob } from '../attachmentStore';
import { dataUrlToBlob } from '../../utils/fileToDataUrl';

const SIGNED_URL_CACHE_PREFIX = 'rm_signed_url_';

// Caps in-flight signed-URL requests during an export-template hydrate — an unbounded Promise.all
// over every row would burst the storage endpoint with one request per template on every
// cold-cache login, which doesn't scale as a self-hosted deployment's library grows.
const HYDRATE_CONCURRENCY = 8;

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
    const results = new Array<R>(items.length);
    let next = 0;
    async function worker() {
        while (next < items.length) {
            const i = next++;
            results[i] = await fn(items[i]);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
}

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

    /** Upload an export template that has a base64 dataUrl. Returns the storage path. */
    async uploadExportTemplate(tpl: ExportTemplate): Promise<string | null> {
        const blob = dataUrlToBlob(tpl.dataUrl)?.blob;
        if (!blob) return null;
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

    /** Resolve an export template URL. */
    async resolveExportTemplateUrl(id: string, storagePath: string): Promise<string> {
        const cached = getCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + 'tpl_' + id);
        if (cached) return cached;
        const url = await this.adapter.getExportTemplateSignedUrl(storagePath);
        if (url) setCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + 'tpl_' + id, url);
        return url ?? '';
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
        const { dataUrl, ...meta } = tpl;
        let storagePath: string | undefined;

        guard?.();
        if (dataUrl.startsWith('data:')) {
            const path = await this.uploadExportTemplate(tpl);
            storagePath = path ?? undefined;
        }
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

    /** Hydrate export templates: fetch metadata + resolve signed URLs. */
    async hydrateExportTemplates(): Promise<ExportTemplate[]> {
        const rows = await this.adapter.fetchExportTemplates();
        return mapWithConcurrency(rows, HYDRATE_CONCURRENCY, async (row) => {
            const dataUrl = row.storagePath ? await this.resolveExportTemplateUrl(row.id, row.storagePath) : '';
            return { ...(row as Omit<ExportTemplate, 'dataUrl'>), dataUrl };
        });
    }
}
