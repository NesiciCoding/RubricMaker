import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stripGjtKey } from '../../supabase/functions/_shared/testScoring';

const FUNCTIONS = ['get-test-assignment', 'next-placement-question'];

describe('grammaticality-judgement student payload', () => {
    it.each(FUNCTIONS)('%s sends the sentences only', (name) => {
        const source = readFileSync(resolve(__dirname, `../../supabase/functions/${name}/index.ts`), 'utf8');
        expect(source).toMatch(/\bgjtItems,\n[\s\S]*?\.\.\.rest\n/);
        expect(source).toContain('gjtItems: stripGjtKey(gjtItems)');
    });

    it('drops the verdict, the rewrites and the grammar tag', () => {
        expect(
            stripGjtKey([
                { id: 'a', sentence: 'He go.', grammatical: false, corrections: ['He goes.'], grammarItemId: 'x' },
                { id: 7, sentence: 'bad id' },
                null,
            ])
        ).toEqual([{ id: 'a', sentence: 'He go.' }]);
        expect(stripGjtKey(undefined)).toEqual([]);
    });
});
