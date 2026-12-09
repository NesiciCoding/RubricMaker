import { describe, it, expect, beforeEach } from 'vitest';
import { SupabaseAdapter } from '../SupabaseAdapter';
import { makeClient, adapterWithClient } from './supabaseTestUtils';

describe('SupabaseAdapter.fetchMyTimeAccommodation', () => {
    let adapter: SupabaseAdapter;

    beforeEach(() => {
        adapter = new SupabaseAdapter();
    });

    it('rejects when not connected (db() throws)', async () => {
        await expect(adapter.fetchMyTimeAccommodation('s1')).rejects.toThrow('Not connected');
    });

    it.each(['extra', 'untimed'] as const)('returns %s when the student row has it set', async (value) => {
        const client = makeClient({ data: { data: { timeAccommodation: value } }, error: null });
        const result = await adapterWithClient(client).fetchMyTimeAccommodation('s1');
        expect(client.from).toHaveBeenCalledWith('students');
        const builder = client.from.mock.results[0].value;
        expect(builder.eq).toHaveBeenCalledWith('id', 's1');
        expect(result).toBe(value);
    });

    it('returns undefined when the field is absent or not a known value', async () => {
        expect(
            await adapterWithClient(makeClient({ data: { data: {} }, error: null })).fetchMyTimeAccommodation('s1')
        ).toBeUndefined();
        expect(
            await adapterWithClient(
                makeClient({ data: { data: { timeAccommodation: 'double' } }, error: null })
            ).fetchMyTimeAccommodation('s1')
        ).toBeUndefined();
    });

    it('returns undefined (not an error) when RLS returns no row', async () => {
        const client = makeClient({ data: null, error: null });
        expect(await adapterWithClient(client).fetchMyTimeAccommodation('other-student')).toBeUndefined();
    });

    it('throws when the query errors, so a failed lookup is not read as no accommodation', async () => {
        const client = makeClient({ data: null, error: { message: 'boom' } });
        await expect(adapterWithClient(client).fetchMyTimeAccommodation('s1')).rejects.toEqual({ message: 'boom' });
    });
});
