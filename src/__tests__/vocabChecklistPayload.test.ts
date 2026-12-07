import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Edge functions run under Deno, so this reads their source: both functions that send questions to a
// student must take the checklist words apart and send only what stripVocabChecklistKey returns.
const FUNCTIONS = ['get-test-assignment', 'next-placement-question'];

describe('vocab-checklist student payload', () => {
    it.each(FUNCTIONS)('%s never sends pseudoword membership or bands', (name) => {
        const source = readFileSync(resolve(__dirname, `../../supabase/functions/${name}/index.ts`), 'utf8');
        expect(source).toMatch(/\bvocabChecklistItems,\n\s+[\s\S]*?\.\.\.rest\n/);
        expect(source).toContain('vocabChecklistItems: stripVocabChecklistKey(vocabChecklistItems)');
    });
});
