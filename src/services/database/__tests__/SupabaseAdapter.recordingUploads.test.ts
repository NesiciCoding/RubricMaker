import { describe, expect, it, vi, type Mock } from 'vitest';
import { makeClient, adapterWithClient } from './supabaseTestUtils';

describe('SupabaseAdapter.fetchUploadedRecordingIds', () => {
    it('asks only for the given ids that have a cloud file', async () => {
        const client = makeClient({ data: [{ id: 'r1' }], error: null });
        const adapter = adapterWithClient(client, 'user1');

        expect(await adapter.fetchUploadedRecordingIds(['r1', 'r2'])).toEqual(new Set(['r1']));
        const builder = client.from.mock.results[0]!.value as { in: Mock; not: Mock };
        expect(client.from).toHaveBeenCalledWith('recording_metadata');
        expect(builder.in).toHaveBeenCalledWith('id', ['r1', 'r2']);
        expect(builder.not).toHaveBeenCalledWith('storage_path', 'is', null);
    });

    it('returns null, not an empty set, when the lookup fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const client = makeClient({ data: null, error: { message: 'nope' } });
        expect(await adapterWithClient(client, 'user1').fetchUploadedRecordingIds(['r1'])).toBeNull();
    });
});
