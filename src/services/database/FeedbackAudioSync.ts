import type { StudentRubric, ScoreEntry } from '../../types';
import type { SupabaseAdapter } from './SupabaseAdapter';
import { dataUrlToBlob, fileToDataUrl } from '../../utils/fileToDataUrl';
import { readFeedbackAudioBlob, inlineDeviceFeedbackAudio } from '../feedbackAudioStore';

const SIGNED_URL_CACHE_PREFIX = 'rm_signed_url_fb_';
const SIGNED_URL_TTL_MS = 55 * 60 * 1000; // 55 min (teacher-playback URLs valid 60 min)

// Long TTL for signed URLs embedded in a /feedback/:code share link: the link is meant to
// outlive a session, and the student page has no auth to re-sign. Supabase caps this per project
// config; if it clamps lower the teacher can regenerate the link.
const SHARE_URL_TTL_SECONDS = 60 * 60 * 24 * 365; // 1 year

interface CachedUrl {
    url: string;
    expiresAt: number;
}

function getCachedUrl(path: string): string | null {
    try {
        const raw = sessionStorage.getItem(SIGNED_URL_CACHE_PREFIX + path);
        if (!raw) return null;
        const cached: CachedUrl = JSON.parse(raw);
        if (Date.now() > cached.expiresAt) return null;
        return cached.url;
    } catch {
        return null;
    }
}

function setCachedUrl(path: string, url: string) {
    try {
        const entry: CachedUrl = { url, expiresAt: Date.now() + SIGNED_URL_TTL_MS };
        sessionStorage.setItem(SIGNED_URL_CACHE_PREFIX + path, JSON.stringify(entry));
    } catch {
        /* ignore */
    }
}

/**
 * Keeps voice-feedback audio out of the student_rubrics.data jsonb (issue #275). At push time it
 * uploads any inline base64 `audioDataUrl` to the feedback-audio bucket, replacing it with a small
 * `audioStoragePath`, so both the Supabase write and every hydrate transfer kilobytes instead of
 * megabytes. Old records recorded before this existed migrate lazily the first time they're pushed.
 */
export class FeedbackAudioSync {
    constructor(private adapter: SupabaseAdapter) {}

    // Recording (inline content, or device blob key) -> storage path uploaded this session. Keyed by
    // the recording, not by criterion, so re-pushing an unchanged record (state keeps the recording
    // until the next hydrate) reuses the path, while a *re-recording* (new content or key for the
    // same criterion) is a cache miss and gets uploaded rather than silently dropped.
    private uploaded = new Map<string, string>();

    /** Resolve a storage path to a signed URL for teacher-side playback, with session caching. */
    async resolveUrl(storagePath: string): Promise<string> {
        const cached = getCachedUrl(storagePath);
        if (cached) return cached;
        const url = await this.adapter.getFeedbackAudioSignedUrl(storagePath);
        if (url) setCachedUrl(storagePath, url);
        return url ?? '';
    }

    /**
     * Resolve a student-facing grade card's voice feedback. A student session can't sign the
     * owner-scoped bucket path, so this goes through the get-feedback-audio-url resolver, which
     * authorizes the caller against the student_rubrics row before signing. Returns '' when there
     * is nothing to play.
     */
    async resolvePortalUrl(studentRubricId: string, criterionId: string): Promise<string> {
        return (await this.adapter.getPortalFeedbackAudioSignedUrl(studentRubricId, criterionId)) ?? '';
    }

    /** Mint a long-TTL signed URL to embed in a self-contained /feedback/:code share link. */
    async signForShare(storagePath: string): Promise<string | null> {
        return this.adapter.getFeedbackAudioSignedUrl(storagePath, SHARE_URL_TTL_SECONDS);
    }

    /**
     * Inline stored audio back into a StudentRubric for a self-contained /feedback/:code share link:
     * each entry on a storage path gets a long-TTL signed URL written to audioDataUrl, which the
     * student page plays directly. A recording kept only on this device is inlined as base64, and
     * entries already holding base64 (not yet migrated) are left as-is.
     */
    async inlineForShare(record: StudentRubric): Promise<StudentRubric> {
        const sr = await inlineDeviceFeedbackAudio(record);
        if (!sr.entries.some((e) => e.audioStoragePath && !e.audioDataUrl)) return sr;
        const entries = await Promise.all(
            sr.entries.map(async (e) => {
                if (e.audioStoragePath && !e.audioDataUrl) {
                    const url = await this.signForShare(e.audioStoragePath);
                    if (url) return { ...e, audioDataUrl: url };
                }
                return e;
            })
        );
        return { ...sr, entries };
    }

