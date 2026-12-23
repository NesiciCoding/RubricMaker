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
        const { dataUrl: _dataUrl, ...meta } = att;

        guard?.();
        const storagePath = (await this.uploadAttachment(att, guard)) ?? undefined;
        // The metadata row is written for whoever is signed in now, so re-check after the upload.
        guard?.();
        await this.adapter.upsertAttachment(meta, storagePath);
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
