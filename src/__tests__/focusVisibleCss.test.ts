import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom has no layout, so the focus-ring fixes from docs/a11y/focus.mjs (WCAG 2.4.7 / 2.4.11 / 2.4.13)
// are pinned at the stylesheet level; the sweep itself is the end-to-end check.
const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of every rule whose selector list contains `selector` exactly. */
function declarationsFor(selector: string): string {
    const flat = css.replace(/@[a-zA-Z-]+[^{;]*\{/g, '{');
    const blocks: string[] = [];
    for (const match of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selectors = match[1].split(',').map((s) => s.trim());
        if (selectors.includes(selector)) blocks.push(match[2]);
    }
    return blocks.join(';');
}

function value(selector: string, property: string): string | undefined {
    const match = declarationsFor(selector).match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`));
    return match?.[1].trim();
}

describe('focus ring stylesheet', () => {
    it('draws the global ring outside the element and keeps it clear of a scroller edge', () => {
        expect(value(':focus-visible', 'outline')).toBe('2px solid var(--focus-ring)');
        expect(value(':focus-visible', 'outline-offset')).toBe('2px');
        expect(value(':focus-visible', 'scroll-margin')).toBe('12px');
    });

    it('gives scroll strips room for the ring without changing their size', () => {
        for (const selector of ['.focus-room', '.topbar-actions']) {
            expect(value(selector, 'padding')).toBe('4px');
            expect(value(selector, 'margin')).toBe('-4px');
        }
    });

    it('draws the ring inside where an element sits flush against a clipping edge', () => {
        for (const selector of [
            '.focus-inset :focus-visible',
            '.export-student-scroll :focus-visible',
            'td:focus-visible',
        ]) {
            expect(value(selector, 'outline-offset')).toBe('-2px');
        }
        expect(value('.skip-nav:focus-visible', 'outline-offset')).toBe('-4px');
        expect(value('.skip-nav:focus-visible', 'outline-color')).toBe('var(--accent-fg)');
    });

    it('rings the rich-text editor boxes whose text areas drop their own outline', () => {
        for (const selector of [
            '.essay-editor:has(.essay-editor-content:focus-visible)',
            '.pill-editor-frame:has(.ProseMirror:focus-visible)',
        ]) {
            expect(value(selector, 'outline')).toBe('2px solid var(--focus-ring)');
        }
    });

    it('paints the ring with the text-safe accent, never the raw fill (2.4.13: 3:1 on any accent)', () => {
        expect(css).toMatch(/--focus-ring:\s*var\(--accent-text\);/);
        const flat = css.replace(/@[a-zA-Z-]+[^{;]*\{/g, '{');
        const offenders = [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
            .filter(([, selector]) => /:focus/.test(selector))
            .filter(([, , decls]) => /(outline|border-color|box-shadow)[^;]*var\(--accent\)/.test(decls))
            .map(([, selector]) => selector.trim());
        expect(offenders).toEqual([]);
    });
});
