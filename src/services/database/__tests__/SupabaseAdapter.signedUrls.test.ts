import { describe, expect, it, vi } from 'vitest';
import { adapterWithClient } from './supabaseTestUtils';

function clientSigning(result: { data: unknown; error: unknown }) {
    const createSignedUrls = vi.fn(async () => result);
    const from = vi.fn(() => ({ createSignedUrls }));
    return { client: { from: vi.fn(), storage: { from } }, from, createSignedUrls };
}

describe('SupabaseAdapter.getAttachmentSignedUrls', () => {
    it('signs every path in one request and keys the URLs by path', async () => {
        const { client, from, createSignedUrls } = clientSigning({
            data: [
                { path: 'u1/a', signedUrl: 'https://x/a', signedURL: '/a', error: null },
                { path: 'u1/b', signedUrl: 'https://x/b', signedURL: '/b', error: null },
            ],
            error: null,
        });
        const urls = await adapterWithClient(client).getAttachmentSignedUrls(['u1/a', 'u1/b']);
        expect(from).toHaveBeenCalledWith('attachments');
        expect(createSignedUrls).toHaveBeenCalledTimes(1);
        expect(createSignedUrls).toHaveBeenCalledWith(['u1/a', 'u1/b'], 3600);
        expect([...urls]).toEqual([
            ['u1/a', 'https://x/a'],
            ['u1/b', 'https://x/b'],
        ]);
    });

    it('leaves out a path the server would not sign', async () => {
        const { client } = clientSigning({
            data: [
                { path: 'u1/a', signedUrl: 'https://x/a', signedURL: '/a', error: null },
                { path: 'u1/gone', signedUrl: null, signedURL: null, error: 'Object not found' },
            ],
            error: null,
        });
        const urls = await adapterWithClient(client).getAttachmentSignedUrls(['u1/a', 'u1/gone']);
        expect([...urls.keys()]).toEqual(['u1/a']);
    });

    it('returns nothing when the request fails, and makes none for no paths', async () => {
        const failing = clientSigning({ data: null, error: { message: 'denied' } });
        expect((await adapterWithClient(failing.client).getAttachmentSignedUrls(['u1/a'])).size).toBe(0);

        const idle = clientSigning({ data: [], error: null });
        expect((await adapterWithClient(idle.client).getAttachmentSignedUrls([])).size).toBe(0);
        expect(idle.createSignedUrls).not.toHaveBeenCalled();
    });
});
