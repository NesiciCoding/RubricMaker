import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_DOCS_SECTION, docsHref, docsSectionForPath, isDocsSectionId } from './docsSections';

describe('docsSectionForPath', () => {
    it.each([
        ['/', 'getting-started'],
        ['/students', 'getting-started'],
        ['/students/s1', 'getting-started'],
        ['/rubrics', 'rubrics'],
        ['/rubrics/r1', 'rubrics'],
        ['/rubrics/r1/grade', 'grading'],
        ['/rubrics/r1/grade/s1', 'grading'],
        ['/rubrics/r1/peer-review', 'grading'],
        ['/students/s1/self-assess/r1', 'cefr'],
        ['/to-grade', 'grading'],
        ['/rubrics/r1/compare', 'grading'],
        ['/rubrics/r1/compare/c1', 'grading'],
        ['/rubrics/r1/speaking/s1', 'cefr'],
        ['/rubrics/r1/peer-analytics', 'analytics'],
        ['/grade-comparative/c1/r1', 'grading'],
        ['/tests', 'rubrics'],
        ['/tests/t1', 'rubrics'],
        ['/tests/t1/monitor', 'rubrics'],
        ['/tests/t1/grade', 'grading'],
        ['/tests/t1/scores', 'grading'],
        ['/tests/t1/results/st1', 'grading'],
        ['/students/s1/cefr-overview', 'cefr'],
        ['/progress', 'cefr'],
        ['/flashcards/d1', 'cefr'],
        ['/essays/abc/monitor', 'essays'],
        ['/live/new', 'live-writing'],
        ['/statistics', 'analytics'],
        ['/peer-analytics/r1', 'analytics'],
        ['/settings', 'data'],
        ['/admin', 'data'],
    ])('%s opens the %s section', (pathname, section) => {
        expect(docsSectionForPath(pathname)).toBe(section);
    });

    it('does not mistake a route that merely starts with a known word for it', () => {
        expect(docsSectionForPath('/livestream')).toBeNull();
        expect(docsSectionForPath('/docs')).toBeNull();
        expect(docsSectionForPath('/privacy')).toBeNull();
    });

    it('covers every teacher route in App.tsx', () => {
        const app = readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
        // A LegacyRedirect route never renders a page of its own, so it needs no docs section.
        const paths = [...app.matchAll(/path="([^"]+)"/g)]
            .filter((m) => {
                const rest = app.slice(m.index + m[0].length);
                const nextRoute = rest.search(/<Route\b/);
                return !rest.slice(0, nextRoute === -1 ? undefined : nextRoute).includes('<LegacyRedirect');
            })
            .map((m) => m[1].replace(/:[A-Za-z]+/g, 'x'));
        const uncovered = paths.filter((p) => !['*', '/docs', '/privacy'].includes(p) && !docsSectionForPath(p));
        expect(uncovered).toEqual([]);
    });
});

describe('docsHref', () => {
    it('links the default section to the bare docs route', () => {
        expect(docsHref(DEFAULT_DOCS_SECTION)).toBe('/docs');
        expect(docsHref(null)).toBe('/docs');
        expect(docsHref('grading')).toBe('/docs?section=grading');
    });

    it('accepts only known section ids', () => {
        expect(isDocsSectionId('grading')).toBe(true);
        expect(isDocsSectionId('nope')).toBe(false);
        expect(isDocsSectionId(null)).toBe(false);
    });
});
