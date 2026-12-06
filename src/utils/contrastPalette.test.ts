import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import {
    AAA_NORMAL,
    accentBackgrounds,
    accentFillFor,
    accentLabelFor,
    accentTextFor,
    contrastRatio,
    legibleFillFor,
    parseHex,
    worstContrast,
} from './contrastCheck';
import { ACCENT_PRESETS, THEME_BUNDLES } from '../data/themes';
import { CEFR_LEVEL_COLORS } from '../data/cefrDescriptors';
import { THEME_SURFACES, type ThemeName } from '../data/themeSurfaces';

/**
 * The contrast guard for #533.
 *
 * Everything below reads the *real* stylesheet and the real theme data rather than a copy of them,
 * so a palette tweak cannot silently ship a pair that fails. Every floor is AAA: 1.4.6 Contrast
 * (Enhanced) is not graded, so body copy, secondary text (`.text-muted`, hints), tertiary text
 * (captions, meta), badge labels and accent text all have to clear 7:1 on every background they are
 * painted on (#533).
 */

const srcDir = resolve(__dirname, '..');
const css = readFileSync(join(srcDir, 'index.css'), 'utf8');

/** Blocks of the stylesheet as `{ selector, body }`, in file order. */
function cssBlocks(source: string): { selector: string; body: string }[] {
    const blocks: { selector: string; body: string }[] = [];
    const re = /(?:^|\n)([^{}\n]+)\{([\s\S]*?)\n\}/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(source))) blocks.push({ selector: match[1].trim(), body: match[2] });
    return blocks;
}

function tokens(body: string): Record<string, string> {
    const values: Record<string, string> = {};
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
        values[name] = value.trim();
    }
    return values;
}

const themeTokens = (theme: ThemeName): Record<string, string> => {
    const selector = theme === 'light' ? "[data-theme='light']" : ':root';
    const block = cssBlocks(css).find((b) => b.selector === selector);
    if (!block) throw new Error(`no ${selector} block in index.css`);
    return tokens(block.body);
};

const SURFACES = ['bg', 'bg-card', 'bg-elevated', 'bg-raised'] as const;

