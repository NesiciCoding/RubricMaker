import { describe, it, expect } from 'vitest';
import { makeClient, adapterWithClient } from './supabaseTestUtils';

describe('SupabaseAdapter school library reads', () => {
    it('fetches own and school-shared grade scales, marking colleagues rows and listing own first', async () => {
        const own = { id: 'gs-own', name: 'Own scale', type: 'custom', ranges: [] };
        const shared = { id: 'gs-shared', name: 'School scale', type: 'custom', ranges: [] };
        const client = makeClient({
            data: [
                { owner_id: 'other', data: shared },
                { owner_id: 'user1', data: { ...own, schoolShared: true } },
            ],
            error: null,
        });
        const result = await adapterWithClient(client).fetchGradeScales();

        expect(client.from).toHaveBeenCalledWith('grade_scales');
        const builder = client.from.mock.results[0].value;
        expect(builder.select).toHaveBeenCalledWith('owner_id, data');
        expect(result).toEqual([own, { ...shared, schoolShared: true }]);
        expect(result[0]).not.toHaveProperty('schoolShared');
        expect(result[1].schoolShared).toBe(true);
    });

    it('fetches own and school-shared export templates with their storage paths', async () => {
        const own = {
            id: 'et-own',
            name: 'Own template',
            kind: 'table',
            levelHeaders: ['A'],
            size: 10,
            addedAt: '2026-01-01T00:00:00.000Z',
        };
        const shared = {
            id: 'et-shared',
            name: 'School template',
            kind: 'style',
            levelHeaders: [],
            headingFont: 'Arial',
            size: 10,
            addedAt: '2026-01-01T00:00:00.000Z',
            sharedWithSchool: true,
            schoolDefault: true,
        };
        const client = makeClient({
            data: [
                { owner_id: 'other', data: shared, storage_path: 'other/et-shared' },
                { owner_id: 'user1', data: { ...own, schoolShared: true }, storage_path: 'user1/et-own' },
            ],
            error: null,
        });
        const result = await adapterWithClient(client).fetchExportTemplates();

        expect(client.from).toHaveBeenCalledWith('export_templates');
        const builder = client.from.mock.results[0].value;
        expect(builder.select).toHaveBeenCalledWith('owner_id, data, storage_path');
        expect(result).toEqual([
            { ...own, storagePath: 'user1/et-own' },
            { ...shared, schoolShared: true, storagePath: 'other/et-shared' },
        ]);
        expect(result[0]).not.toHaveProperty('schoolShared');
        expect(result[1].schoolShared).toBe(true);
    });
});
