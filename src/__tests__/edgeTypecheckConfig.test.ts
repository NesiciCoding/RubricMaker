import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('edge function type-check wiring', () => {
    it('checks every edge function entrypoint in the Deno typecheck script', () => {
        const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
        const script = pkg.scripts['typecheck:edge-shared'];
        expect(script).toContain('supabase/functions/_shared/');
        expect(script).toContain('supabase/functions/_deno/');
        expect(script).toContain('supabase/functions/*/index.ts');
    });

    it('runs the edge Deno type-check in CI', () => {
        expect(read('.github/workflows/ci.yml')).toContain('npm run typecheck:edge-shared');
    });

    it('keeps critical services and export helpers in coverage reporting', () => {
        const config = read('vite.config.ts');
        expect(config).not.toContain("'src/services/**'");
        expect(config).not.toContain("'src/utils/pdfExport.ts'");
        expect(config).not.toContain("'src/utils/docxExport.ts'");
        expect(config).not.toContain("'src/utils/docxTemplateExport.ts'");
    });
});
