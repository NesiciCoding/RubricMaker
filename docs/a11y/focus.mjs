/**
 * Focus-visible sweep (WCAG 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured, 2.4.13 Focus Appearance).
 * Tabs through every route and, at each stop, checks what axe cannot:
 *
 *   - no-indicator: focusing the element changes no pixel around it (screenshot diff vs. blurred);
 *   - clipped:      the outline ring is cut off by an `overflow` ancestor;
 *   - obscured:     the element's centre is covered by other content (sticky bars, overlays);
 *   - hidden:       focus lands on an element with no rendered box.
 *
 *   node docs/a11y/focus.mjs --base http://localhost:5199
 *   node docs/a11y/focus.mjs --route /settings --dark --stops 300
 *
 * Writes results/focus-<theme>.json and prints one line per distinct finding.
 */
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed, routes } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const base = arg('--base', 'http://localhost:5199').replace(/\/$/, '');
const onlyRoute = arg('--route', null);
const maxStops = Number(arg('--stops', 200));
const mobile = argv.includes('--mobile');
const themes = argv.includes('--dark') ? ['dark'] : argv.includes('--light') ? ['light'] : ['light', 'dark'];
const seed = buildSeed();

/** Geometry and a stable selector for the focused element, plus clip/obscure checks. */
function inspectActive() {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    const describe = (node) => {
        const parts = [];
        let cur = node;
        while (cur && cur.nodeType === 1 && parts.length < 4) {
            let part = cur.tagName.toLowerCase();
            if (cur.id) {
                part += `#${cur.id}`;
                parts.unshift(part);
                break;
            }
            const cls = [...cur.classList].filter((c) => !/^(fade-in|active|selected)$/.test(c)).slice(0, 2);
            if (cls.length) part += `.${cls.join('.')}`;
            const testId = cur.getAttribute('data-testid');
            if (testId) part += `[data-testid="${testId}"]`;
            parts.unshift(part);
            cur = cur.parentElement;
        }
        return parts.join(' > ');
    };
    const name = (
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        el.textContent ||
        el.getAttribute('placeholder') ||
        ''
    )
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 60);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const outlineW = cs.outlineStyle === 'none' ? 0 : parseFloat(cs.outlineWidth) || 0;
    const offset = parseFloat(cs.outlineOffset) || 0;
    const ring = outlineW
        ? {
              left: r.left - offset - outlineW,
              top: r.top - offset - outlineW,
              right: r.right + offset + outlineW,
              bottom: r.bottom + offset + outlineW,
          }
        : null;
    let clippedBy = null;
    if (ring) {
        for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
            const pcs = getComputedStyle(p);
            const clipX = pcs.overflowX !== 'visible';
            const clipY = pcs.overflowY !== 'visible';
            if (!clipX && !clipY) continue;
            const pr = p.getBoundingClientRect();
            // The padding box is what clips: exclude the borders.
            const box = {
                left: pr.left + p.clientLeft,
                top: pr.top + p.clientTop,
                right: pr.left + p.clientLeft + p.clientWidth,
                bottom: pr.top + p.clientTop + p.clientHeight,
            };
            const cut =
                (clipX && (ring.left < box.left - 0.5 || ring.right > box.right + 0.5)) ||
                (clipY && (ring.top < box.top - 0.5 || ring.bottom > box.bottom + 0.5));
            if (cut) {
                clippedBy = describe(p);
                break;
            }
        }
    }
    let obscuredBy = null;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (r.width > 0 && r.height > 0 && cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight) {
        const hit = document.elementFromPoint(cx, cy);
        // A label wrapping a checkbox, or a child icon, is the element itself for this purpose.
        if (
            hit &&
            hit !== el &&
            !el.contains(hit) &&
            !hit.contains(el) &&
            !(el.labels && [...el.labels].includes(hit))
        ) {
            const hitLabel = hit.closest('label');
            if (!(hitLabel && el.labels && [...el.labels].includes(hitLabel))) obscuredBy = describe(hit);
        }
    }
    return {
        selector: describe(el),
        name,
        rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        hidden: r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || Number(cs.opacity) === 0,
        outline: outlineW ? `${cs.outlineWidth} ${cs.outlineStyle}` : 'none',
        clippedBy,
        obscuredBy,
    };
}