describe('theme surfaces in index.css are real and mirrored in themeSurfaces.ts', () => {
    for (const theme of ['dark', 'light'] as const) {
        for (const surface of SURFACES) {
            it(`${theme} ${surface}`, () => {
                const declared = themeTokens(theme)[surface];
                expect(declared, `--${surface} missing from the ${theme} block`).toMatch(/^#[0-9a-f]{6}$/i);
                expect(THEME_SURFACES[theme][surface]).toBe(declared);
            });
        }
    }
});

describe('text tones clear AAA on every surface', () => {
    const tokens = ['text', 'text-muted', 'text-dim'] as const;

    for (const theme of ['dark', 'light'] as const) {
        const palette = themeTokens(theme);
        const backgrounds = SURFACES.map((surface) => palette[surface]);

        for (const token of tokens) {
            it(`${theme} --${token} >= ${AAA_NORMAL}:1`, () => {
                expect(palette[token], `--${token} missing from the ${theme} block`).toBeTruthy();
                expect(worstContrast(palette[token], backgrounds)).toBeGreaterThanOrEqual(AAA_NORMAL);
            });
        }
    }

    it('keeps secondary text above tertiary text', () => {
        // Both clear AAA, so the hierarchy has to come from the extra headroom rather than from one
        // of them dropping under the floor.
        for (const theme of ['dark', 'light'] as const) {
            const palette = themeTokens(theme);
            const backgrounds = SURFACES.map((surface) => palette[surface]);
            expect(worstContrast(palette['text-muted'], backgrounds)).toBeGreaterThan(
                worstContrast(palette['text-dim'], backgrounds)
            );
        }
    });
});

describe('the accent is readable as text and as a fill', () => {
    for (const theme of ['dark', 'light'] as const) {
        const palette = themeTokens(theme);
        const backgrounds = SURFACES.map((surface) => palette[surface]);

        it(`${theme} --accent-text >= AAA on every surface`, () => {
            const text = palette['accent-text'];
            expect(text, `--accent-text missing from the ${theme} block`).toBeTruthy();
            expect(worstContrast(text, backgrounds)).toBeGreaterThanOrEqual(AAA_NORMAL);
        });

        it(`${theme} --accent-text >= AAA on the --accent-soft tint`, () => {
            const text = palette['accent-text'];
            const soft = palette['accent-soft'];
            expect(soft, `--accent-soft missing from the ${theme} block`).toBeTruthy();
            expect(worstContrast(text, accentBackgrounds(palette.accent, theme))).toBeGreaterThanOrEqual(AAA_NORMAL);
            if (/^#[0-9a-f]{6}$/i.test(soft)) {
                expect(contrastRatio(text, soft)).toBeGreaterThanOrEqual(AAA_NORMAL);
            }
        });

        it(`${theme} --accent-fg label on the --accent fill >= AAA`, () => {
            expect(contrastRatio(palette['accent-fg'], palette.accent)).toBeGreaterThanOrEqual(AAA_NORMAL);
        });

        it(`${theme} --accent-fg on the --accent-hover fill >= AAA`, () => {
            expect(contrastRatio(palette['accent-fg'], palette['accent-hover'])).toBeGreaterThanOrEqual(AAA_NORMAL);
        });
    }
});

describe('every bundle and preset accent becomes legible text in both themes', () => {
    // AppContext derives --accent, --accent-text and --accent-fg from the chosen accent with exactly
    // these helpers, so what the bundles and the colour picker can produce is what is verified here.
    const accents = [
        ...THEME_BUNDLES.map((bundle) => [bundle.id, bundle.accentColor] as const),
        ...ACCENT_PRESETS.map((preset) => [`preset:${preset.id}`, preset.color] as const),
    ];

    for (const [id, accent] of accents) {
        for (const theme of ['dark', 'light'] as const) {
            it(`${id} (${theme})`, () => {
                const fill = accentFillFor(accent);
                const text = accentTextFor(fill, accentBackgrounds(fill, theme), theme);
                expect(worstContrast(text, accentBackgrounds(fill, theme))).toBeGreaterThanOrEqual(AAA_NORMAL);
                expect(contrastRatio(accentLabelFor(fill), fill)).toBeGreaterThanOrEqual(AAA_NORMAL);
            });
        }
    }
});

describe('the focus ring (--focus-ring = --accent-text) keeps 3:1 on every surface for any accent', () => {
    // 2.4.13 Focus Appearance: the ring must differ 3:1 from the surface it is drawn on. The raw fill
    // does not (bundle accents sit near 2.1:1 on the dark page, a custom black accent 1.03:1), so the
    // ring uses the derived text colour. A colour picker can produce anything: sweep hue and lightness.
    const FOCUS_FLOOR = 3;
    const sweep: string[] = [];
    for (let hue = 0; hue < 360; hue += 30) {
        for (const lightness of [0.08, 0.3, 0.5, 0.7, 0.92]) {
            const c = (1 - Math.abs(2 * lightness - 1)) * 0.9;
            const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
            const m = lightness - c / 2;
            const [r, g, b] = [
                [c, x, 0],
                [x, c, 0],
                [0, c, x],
                [0, x, c],
                [x, 0, c],
                [c, 0, x],
            ][Math.floor(hue / 60)];
            sweep.push(
                `#${[r, g, b]
                    .map((v) =>
                        Math.round((v + m) * 255)
                            .toString(16)
                            .padStart(2, '0')
                    )
                    .join('')}`
            );
        }
    }
    for (const theme of ['dark', 'light'] as const) {
        it(`${theme}: ${sweep.length} swept accents`, () => {
            const surfaces = SURFACES.map((surface) => THEME_SURFACES[theme][surface]);
            for (const accent of sweep) {
                const fill = accentFillFor(accent);
                const ring = accentTextFor(fill, accentBackgrounds(fill, theme), theme);
                expect(worstContrast(ring, surfaces), `${accent} in ${theme}`).toBeGreaterThanOrEqual(FOCUS_FLOOR);
            }
        });
    }
});

/** Flatten `rgba(r, g, b, a)` over an opaque hex background, the way the browser paints a badge. */
function blendOver(rgba: [number, number, number, number], background: string): string {
    const [r, g, b, alpha] = rgba;
    const hex = background.replace('#', '');
    const channels = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
    const blend = (fg: number, bg: number) =>
        Math.round(fg * alpha + bg * (1 - alpha))
            .toString(16)
            .padStart(2, '0');
    return `#${blend(r, channels[0])}${blend(g, channels[1])}${blend(b, channels[2])}`;
}

/** `.badge-*` rules: the tint behind the label and the token used for its text. */
function badgeRules(): { selector: string; rgba: [number, number, number, number]; token: string }[] {
    return [...css.matchAll(/\.(badge-[\w-]+)\s*\{([\s\S]*?)\n\}/g)].flatMap(([, selector, body]) => {
        const tint = /background:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(body);
        const color = /color:\s*var\(--([\w-]+)\)/.exec(body);
        if (!tint || !color) return [];
        return [
            {
                selector,
                rgba: [Number(tint[1]), Number(tint[2]), Number(tint[3]), Number(tint[4])],
                token: color[1],
            },
        ];
    });
}

describe('badge labels stay AAA on their own tint', () => {
    const badges = badgeRules();

    it('finds the badge rules', () => {
        expect(badges.length).toBeGreaterThanOrEqual(5);
    });

    for (const badge of badges) {
        for (const theme of ['dark', 'light'] as const) {
            it(`${theme} .${badge.selector}`, () => {
                const palette = themeTokens(theme);
                const backgrounds = ['bg-card', 'bg', 'bg-elevated'].map((surface) =>
                    blendOver(badge.rgba, palette[surface])
                );
                expect(palette[badge.token], `--${badge.token} missing from the ${theme} block`).toBeTruthy();
                expect(worstContrast(palette[badge.token], backgrounds)).toBeGreaterThanOrEqual(AAA_NORMAL);
            });
        }
    }
});

describe('proof-mark chip inks clear AAA on every surface a chip is painted on', () => {
    // The four surfaces Phase 0 measured in `spike/marks-visual.html`. Paper, rail and the dark
    // surface are read from the stylesheet so a palette tweak re-tests the ink; the chip tint is a
    // literal because it is mixed from the ink rather than declared as a token.
    const PAPER = themeTokens('light')['bg-card'];
    const CHIP_TINT = '#fef2f2';
    const RAIL = themeTokens('light')['bg-elevated'];
    const DARK_SURFACE = themeTokens('dark')['bg-elevated'];

    // Light-theme mark ink: proposed, accepted and rejected. Dark mode only re-inks the proposed
    // mark; accepted and rejected reuse the text-safe tokens the surface tests above already cover.
    const LIGHT_INKS = {
        'proposed ink': '#991b1b',
        'accepted ink': '#08473e',
        'rejected ink': '#534d45',
    };
    const DARK_INK = '#fca5a5';

    it('pins the four surfaces the inks were measured on', () => {
        expect([PAPER, CHIP_TINT, RAIL, DARK_SURFACE]).toEqual(['#ffffff', '#fef2f2', '#f6f1e8', '#2a261f']);
    });

    for (const [name, ink] of Object.entries(LIGHT_INKS)) {
        it(`${name} (${ink}) >= ${AAA_NORMAL}:1 on paper, chip tint and rail`, () => {
            expect(worstContrast(ink, [PAPER, CHIP_TINT, RAIL])).toBeGreaterThanOrEqual(AAA_NORMAL);
        });
    }

    it(`dark proposed ink (${DARK_INK}) >= ${AAA_NORMAL}:1 on the dark surface`, () => {
        expect(contrastRatio(DARK_INK, DARK_SURFACE)).toBeGreaterThanOrEqual(AAA_NORMAL);
    });
});

describe('data colours used as text are mixed with the body colour', () => {
    // CEFR level colours and a school's own grade colours live in data, not in the palette, so they
    // cannot have a per-theme token. `textOnTheme` mixes them with --text, which darkens them on the
    // light palette and lightens them on the dark one; this replays the browser's blend. Keep this in
    // sync with the helper's default weight.
    const MIX_PERCENT = 25;

    function mixedOverText(color: string, bodyText: string): string {
        const from = parseHex(color);
        const to = parseHex(bodyText);
        const channel = (a: number, b: number) =>
            Math.round((a * MIX_PERCENT + b * (100 - MIX_PERCENT)) / 100)
                .toString(16)
                .padStart(2, '0');
        return `#${channel(from.r, to.r)}${channel(from.g, to.g)}${channel(from.b, to.b)}`;
    }

    // The weakest app-owned data colour: amber is used for the "developing" mastery band, the vmbo-kb
    // voTrack, Bloom's "apply" level and grammar standards. At 35% it landed at 6.83:1 on the body
    // background, which is why the helper mixes a quarter instead of a third.
    const DATA_TEXT_COLORS = { 'amber developing band': '#eab308' };

    for (const [name, color] of Object.entries(DATA_TEXT_COLORS)) {
        for (const theme of ['dark', 'light'] as const) {
            it(`${name} as text (${theme})`, () => {
                const palette = themeTokens(theme);
                const text = mixedOverText(color, palette.text);
                expect(
                    worstContrast(
                        text,
                        SURFACES.map((surface) => palette[surface])
                    )
                ).toBeGreaterThanOrEqual(AAA_NORMAL);
            });
        }
    }

    for (const [level, color] of Object.entries(CEFR_LEVEL_COLORS)) {
        it(`CEFR ${level} filled badge label clears AAA`, () => {
            // CefrBadge paints the level on the level colour, exactly like a primary button.
            const fill = legibleFillFor(color);
            expect(contrastRatio(accentLabelFor(fill), fill)).toBeGreaterThanOrEqual(AAA_NORMAL);
        });

        for (const theme of ['dark', 'light'] as const) {
            it(`CEFR ${level} (${theme})`, () => {
                const palette = themeTokens(theme);
                const text = mixedOverText(color, palette.text);
                expect(
                    worstContrast(
                        text,
                        SURFACES.map((surface) => palette[surface])
                    )
                ).toBeGreaterThanOrEqual(AAA_NORMAL);
            });
        }
    }
});

describe('coloured text uses the text-safe token, not the fill', () => {
    // `--accent` and friends are fills: fine behind a label, unreadable as the label.
    const FILL_TOKENS = ['accent', 'green', 'red', 'yellow', 'purple', 'teal'];

    function componentFiles(dir: string): string[] {
        return readdirSync(dir).flatMap((entry) => {
            const path = join(dir, entry);
            if (statSync(path).isDirectory()) return componentFiles(path);
            return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) ? [path] : [];
        });
    }

    it('no stylesheet rule paints text with a fill token', () => {
        for (const token of FILL_TOKENS) {
            expect(css).not.toMatch(new RegExp(`^\\s*color:\\s*var\\(--${token}\\);`, 'm'));
            expect(css).not.toMatch(new RegExp(`^\\s*text-decoration-color:\\s*var\\(--${token}\\);`, 'm'));
        }
    });

    it('no component paints text with a fill token', () => {
        const pattern = new RegExp(`\\bcolor:\\s*'var\\(--(${FILL_TOKENS.join('|')})\\)'`);
        const offenders = componentFiles(srcDir)
            .filter((path) => pattern.test(readFileSync(path, 'utf8')))
            .map((path) => relative(srcDir, path));
        expect(offenders).toEqual([]);
    });
});

