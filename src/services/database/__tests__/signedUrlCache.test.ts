import { describe, it, expect, vi, afterEach } from 'vitest';
import { clearSignedUrlCache, getCachedSignedUrl, setCachedSignedUrl } from '../signedUrlCache';
import { storageSync } from '../StorageSync';

afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
});

describe('clearSignedUrlCache', () => {
    it('removes every cached signed URL and nothing else', () => {
        setCachedSignedUrl('rm_signed_url_a1', 'https://signed/a1', 'teacher-1');
        setCachedSignedUrl('rm_signed_url_scan_s1', 'https://signed/s1', 'teacher-1');
        setCachedSignedUrl('rm_signed_url_rec_r1', 'https://signed/r1', 'teacher-1');
        sessionStorage.setItem('rm_other', 'kept');

        clearSignedUrlCache();

        expect(getCachedSignedUrl('rm_signed_url_a1', 'teacher-1')).toBeNull();
        expect(getCachedSignedUrl('rm_signed_url_scan_s1', 'teacher-1')).toBeNull();
        expect(getCachedSignedUrl('rm_signed_url_rec_r1', 'teacher-1')).toBeNull();
        expect(sessionStorage.getItem('rm_other')).toBe('kept');
    });

    it('serves an entry only to the account that cached it, and caches nothing without an account', () => {
        setCachedSignedUrl('rm_signed_url_a1', 'https://signed/a1', 'teacher-1');
        setCachedSignedUrl('rm_signed_url_a2', 'https://signed/a2', null);

        expect(getCachedSignedUrl('rm_signed_url_a1', 'teacher-1')).toBe('https://signed/a1');
        expect(getCachedSignedUrl('rm_signed_url_a1', 'teacher-2')).toBeNull();
        expect(getCachedSignedUrl('rm_signed_url_a1', null)).toBeNull();
        expect(sessionStorage.getItem('rm_signed_url_a2')).toBeNull();
    });

    it('also clears what a request cached while the sign-out was still pending', async () => {
        let finish: () => void = () => {};
        vi.spyOn(storageSync.adapter, 'signOut').mockImplementation(
            () => new Promise<void>((resolve) => (finish = resolve)) as never
        );
        const signingOut = storageSync.signOut();
        setCachedSignedUrl('rm_signed_url_late', 'https://signed/late', 'teacher-1');
        finish();
        await signingOut;

        expect(getCachedSignedUrl('rm_signed_url_late', 'teacher-1')).toBeNull();
    });

    it("runs on sign-out, so the next account in this tab cannot reuse the last one's links", async () => {
        vi.spyOn(storageSync.adapter, 'signOut').mockResolvedValue(undefined as never);
        setCachedSignedUrl('rm_signed_url_a1', 'https://signed/a1', 'teacher-1');

        await storageSync.signOut();

        expect(getCachedSignedUrl('rm_signed_url_a1', 'teacher-1')).toBeNull();
    });
});
