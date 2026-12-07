import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Edge functions run under Deno, so this reads their source: both functions that send questions to a
// student must take the image-label fields apart and send only what stripImageLabelKey returns.
const FUNCTIONS = ['get-test-assignment', 'next-placement-question'];

describe('image-label student payload', () => {
    it.each(FUNCTIONS)('%s never sends a zone’s label or target flag', (name) => {
        const source = readFileSync(resolve(__dirname, `../../supabase/functions/${name}/index.ts`), 'utf8');
        expect(source).toMatch(
            /\bimageLabelZones,\n\s+imageLabelDistractors,\n\s+imageLabelLabels: _ill,\n[\s\S]*?\.\.\.rest\n/
        );
        expect(source).toContain('stripImageLabelKey(imageLabelZones, imageLabelDistractors)');
    });
});
