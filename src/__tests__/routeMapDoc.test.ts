import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

function routerPaths(): string[] {
    const source = `${read('src/App.tsx')}\n${read('src/main.tsx')}`;
    return [...new Set([...source.matchAll(/path\s*[:=]\s*["']([^"']+)["']/g)].map((m) => m[1]))];
}

const map = read('docs/ROUTE_MAP.md');
const charts = [...map.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((m) => m[1]);
const indexSection = map.slice(map.indexOf('## 6. Route index'), map.indexOf('## 7.'));
const indexed = [...indexSection.matchAll(/^\| `([^`]+)`/gm)].map((m) => m[1]);

function drawn(route: string): boolean {
    if (route === '/') return charts.some((c) => c.includes('"/ '));
    if (route === '*') return charts.some((c) => c.includes('"* '));
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<![\\w/:])${escaped}(?![\\w/-])`);
    return charts.some((c) => pattern.test(c));
}

describe('docs/ROUTE_MAP.md', () => {
    it('lists every route in the route index, and no route that is gone', () => {
        expect([...indexed].sort()).toEqual(routerPaths().sort());
    });

    it('draws every route in at least one chart', () => {
        expect(routerPaths().filter((route) => !drawn(route))).toEqual([]);
    });
});