describe('page-mode ink is fixed and clear of the AAA floor on the white sheet', () => {
    // The A4 page is white whatever the app theme, so its tones must not be theme tokens.
    const PAGE_TOKENS = ['page-ink', 'page-dim-ink', 'page-mark-ink'] as const;
    const pageBlock = cssBlocks(css).find((block) => tokens(block.body)['page-ink'] !== undefined);
    const page = tokens(pageBlock?.body ?? '');

    it('declares the page tokens outside both theme blocks', () => {
        expect(pageBlock, 'no :root block declares --page-ink').toBeTruthy();
        for (const theme of ['dark', 'light'] as const) {
            const palette = themeTokens(theme);
            for (const token of PAGE_TOKENS) {
                expect(palette[token], `${theme} must not redefine --${token}`).toBeUndefined();
            }
        }
    });

    for (const token of PAGE_TOKENS) {
        it(`--${token} >= ${AAA_NORMAL}:1 on #ffffff`, () => {
            expect(page[token], `--${token} is missing`).toMatch(/^#[0-9a-f]{6}$/i);
            expect(contrastRatio(page[token], '#ffffff')).toBeGreaterThanOrEqual(AAA_NORMAL);
        });
    }

    it('keeps page ink out of the theme text palette', () => {
        // Inheriting --text is exactly the bug: the dark theme's #f1ebdf is ~1.1:1 on paper.
        expect(themeTokens('dark').text).not.toBe(page['page-ink']);
        expect(themeTokens('light').text).not.toBe(page['page-ink']);
    });

    it('the A4 page box uses the token value', () => {
        const source = readFileSync(join(srcDir, 'components/Editor/EssayEditor.tsx'), 'utf8');
        expect(source).toContain(`const PAGE_INK = '${page['page-ink']}';`);
    });
});

describe('proofreading-mark ink on the highlight tints it is drawn over (PM-15)', () => {
    const contentStyles = readFileSync(join(srcDir, 'components/Editor/tiptapContentStyles.ts'), 'utf8');
    const ink = tokens(cssBlocks(css).find((block) => tokens(block.body)['page-ink'] !== undefined)?.body ?? '')[
        'page-mark-ink'
    ];

    /** The page is white, so a translucent tint blends onto #ffffff. */
    function overWhite(rgba: string): string {
        const m = rgba.match(/rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/);
        if (!m) throw new Error(`not an rgba colour: ${rgba}`);
        const alpha = Number(m[4]);
        const channel = (v: string) =>
            Math.round(Number(v) * alpha + 255 * (1 - alpha))
                .toString(16)
                .padStart(2, '0');
        return `#${channel(m[1])}${channel(m[2])}${channel(m[3])}`;
    }

    it('reads the active-cue tint and the rejected-cue ink from the real stylesheet', () => {
        expect(contentStyles).toMatch(/\.proof-cue-active \{ background: rgba\(/);
        expect(contentStyles).toMatch(/\.proof-cue-rejected \{ text-decoration-color: #[0-9a-f]{6}/i);
    });

    it('the mark ink clears AAA as text on the open-row and chip tints', () => {
        for (const tint of ['#fde8e8', '#fef2f2']) {
            expect(contrastRatio(ink, tint), `${ink} on ${tint}`).toBeGreaterThanOrEqual(AAA_NORMAL);
        }
    });

    it('the mark ink, which only draws the cue line on the active tint, keeps 3:1 there', () => {
        // 6.7:1 — below the 7:1 text floor, which does not apply: no text is set in the ink on this tint,
        // the words keep the page ink (asserted next). Non-text contrast (1.4.11) needs 3:1.
        const activeTint = overWhite(contentStyles.match(/\.proof-cue-active \{ background: (rgba\([^)]*\))/)![1]);
        expect(contrastRatio(ink, activeTint)).toBeGreaterThanOrEqual(3);
    });

    it('the page text itself stays AAA on the active-cue tint', () => {
        const activeTint = overWhite(contentStyles.match(/\.proof-cue-active \{ background: (rgba\([^)]*\))/)![1]);
        expect(contrastRatio('#0f172a', activeTint)).toBeGreaterThanOrEqual(AAA_NORMAL);
    });

    it('the rejected-cue underline keeps a 3:1 non-text contrast on white', () => {
        const rejected = contentStyles.match(/\.proof-cue-rejected \{ text-decoration-color: (#[0-9a-f]{6})/i)![1];
        expect(contrastRatio(rejected, '#ffffff')).toBeGreaterThanOrEqual(3);
    });
});