    /** Best-effort delete of a bucket object when a teacher removes a recording. */
    async deleteByPath(storagePath: string): Promise<void> {
        try {
            sessionStorage.removeItem(SIGNED_URL_CACHE_PREFIX + storagePath);
        } catch {
            /* ignore */
        }
        await this.adapter.deleteFeedbackAudio(storagePath);
    }

    /**
     * Return a copy of `sr` safe to write to Supabase: a recording kept on this device
     * (`audioBlobKey`) or inline (`audioDataUrl` base64) is uploaded to the bucket and swapped for
     * `audioStoragePath`. On upload failure the bytes go inline so the server copy still has them
     * and the next push retries. The device key never leaves this device. Entries already on a
     * storage path are untouched. Returns the original reference when nothing needed uploading.
     * `guard` throws to stop before an upload that must not happen (e.g. the account changed).
     */
    async prepareForPush(sr: StudentRubric, guard?: () => void): Promise<StudentRubric> {
        if (!sr.entries.some((e) => e.audioDataUrl || e.audioBlobKey)) return sr;

        const entries: ScoreEntry[] = [];
        let changed = false;
        for (const entry of sr.entries) {
            if (entry.audioBlobKey) {
                entries.push(await this.prepareDeviceRecording(sr.id, entry, guard));
                changed = true;
                continue;
            }
            if (!entry.audioDataUrl) {
                entries.push(entry);
                continue;
            }
            // audioDataUrl present means there's a local recording to upload — a fresh or a
            // re-recording. Never reuse entry.audioStoragePath here (that would keep the OLD
            // audio and drop the new one); only skip the upload if this exact content already
            // went up this session.
            let storagePath = this.uploaded.get(entry.audioDataUrl);
            if (!storagePath) {
                const parsed = dataUrlToBlob(entry.audioDataUrl);
                if (parsed) storagePath = await this.upload(sr.id, entry, parsed.blob, parsed.mime, guard);
                if (storagePath) this.uploaded.set(entry.audioDataUrl, storagePath);
            }
            if (storagePath) {
                entries.push({ ...entry, audioStoragePath: storagePath, audioDataUrl: undefined });
                changed = true;
            } else {
                // Upload failed (offline / transient) — keep base64 so playback works and retry later.
                entries.push(entry);
            }
        }
        return changed ? { ...sr, entries } : sr;
    }

    private async prepareDeviceRecording(
        studentRubricId: string,
        entry: ScoreEntry,
        guard?: () => void
    ): Promise<ScoreEntry> {
        const { audioBlobKey: key, ...rest } = entry;
        // v8 ignore next -- only called for entries that carry a key
        if (!key) return rest;
        const known = this.uploaded.get(key);
        if (known) return { ...rest, audioStoragePath: known, audioDataUrl: undefined };
        // A failed read throws, so the push is queued and retried rather than sent without the recording.
        const blob = await readFeedbackAudioBlob(key);
        if (!blob) {
            // The recording is gone from this device (storage cleared). A path still names the server's
            // copy; without one it may be inline in the server's grade, which a push of `rest` would erase.
            if (rest.audioStoragePath) return rest;
            guard?.();
            const server = await this.adapter.fetchStoredFeedbackAudio(studentRubricId, entry.criterionId);
            return { ...rest, ...server };
        }
        const mime = blob.type || 'audio/webm';
        const path = await this.upload(studentRubricId, entry, blob, mime, guard);
        if (path) {
            this.uploaded.set(key, path);
            return { ...rest, audioStoragePath: path, audioDataUrl: undefined };
        }
        return { ...rest, audioDataUrl: await fileToDataUrl(blob) };
    }

    private async upload(
        studentRubricId: string,
        entry: ScoreEntry,
        blob: Blob,
        mime: string,
        guard?: () => void
    ): Promise<string | undefined> {
        guard?.();
        return (
            (await this.adapter.uploadFeedbackAudio(`${studentRubricId}/${entry.criterionId}`, blob, mime)) ?? undefined
        );
    }
}
