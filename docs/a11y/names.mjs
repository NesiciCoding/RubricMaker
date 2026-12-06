/**
 * Accessible-name audit (WCAG 1.1.1, 2.4.6, 2.5.3 Label in Name, 4.1.2) for what axe does not grade.
 * axe already fails a control with *no* name; this checks the names that exist:
 *
 *   - title-only:     the only name source is `title` (not exposed to touch, often not to speech input);
 *   - label-in-name:  the control shows text that its accessible name does not contain (2.5.3, A);
 *   - ambiguous:      two or more controls on a page share a generic name ("Edit", "Delete") but act
 *                     on different things, so a screen-reader list of controls cannot tell them apart;
 *   - chart:          an SVG chart with no text alternative (no named role="img" and no sr-only table).
 *
 *   node docs/a11y/names.mjs --base http://localhost:5199
 *   node docs/a11y/names.mjs --route /statistics
 *
 * Writes results/names.json and prints one line per finding.
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed, routes } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const argv = process.argv.slice(2);
const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const base = arg('--base', 'http://localhost:5199').replace(/\/$/, '');
const onlyRoute = arg('--route', null);
const seed = buildSeed();

function audit() {
    const INTERACTIVE =
        'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="switch"], [role="slider"], [role="combobox"], [role="option"]';
    const GENERIC =
        /^(edit|delete|remove|close|open|more|more actions|options|view|details|copy|duplicate|move up|move down|expand|collapse|show|hide|select|add|rename|download|share|preview|print|save|cancel|ok|next|previous|back|menu)$/i;
    const visible = (el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return (
            r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[aria-hidden="true"], [inert]')
        );
    };
    const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
    const describe = (el) => {
        const parts = [];
        let cur = el;
        while (cur && cur.nodeType === 1 && parts.length < 3) {
            let part = cur.tagName.toLowerCase();
            if (cur.id && !/\d{3,}|:r/.test(cur.id)) {
                parts.unshift(`${part}#${cur.id}`);
                break;
            }
            const tid = cur.getAttribute('data-testid');
            if (tid) part += `[data-testid="${tid}"]`;
            else if (cur.classList.length) part += `.${[...cur.classList].slice(0, 2).join('.')}`;
            parts.unshift(part);
            cur = cur.parentElement;
        }
        return parts.join(' > ');
    };
    /** Text a sighted user reads on the control itself (no icons, no hidden text). */
    const visibleText = (el) => {
        if (el.matches('input, select, textarea')) return '';
        let text = '';
        const walk = (node) => {
            if (node.nodeType === 3) text += node.textContent;
            else if (node.nodeType === 1) {
                const cs = getComputedStyle(node);
                if (cs.display === 'none' || cs.visibility === 'hidden' || node.classList.contains('sr-only')) return;
                // aria-hidden text (avatar initials, count bubbles marked decorative) is not the label.
                if (node.tagName === 'svg' || node.getAttribute('aria-hidden') === 'true') return;
                node.childNodes.forEach(walk);
            }
        };
        walk(el);
        return norm(text);
    };
    // accessibleText reads axe's flattened tree, which only exists after setup().
    window.axe.setup(document);
    const findings = [];
    const byName = new Map();
    for (const el of document.querySelectorAll(INTERACTIVE)) {
        if (!visible(el) || el.disabled) continue;
        const name = norm(window.axe.commons.text.accessibleText(el));
        const label = el.getAttribute('aria-label');
        const labelledby = el.getAttribute('aria-labelledby');
        const title = el.getAttribute('title');
        const shown = visibleText(el);
        if (name && title && norm(title) === name && !label && !labelledby && !shown) {
            const hasLabelEl = el.labels && el.labels.length > 0;
            const placeholder = el.getAttribute('placeholder');
            if (!hasLabelEl && !placeholder) findings.push({ kind: 'title-only', selector: describe(el), name });
        }
        // 2.5.3: the visible words must be part of the name (a speech user says what they see).
        if (shown && name && shown.length > 1 && shown.length < 80 && /[a-z]{2}/i.test(shown)) {
            // Text nodes in separate elements join without spaces here, so compare letters only.
            const squash = (x) => x.toLowerCase().replace(/[\s…:]+/g, '');
            const n = squash(name);
            const s = squash(shown);
            if (!n.includes(s)) findings.push({ kind: 'label-in-name', selector: describe(el), name, shown });
        }
        // A description naming the object ("Edit" + "Essay rubric") tells the controls apart.
        const described = (el.getAttribute('aria-describedby') ?? '')
            .split(/\s+/)
            .map((id) => document.getElementById(id))
            .map((ref) => (ref ? norm(ref.value ?? ref.textContent) : ''))
            .join(' ');
        if (name && GENERIC.test(name) && !described) {
            const target =
                el.getAttribute('href') ??
                el.closest('[data-rfd-draggable-id], tr, li, [role="row"], .card, article')?.outerHTML.slice(0, 120) ??
                // Outside any row or card a repeated name is the same page-level action (a top and bottom Save).
                'page';
            const list = byName.get(name.toLowerCase()) ?? [];
            list.push({ selector: describe(el), target });
            byName.set(name.toLowerCase(), list);
        }
    }
    for (const [name, list] of byName) {
        const targets = new Set(list.map((x) => x.target));
        if (list.length > 1 && targets.size > 1)
            findings.push({ kind: 'ambiguous', name, count: list.length, selector: list[0].selector });
    }
    for (const svg of document.querySelectorAll('svg.recharts-surface, svg[data-chart], .recharts-wrapper svg')) {
        if (!visible(svg)) continue;
        const holder = svg.closest('[role="img"], figure, [aria-label], [aria-labelledby]');
        const named = holder && norm(window.axe.commons.text.accessibleText(holder));
        const container = svg.closest('.card, section, figure') ?? svg.parentElement;
        const table = container?.querySelector('table.sr-only, .sr-only table, [data-chart-table]');
        if (!named && !table) {
            const heading = container?.querySelector('h2, h3, h4')?.textContent;
            findings.push({ kind: 'chart', selector: describe(svg), name: norm(heading) });
        }
    }
    window.axe.teardown();
    return findings;
}

async function main() {
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    mkdirSync(resolve(here, 'results'), { recursive: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript((data) => {
        if (sessionStorage.getItem('a11y-names-seeded')) return;
        sessionStorage.setItem('a11y-names-seeded', '1');
        for (const [k, v] of Object.entries(data)) if (v !== undefined) localStorage.setItem(k, JSON.stringify(v));
    }, seed);
    const out = [];
    for (const [url] of routes) {
        if (onlyRoute && url !== onlyRoute) continue;
        const page = await context.newPage();
        try {
            await page.goto(`${base}/#${url}`, { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('#root > *', { timeout: 15000 }).catch(() => {});
            await page.waitForTimeout(1500);
            await page.addScriptTag({ content: axeSource });
            const findings = await page.evaluate(audit);
            out.push({ route: url, findings });
            console.log(`${url}: ${findings.length} findings`);
            for (const f of findings) {
                const extra =
                    f.kind === 'label-in-name' ? ` shows "${f.shown}"` : f.kind === 'ambiguous' ? ` ×${f.count}` : '';
                console.log(`   [${f.kind}] ${f.selector} "${f.name}"${extra}`);
            }
        } catch (err) {
            out.push({ route: url, error: String(err) });
            console.log(`${url} FAILED ${err.message}`);
        } finally {
            await page.close();
        }
    }
    writeFileSync(resolve(here, 'results/names.json'), JSON.stringify(out, null, 2));
    await browser.close();
}

main();
