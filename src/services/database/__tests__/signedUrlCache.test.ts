import { describe, it, expect, vi, afterEach } from 'vitest';
import { clearSignedUrlCache, getCachedSignedUrl, setCachedSignedUrl } from '../signedUrlCache';
import { storageSync } from '../StorageSync';

afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
});

describe('clearSignedUrlCache', () => {
    it('removes every cached signed URL and nothing else', () => {
        setCachedSignedUrl('rm_signed_url_a1', 'https://signed/a1');
        setCachedSignedUrl('rm_signed_url_scan_s1', 'https://signed/s1');
        setCachedSignedUrl('rm_signed_url_rec_r1', 'https://signed/r1');
        sessionStorage.setItem('rm_other', 'kept');

        clearSignedUrlCache();

        expect(getCachedSignedUrl('rm_signed_url_a1')).toBeNull();
        expect(getCachedSignedUrl('rm_signed_url_scan_s1')).toBeNull();
        expect(getCachedSignedUrl('rm_signed_url_rec_r1')).toBeNull();
        expect(sessionStorage.getItem('rm_other')).toBe('kept');
    });

    it('also clears what a request cached while the sign-out was still pending', async () => {
        let finish: () => void = () => {};
        vi.spyOn(storageSync.adapter, 'signOut').mockImplementation(
            () => new Promise<void>((resolve) => (finish = resolve)) as never
        );
        const signingOut = storageSync.signOut();
        setCachedSignedUrl('rm_signed_url_late', 'https://signed/late');
        finish();
        await signingOut;

        expect(getCachedSignedUrl('rm_signed_url_late')).toBeNull();
    });

    it("runs on sign-out, so the next account in this tab cannot reuse the last one's links", async () => {
        vi.spyOn(storageSync.adapter, 'signOut').mockResolvedValue(undefined as never);
        setCachedSignedUrl('rm_signed_url_a1', 'https://signed/a1');

        await storageSync.signOut();

        expect(getCachedSignedUrl('rm_signed_url_a1')).toBeNull();
    });
});