async function pixelsChange(page, rect) {
    const pad = 6;
    const vp = page.viewportSize();
    const clip = {
        x: Math.max(0, rect.x - pad),
        y: Math.max(0, rect.y - pad),
        width: Math.min(vp.width, rect.x + rect.w + pad) - Math.max(0, rect.x - pad),
        height: Math.min(vp.height, rect.y + rect.h + pad) - Math.max(0, rect.y - pad),
    };
    if (clip.width < 1 || clip.height < 1) return null;
    const focused = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
    const handle = await page.evaluateHandle(() => document.activeElement);
    // An editor box can carry the ring for a text area inside it (`:has(:focus-visible)`), outside
    // the clip above; a change on a near ancestor's outline, border or shadow counts as the indicator.
    const ancestorLook = (el) => {
        const looks = [];
        for (let p = el.parentElement, i = 0; p && i < 5; p = p.parentElement, i++) {
            const cs = getComputedStyle(p);
            looks.push(`${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}|${cs.borderColor}|${cs.boxShadow}`);
        }
        return looks.join('\n');
    };
    const ancestorsFocused = await page.evaluate(ancestorLook, handle);
    await page.evaluate((el) => {
        el.setAttribute('data-focus-probe', '');
        el.blur();
    }, handle);
    await page.waitForTimeout(60);
    const blurred = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
    const ancestorsBlurred = await page.evaluate(ancestorLook, handle);
    // Programmatic focus after keyboard use still matches :focus-visible in Chromium.
    await page.evaluate((el) => {
        el.removeAttribute('data-focus-probe');
        el.focus({ preventScroll: true });
    }, handle);
    await handle.dispose();
    return !focused.equals(blurred) || ancestorsFocused !== ancestorsBlurred;
}

async function sweep(page, url, theme) {
    await page.goto(`${base}/#${url}`, { waitUntil: 'domcontentloaded' });
    await page
        .waitForFunction(
            () => {
                const main = document.querySelector('.main-area') ?? document.querySelector('#root > *');
                return main && !main.querySelector('[aria-busy="true"]');
            },
            { timeout: 15000 }
        )
        .catch(() => {});
    await page.waitForTimeout(900);
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.body.focus());
    const findings = [];
    const seen = new Set();
    let first = null;
    for (let i = 0; i < maxStops; i++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(40);
        const info = await page.evaluate(inspectActive);
        if (!info) continue;
        const key = `${info.selector}|${info.name}|${Math.round(info.rect.x)},${Math.round(info.rect.y)}`;
        if (key === first) break; // wrapped around
        if (!first) first = key;
        if (seen.has(key)) continue;
        seen.add(key);
        const problems = [];
        if (info.hidden) problems.push('hidden');
        else {
            const changed = await pixelsChange(page, info.rect);
            if (changed === false) problems.push('no-indicator');
        }
        if (info.clippedBy) problems.push('clipped');
        if (info.obscuredBy) problems.push('obscured');
        if (problems.length) findings.push({ route: url, theme, stop: i + 1, problems, ...info });
    }
    return { route: url, theme, stops: seen.size, findings };
}

async function main() {
    // PW_CHROMIUM lets a sandbox point at a preinstalled Chromium when the pinned build is absent.
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    mkdirSync(resolve(here, 'results'), { recursive: true });
    for (const theme of themes) {
        const context = await browser.newContext({
            viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
            colorScheme: theme,
            reducedMotion: 'reduce',
        });
        await context.addInitScript(
            ([data, t]) => {
                if (sessionStorage.getItem('a11y-focus-seeded')) return;
                sessionStorage.setItem('a11y-focus-seeded', '1');
                for (const [k, v] of Object.entries(data)) {
                    if (v !== undefined) localStorage.setItem(k, JSON.stringify(v));
                }
                const s = JSON.parse(localStorage.getItem('rm_settings'));
                s.theme = t;
                localStorage.setItem('rm_settings', JSON.stringify(s));
            },
            [seed, theme]
        );
        const out = [];
        for (const [url] of routes) {
            if (onlyRoute && url !== onlyRoute) continue;
            const page = await context.newPage();
            try {
                const result = await sweep(page, url, theme);
                out.push(result);
                console.log(`${theme} ${url}: ${result.stops} stops, ${result.findings.length} findings`);
                for (const f of result.findings) {
                    console.log(
                        `   [${f.problems.join(',')}] ${f.selector} "${f.name}"${f.clippedBy ? ` clipped by ${f.clippedBy}` : ''}${f.obscuredBy ? ` under ${f.obscuredBy}` : ''}`
                    );
                }
            } catch (err) {
                out.push({ route: url, theme, error: String(err) });
                console.log(`${theme} ${url} FAILED ${err.message}`);
            } finally {
                await page.close();
            }
        }
        await context.close();
        const suffix = mobile ? '-mobile' : '';
        writeFileSync(resolve(here, `results/focus-${theme}${suffix}.json`), JSON.stringify(out, null, 2));
    }
    await browser.close();
}

main();
