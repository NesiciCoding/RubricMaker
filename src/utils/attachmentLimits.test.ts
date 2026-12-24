import { describe, it, expect } from 'vitest';
import {
    attachmentMaxBytes,
    CLOUD_ATTACHMENT_MAX_BYTES,
    formatFileSize,
    LOCAL_ATTACHMENT_MAX_BYTES,
} from './attachmentLimits';

describe('attachmentLimits', () => {
    it('allows the cloud limit when connected or when the device blob store is available', () => {
        expect(attachmentMaxBytes(true, false)).toBe(CLOUD_ATTACHMENT_MAX_BYTES);
        expect(attachmentMaxBytes(false, true)).toBe(CLOUD_ATTACHMENT_MAX_BYTES);
    });

    it('keeps the small localStorage limit offline without IndexedDB', () => {
        expect(attachmentMaxBytes(false, false)).toBe(LOCAL_ATTACHMENT_MAX_BYTES);
    });

    it('formats sizes in B, KB and MB', () => {
        expect(formatFileSize(512)).toBe('512 B');
        expect(formatFileSize(1536)).toBe('1.5 KB');
        expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB');
        expect(formatFileSize(3.5 * 1024 * 1024 * 1024)).toBe('3.5 GB');
    });
});
