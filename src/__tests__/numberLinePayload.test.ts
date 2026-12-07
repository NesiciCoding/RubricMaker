import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Edge functions run under Deno, so this reads their source: both functions that send questions to a
// student must take the number-line markers apart and send only what stripNumberLineKey returns.
const FUNCTIONS = ['get-test-assignment', 'next-placement-question'];

describe('number-line student payload', () => {
    it.each(FUNCTIONS)('%s never sends where a marker belongs', (name) => {
        const source = readFileSync(resolve(__dirname, `../../supabase/functions/${name}/index.ts`), 'utf8');
        expect(source).toMatch(/\bnumberLineTargets,\n\s+numberLineBands: _nlb,\n[\s\S]*?\.\.\.rest\n/);
        expect(source).toContain('numberLineTargets: stripNumberLineKey(numberLineTargets)');
    });
});
