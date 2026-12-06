import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom has no layout engine, so the 44px targets from WCAG 2.5.5 are pinned at the stylesheet
// level, the same way the phone-width rules are (see mobileLayoutCss.test.ts).
const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const TARGET = 44;

interface Rule {
    selectors: string[];
    decls: string;
    order: number;
}

/** Flat rule list. At-rule preludes are dropped so `.btn-sm` inside a media query is still a `.btn-sm`. */
function parseRules(source: string): Rule[] {
    const flat = source.replace(/@[a-zA-Z-]+[^{;]*\{/g, '{');
    const rules: Rule[] = [];
    for (const match of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selectors = match[1]
            .split(',')
            .map((selector) => selector.trim())
            .filter(Boolean);
        rules.push({ selectors, decls: match[2], order: rules.length });
    }
    return rules;
}

function declaration(decls: string, property: string): number | undefined {
    const match = decls.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`));
    if (!match) return undefined;
    const px = match[1].match(/^(-?[\d.]+)px$/);
    if (px) return Number(px[1]);
    const rem = match[1].match(/^(-?[\d.]+)rem$/);
    if (rem) return Number(rem[1]) * 16;
    return Number.NaN;
}

/** The classes of a selector that is a plain class chain (`.a`, `.a.b`), or `null` for anything else. */
function classChain(selector: string): string[] | null {
    if (!/^\.[\w-]+(?:\.[\w-]+)*$/.test(selector)) return null;
    return selector.match(/\.[\w-]+/g)!.map((token) => token.slice(1));
}

function compounds(selector: string): string[][] {
    return selector
        .trim()
        .split(/\s+/)
        .map((part) => part.match(/\.[\w-]+/g)?.map((token) => token.slice(1)) ?? []);
}

/** Which declaration wins for an element carrying `classes`, by specificity then source order. */
function winning(
    classes: string[],
    property: 'min-height' | 'min-width'
): { selector: string; value: number } | undefined {
    let winner: { selector: string; value: number; specificity: number; order: number } | undefined;
    for (const rule of parseRules(css)) {
        for (const selector of rule.selectors) {
            const chain = classChain(selector);
            if (!chain || !chain.every((token) => classes.includes(token))) continue;
            const value = declaration(rule.decls, property);
            if (value === undefined) continue;
            const candidate = { selector, value, specificity: chain.length, order: rule.order };
            if (
                !winner ||
                candidate.specificity > winner.specificity ||
                (candidate.specificity === winner.specificity && candidate.order > winner.order)
            ) {
                winner = candidate;
            }
        }
    }
    return winner && { selector: winner.selector, value: winner.value };
}

describe('target size (#533, WCAG 2.5.5)', () => {
    const rules = parseRules(css);

    it('gives the base button a 44 px minimum height', () => {
        expect(winning(['btn'], 'min-height')).toEqual({ selector: '.btn', value: TARGET });
    });

    it('gives a plain .btn-sm a 44 px minimum height', () => {
        expect(winning(['btn', 'btn-sm'], 'min-height')?.value).toBe(TARGET);
    });

    it('makes an icon-only button 44×44 in both axes', () => {
        expect(winning(['btn', 'btn-icon'], 'min-height')?.value).toBe(TARGET);
        expect(winning(['btn', 'btn-icon'], 'min-width')?.value).toBe(TARGET);
    });

    it('keeps the icon-and-small combination a 44 px target', () => {
        expect(winning(['btn', 'btn-icon', 'btn-sm'], 'min-height')?.value).toBe(TARGET);
        expect(winning(['btn', 'btn-icon', 'btn-sm'], 'min-width')?.value).toBe(TARGET);
    });

    it('gives sidebar navigation links a 44 px minimum height', () => {
        expect(winning(['nav-item'], 'min-height')?.value).toBe(TARGET);
    });

    it('gives the skip link a 44 px minimum height', () => {
        expect(winning(['skip-nav'], 'min-height')?.value).toBe(TARGET);
    });

    it('gives every text field and select a 44 px minimum height, typeless inputs included', () => {
        const fields = rules.find((rule) => rule.selectors.includes('input:not([type])'));
        expect(fields?.selectors).toEqual(
            expect.arrayContaining(['.input', "input[type='text']", "input[type='number']", 'select', 'textarea'])
        );
        expect(declaration(fields!.decls, 'min-height')).toBe(TARGET);
        const editable = rules.find((rule) => rule.selectors.includes(".essay-editor-content[contenteditable='true']"));
        expect(declaration(editable!.decls, 'min-height')).toBe(TARGET);
    });

    it('keeps the essay editor toolbar compact, after the field rule so it wins', () => {
        const fields = rules.find((rule) => rule.selectors.includes('input:not([type])'))!;
        const toolbar = rules.find((rule) => rule.selectors.includes('.essay-editor-toolbar select'))!;
        expect(toolbar.decls).toMatch(/min-height:\s*0;/);
        expect(toolbar.order).toBeGreaterThan(fields.order);
    });

    it('lays a 44×44 hit area over a drag grip without resizing it', () => {
        const hit = rules.find((rule) => rule.selectors.includes('.grip-hit::after'))!;
        expect(declaration(hit.decls, 'width')).toBe(TARGET);
        expect(declaration(hit.decls, 'height')).toBe(TARGET);
        expect(hit.decls).toMatch(/position:\s*absolute/);
        expect(rules.find((rule) => rule.selectors.includes('.grip-hit'))?.decls).toMatch(/position:\s*relative/);
    });

    it('gives the settings tabs a 44 px minimum height', () => {
        expect(winning(['settings-tab'], 'min-height')?.value).toBe(TARGET);
    });

    it('has no selector targeting a small or icon button that shrinks it below 44 px', () => {
        const shrinking = rules
            .filter((rule) =>
                rule.selectors.some((selector) => {
                    const last = compounds(selector).at(-1) ?? [];
                    return last.includes('btn-sm') || last.includes('btn-icon');
                })
            )
            .flatMap((rule) =>
                (['min-height', 'min-width'] as const)
                    .map((property) => ({ property, value: declaration(rule.decls, property) }))
                    .filter(({ value }) => value !== undefined && value < TARGET)
                    .map(({ property }) => `${rule.selectors.join(', ')} ${property}`)
            );
        expect(shrinking).toEqual([]);
    });

    it('still keeps the compact type scale, so the guard is not passing on a renamed selector', () => {
        const small = rules.find((rule) => rule.selectors.includes('.btn-sm'));
        expect(small?.decls).toMatch(/padding:\s*5px 11px/);
        expect(small?.decls).toMatch(/font-size:\s*0\.8rem/);
    });
});
