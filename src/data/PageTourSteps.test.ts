import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PAGE_TOURS, TOUR_CATALOG, getPageTourSteps, type PageTourId } from './PageTourSteps';
import en from '../locales/en.json';
import nl from '../locales/nl.json';
import fr from '../locales/fr.json';
import de from '../locales/de.json';
import es from '../locales/es.json';

const locales = { en, nl, fr, de, es } as unknown as Record<string, Record<string, Record<string, string>>>;
const ids = Object.keys(PAGE_TOURS) as PageTourId[];

// Pages render some tour targets through their own cards, e.g. SettingsPage's DisplaySettingsCard.
const sourceDirs = ['../pages', '../components'].map((d) => path.resolve(__dirname, d));
const pageSources = sourceDirs
    .flatMap((dir) =>
        readdirSync(dir, { recursive: true, encoding: 'utf8' })
            .filter((f) => f.endsWith('.tsx') && !f.includes('.test.'))
            .map((f) => readFileSync(path.join(dir, f), 'utf8'))
    )
    .join('\n');

function lookup(locale: Record<string, Record<string, string>>, fullKey: string): string | undefined {
    const [section, key] = fullKey.split('.');
    return locale[section]?.[key];
}

function collectKeys(id: PageTourId, actions?: Parameters<typeof getPageTourSteps>[2]): string[] {
    const keys: string[] = [];
    getPageTourSteps(((key: string) => (keys.push(key), key)) as never, id, actions);
    return keys;
}

describe('PAGE_TOURS', () => {
    it('every target is declared as a data-tour attribute in a page or component', () => {
        for (const id of ids) {
            for (const { target } of PAGE_TOURS[id]) {
                if (target === 'body') continue;
                const literalMarker = `data-tour="${target}"`;
                const quotedTarget = `'${target}'`;
                expect(
                    pageSources.includes(literalMarker) || pageSources.includes(quotedTarget),
                    `${id}: ${target}`
                ).toBe(true);
            }
        }
    });

    it('every tour has at least two steps', () => {
        for (const id of ids) {
            expect(PAGE_TOURS[id].length, id).toBeGreaterThanOrEqual(2);
        }
    });

    it('builds well-formed steps with translation keys', () => {
        const t = (k: string) => k;
        for (const id of ids) {
            const steps = getPageTourSteps(t as never, id);
            expect(steps).toHaveLength(PAGE_TOURS[id].length);
            for (const step of steps) {
                expect(step.target).toMatch(/^\[data-tour="[a-z0-9-]+"\]$|^body$/);
                expect(String(step.title)).toMatch(/^(tutorial|studentPortal)\./);
                expect(String(step.content)).toMatch(/^(tutorial|studentPortal)\./);
                expect(step.skipBeacon).toBe(true);
            }
        }
    });

    it('attaches before hooks only when the page supplies a prepare action', async () => {
        vi.useFakeTimers();
        const withoutActions = getPageTourSteps(((k: string) => k) as never, 'settings');
        expect(withoutActions.find((s) => s.target === '[data-tour="set-teaching"]')?.before).toBeUndefined();

        const action = vi.fn();
        const withActions = getPageTourSteps(((k: string) => k) as never, 'settings', {
            'settings-teaching': action,
        });
        const prepared = withActions.find((s) => s.target === '[data-tour="set-teaching"]');
        expect(prepared?.before).toBeTypeOf('function');
        const pending = prepared!.before!({} as never);
        expect(action).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(200);
        await pending;
        vi.useRealTimers();
    });

    for (const [name, locale] of Object.entries(locales)) {
        it(`${name} has every step title and content`, () => {
            for (const id of ids) {
                const keys = collectKeys(id);
                expect(keys.length, id).toBe(PAGE_TOURS[id].length * 2);
                for (const key of keys) {
                    expect(lookup(locale, key), `${id}: ${key}`).toBeTruthy();
                }
            }
        });
    }
});

describe('TOUR_CATALOG', () => {
    it('lists every tour with localized title and description keys', () => {
        expect(TOUR_CATALOG.map((entry) => entry.id).sort()).toEqual([...ids].sort());
        for (const entry of TOUR_CATALOG) {
            for (const [name, locale] of Object.entries(locales)) {
                expect(lookup(locale, entry.titleKey), `${name} ${entry.id} title`).toBeTruthy();
                expect(lookup(locale, entry.descKey), `${name} ${entry.id} desc`).toBeTruthy();
            }
            if (entry.path) expect(entry.path.startsWith('/')).toBe(true);
        }
    });
});
