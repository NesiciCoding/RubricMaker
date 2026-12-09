import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FUNCTIONS = ['get-test-assignment', 'next-placement-question'];

describe('rate-sample student payload', () => {
    it.each(FUNCTIONS)('%s never sends the reference scores', (name) => {
        const source = readFileSync(resolve(__dirname, `../../supabase/functions/${name}/index.ts`), 'utf8');
        expect(source).toMatch(/\brateSample,\n[\s\S]*?\.\.\.rest\n/);
        expect(source).toContain('rateSample: stripRateSampleKey(rateSample)');
    });
});
