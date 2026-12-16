import type { TFunction } from 'i18next';
import { NAV_DOMAINS } from '../data/navItems';
import { matchesSearch } from './searchMatch';
import { STANDARDS_KEY_SETTINGS_PATH, teachingSettingsPath } from './settingsLinks';
import { progressPath } from './progressTabs';
import { libraryPath } from './libraryTabs';
import { dashboardPath } from './dashboardTabs';

export interface PaletteCommand {
    kind: 'page' | 'action';
    /** Stable across languages, so a recent command survives a language switch. */
    id: string;
    label: string;
    route: string;
}

const MAX_PER_KIND = 6;

/**
 * Everything the command palette can open by name that is not a piece of data: every sidebar page,
 * the settings sections teachers look for, and the create actions (#1508).
 */
export function buildPaletteCommands(t: TFunction, { isAdmin }: { isAdmin: boolean }): PaletteCommand[] {
    const settings = t('common.settings');
    const actions: PaletteCommand[] = [
        { kind: 'action', id: 'new-rubric', label: t('dashboard.action_create_rubric'), route: '/rubrics/new' },
        { kind: 'action', id: 'new-test', label: t('tests.new_test'), route: '/tests/new' },
        { kind: 'action', id: 'new-essay', label: t('essays.new_essay'), route: '/essays/new' },
        { kind: 'action', id: 'new-live', label: t('liveWriting.new_session'), route: '/live/new' },
    ];
    const pages: PaletteCommand[] = NAV_DOMAINS.flatMap((d) =>
        d.items.map((item) => ({
            kind: 'page' as const,
            id: `page:${item.to}`,
            label: t(item.labelKey),
            route: item.to,
        }))
    );
    // Pages that left the sidebar for a tab or a link on another page (#1468-#1472, #1528) stay findable by name.
    const tabPages: [string, string, string][] = [
        ['navigation.progress', 'navigation.cefr_overview', progressPath('cefr')],
        ['navigation.progress', 'navigation.grammar_overview', progressPath('grammar')],
        ['navigation.progress', 'navigation.vocabulary', progressPath('vocabulary')],
        ['navigation.library', 'navigation.comment_bank', libraryPath('comments')],
        ['navigation.library', 'navigation.question_bank', libraryPath('questions')],
        ['navigation.library', 'navigation.attachments', libraryPath('attachments')],
        ['navigation.dashboard', 'navigation.activity_dashboard', dashboardPath('activity')],
        ['navigation.writing', 'navigation.essays', '/essays'],
        ['navigation.writing', 'navigation.live_writing', '/live'],
        ['navigation.to_grade', 'navigation.moderation', '/second-marking'],
    ];
    for (const [pageKey, tabKey, route] of tabPages) {
        pages.push({ kind: 'page', id: `page:${route}#${tabKey}`, label: `${t(pageKey)} › ${t(tabKey)}`, route });
    }
    pages.push(
        {
            kind: 'page',
            id: 'page:notifications',
            label: t('navigation.notifications'),
            route: '/messages?notifications=open',
        },
        { kind: 'page', id: 'page:/settings', label: settings, route: '/settings' },
        {
            kind: 'page',
            id: 'page:/settings?tab=teaching',
            label: `${settings} › ${t('settings.tab_teaching')}`,
            route: '/settings?tab=teaching',
        },
        {
            kind: 'page',
            id: 'page:settings-grade-scales',
            label: `${settings} › ${t('settings.grade_scales')}`,
            route: teachingSettingsPath('gradeScales'),
        },
        {
            kind: 'page',
            id: 'page:settings-export-templates',
            label: `${settings} › ${t('settings.export_templates')}`,
            route: teachingSettingsPath('exportTemplates'),
        },
        {
            kind: 'page',
            id: 'page:settings-standards',
            label: `${settings} › ${t('settings.standards_integration')}`,
            route: STANDARDS_KEY_SETTINGS_PATH,
        },
        { kind: 'page', id: 'page:/docs', label: t('navigation.docs'), route: '/docs' },
        { kind: 'page', id: 'page:/privacy', label: t('navigation.privacy'), route: '/privacy' }
    );
    if (isAdmin) pages.push({ kind: 'page', id: 'page:/admin', label: t('admin.title'), route: '/admin' });
    return [...actions, ...pages];
}

/** Whether a query uses the palette's `type:`/`class:`/… filter syntax, which narrows data only. */
function hasFilterToken(query: string): boolean {
    return /\b(type|class|year|track|mode|area):\S/i.test(query);
}

/** The commands a query names, at most a handful of each kind; none for an empty or filtered query. */
export function matchPaletteCommands(query: string, commands: PaletteCommand[]): PaletteCommand[] {
    if (!query.trim() || hasFilterToken(query)) return [];
    const matched = commands.filter((c) => matchesSearch(query, c.label));
    return [
        ...matched.filter((c) => c.kind === 'action').slice(0, MAX_PER_KIND),
        ...matched.filter((c) => c.kind === 'page').slice(0, MAX_PER_KIND),
    ];
}
