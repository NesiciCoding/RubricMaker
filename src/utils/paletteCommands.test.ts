import { describe, it, expect } from 'vitest';
import type { TFunction } from 'i18next';
import { buildPaletteCommands, matchPaletteCommands } from './paletteCommands';
import { NAV_DOMAINS } from '../data/navItems';

const t = ((key: string) => key) as unknown as TFunction;

describe('buildPaletteCommands', () => {
    it('offers every sidebar page and the create actions', () => {
        const commands = buildPaletteCommands(t, { isAdmin: false });
        for (const item of NAV_DOMAINS.flatMap((d) => d.items)) {
            expect(commands).toContainEqual(expect.objectContaining({ kind: 'page', route: item.to }));
        }
        expect(commands.filter((c) => c.kind === 'action').map((c) => c.route)).toEqual([
            '/rubrics/new',
            '/tests/new',
            '/essays/new',
            '/live/new',
        ]);
    });

    it('has unique ids and lists the admin page only for admins', () => {
        const teacher = buildPaletteCommands(t, { isAdmin: false });
        const admin = buildPaletteCommands(t, { isAdmin: true });
        expect(new Set(admin.map((c) => c.id)).size).toBe(admin.length);
        expect(teacher.some((c) => c.route === '/admin')).toBe(false);
        expect(admin.some((c) => c.route === '/admin')).toBe(true);
    });

    it('keeps the tabs of merged pages and the notifications feed findable by their old names', () => {
        const byLabel = new Map(buildPaletteCommands(t, { isAdmin: false }).map((c) => [c.label, c.route]));
        expect(byLabel.get('navigation.progress › navigation.grammar_overview')).toBe('/progress?tab=grammar');
        expect(byLabel.get('navigation.progress › navigation.vocabulary')).toBe('/progress?tab=vocabulary');
        expect(byLabel.get('navigation.library › navigation.question_bank')).toBe('/library?tab=questions');
        expect(byLabel.get('navigation.library › navigation.attachments')).toBe('/library?tab=attachments');
        expect(byLabel.get('navigation.dashboard › navigation.activity_dashboard')).toBe('/?tab=activity');
        expect(byLabel.get('navigation.to_grade › navigation.moderation')).toBe('/second-marking');
        expect(byLabel.get('navigation.notifications')).toBe('/messages?notifications=open');
    });

    it('sends the standards key entry to its settings section', () => {
        const standards = buildPaletteCommands(t, { isAdmin: false }).find((c) => c.id === 'page:settings-standards');
        expect(standards?.route).toBe('/settings?tab=teaching#settings-standards');
    });
});

describe('matchPaletteCommands', () => {
    const commands = buildPaletteCommands(t, { isAdmin: false });

    it('matches nothing for an empty query or one with filter tokens', () => {
        expect(matchPaletteCommands('', commands)).toEqual([]);
        expect(matchPaletteCommands('   ', commands)).toEqual([]);
        expect(matchPaletteCommands('type:rubric navigation', commands)).toEqual([]);
        expect(matchPaletteCommands('class:3A navigation', commands)).toEqual([]);
    });

    it('puts actions before pages and caps each kind', () => {
        const hits = matchPaletteCommands('navigation', commands);
        expect(hits.length).toBeGreaterThan(0);
        expect(hits.every((c) => c.kind === 'page')).toBe(true);
        expect(hits.length).toBeLessThanOrEqual(6);

        const mixed = matchPaletteCommands('new', commands);
        const firstPage = mixed.findIndex((c) => c.kind === 'page');
        const lastAction = mixed.map((c) => c.kind).lastIndexOf('action');
        expect(lastAction).toBeGreaterThanOrEqual(0);
        if (firstPage >= 0) expect(lastAction).toBeLessThan(firstPage);
    });
});
