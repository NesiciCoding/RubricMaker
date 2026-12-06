/**
 * Target size sweep (WCAG 2.5.5 Target Size, AAA: 44×44 CSS px). axe's `target-size` grades the 24 px AA
 * rule; this measures every visible interactive element on every audited route against 44 px and sorts
 * the undersized ones into kinds, so the remaining debt can be decided per kind rather than per node:
 *
 *   inline      a link inside running text            exempt (2.5.5 "Inline")
 *   native      unstyled checkbox / radio / range       exempt (2.5.5 "User agent control")
 *   field       text input, select, textarea
 *   chip        small toggle/filter pill ([aria-pressed], .chip, .badge)
 *   toolbar     rich-text editor toolbars (.tiptap-toolbar, .essay-editor-toolbar), kept compact
 *   grip        drag handle (keyboard drag and Move buttons are the equivalent)
 *   tab         role="tab"
 *   other       anything else, listed by selector
 *
 *   node docs/a11y/targets.mjs [--base http://localhost:5199] [--mobile] [--route /students]
 *
 * Writes results/targets-<desktop|mobile>.json and prints a per-kind summary.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed, routes } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const base = arg('--base', 'http://localhost:5199').replace(/\/$/, '');
const onlyRoute = arg('--route', null);
const mobile = argv.includes('--mobile');
const MIN = 44;

function measure(min) {
    const INTERACTIVE =
        'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"], [tabindex="0"]';
    const describe = (el) => {
        const parts = [];
        let cur = el;
        while (cur && cur.nodeType === 1 && parts.length < 2) {
            let part = cur.tagName.toLowerCase();
            const tid = cur.getAttribute('data-testid');
            if (tid) part += `[data-testid="${tid}"]`;
            else if (cur.classList.length) part += `.${[...cur.classList].slice(0, 3).join('.')}`;
            else if (cur.getAttribute('type')) part += `[type="${cur.getAttribute('type')}"]`;
            parts.unshift(part);
            cur = cur.parentElement;
        }
        return parts.join(' > ');
    };
    const kind = (el) => {
        const tag = el.tagName.toLowerCase();
        const type = (el.getAttribute('type') ?? '').toLowerCase();
        const cs = getComputedStyle(el);
        if (tag === 'a' && cs.display === 'inline') {
            const block = el.closest('p, li, td, dd, span, label, small, div');
            const text = block ? block.textContent.replace(el.textContent, '').trim() : '';
            if (text.length > 0) return 'inline';
        }
        if (el.closest('.tiptap-toolbar, .essay-editor-toolbar')) return 'toolbar';
        if (tag === 'input' && ['checkbox', 'radio', 'range', 'color'].includes(type)) {
            return cs.appearance === 'none' ? 'other' : 'native';
        }
        if (['input', 'select', 'textarea'].includes(tag) || el.getAttribute('contenteditable') === 'true')
            return 'field';
        if (
            el.matches(
                '[data-rfd-drag-handle-draggable-id], [data-rfd-drag-handle-context-id], .drag-handle, [aria-roledescription*="drag" i]'
            )
        )
            return 'grip';
        if (el.getAttribute('role') === 'tab') return 'tab';
        if (el.matches('[aria-pressed], .chip, .badge, [class*="chip"], [class*="pill"]')) return 'chip';
        return 'other';
    };
    const out = { total: 0, under: [] };
    for (const el of document.querySelectorAll(INTERACTIVE)) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (
            r.width === 0 ||
            r.height === 0 ||
            cs.visibility === 'hidden' ||
            el.closest('[aria-hidden="true"], [inert]')
        )
            continue;
        if (el.disabled) continue;
        out.total++;
        // An absolutely positioned ::after belongs to the element and widens what a press can hit (.grip-hit).
        const after = getComputedStyle(el, '::after');
        const extra = after.content !== 'none' && after.position === 'absolute';
        const w = Math.max(r.width, extra ? parseFloat(after.width) || 0 : 0);
        const h = Math.max(r.height, extra ? parseFloat(after.height) || 0 : 0);
        if (w + 0.5 >= min && h + 0.5 >= min) continue;
        out.under.push({
            kind: kind(el),
            selector: describe(el),
            w: Math.round(r.width * 10) / 10,
            h: Math.round(r.height * 10) / 10,
        });
    }
    return out;
}

async function main() {
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    mkdirSync(resolve(here, 'results'), { recursive: true });
    const context = await browser.newContext(
        mobile
            ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
            : { viewport: { width: 1280, height: 900 } }
    );
    await context.addInitScript((data) => {
        if (sessionStorage.getItem('a11y-targets-seeded')) return;
        sessionStorage.setItem('a11y-targets-seeded', '1');
        for (const [k, v] of Object.entries(data)) if (v !== undefined) localStorage.setItem(k, JSON.stringify(v));
    }, buildSeed());
    const results = [];
    for (const [url] of routes) {
        if (onlyRoute && url !== onlyRoute) continue;
        const page = await context.newPage();
        try {
            await page.goto(`${base}/#${url}`, { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('#root > *', { timeout: 15000 }).catch(() => {});
            await page.waitForTimeout(1500);
            results.push({ route: url, ...(await page.evaluate(measure, MIN)) });
        } catch (err) {
            results.push({ route: url, error: String(err) });
        } finally {
            await page.close();
        }
    }
    await browser.close();

    const total = results.reduce((n, r) => n + (r.total ?? 0), 0);
    const under = results.flatMap((r) => (r.under ?? []).map((u) => ({ ...u, route: r.route })));
    const byKind = {};
    for (const u of under) (byKind[u.kind] ??= []).push(u);
    const summary = Object.fromEntries(
        Object.entries(byKind)
            .sort((a, b) => b[1].length - a[1].length)
            .map(([k, list]) => {
                const bySelector = {};
                for (const u of list) {
                    const s = (bySelector[u.selector] ??= { count: 0, w: u.w, h: u.h, routes: new Set() });
                    s.count++;
                    s.routes.add(u.route);
                }
                const top = Object.entries(bySelector)
                    .sort((a, b) => b[1].count - a[1].count)
                    .slice(0, 12)
                    .map(([selector, s]) => ({
                        selector,
                        count: s.count,
                        size: `${s.w}×${s.h}`,
                        routes: s.routes.size,
                    }));
                return [k, { count: list.length, top }];
            })
    );
    const name = mobile ? 'mobile' : 'desktop';
    writeFileSync(
        resolve(here, `results/targets-${name}.json`),
        JSON.stringify({ viewport: name, min: MIN, total, under: under.length, summary, routes: results }, null, 2)
    );
    console.log(`${name}: ${under.length} / ${total} interactive elements under ${MIN}px in one axis`);
    for (const [k, { count, top }] of Object.entries(summary)) {
        console.log(`  ${k}: ${count}`);
        for (const t of top.slice(0, 6)) console.log(`      ${t.count}× ${t.selector} (${t.size}, ${t.routes} routes)`);
    }
}

main();
