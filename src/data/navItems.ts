import type React from 'react';
import {
    LayoutDashboard,
    BookOpen,
    Users,
    Download,
    BarChart3,
    Layers,
    GraduationCap,
    ClipboardCheck,
    PenLine,
    Store,
    UserCheck,
    Folder,
    Mail,
    Newspaper,
    Library,
    ListChecks,
} from 'lucide-react';

export interface NavItem {
    to: string;
    icon: React.ElementType;
    labelKey: string;
    end?: boolean;
    /** Needs the Supabase backend; the sidebar marks it while the app runs in local mode. */
    cloudOnly?: boolean;
    /** Other pathname prefixes that belong to this item, e.g. a sibling list shown as one of its tabs. */
    activePrefixes?: string[];
}

export interface NavDomain {
    key: string;
    icon: React.ElementType;
    labelKey: string;
    /** Pathname prefixes that activate this domain (besides its own sub-items). */
    matchPrefixes: string[];
    items: NavItem[];
}

/**
 * The sidebar's domains and items. The command palette lists the same items as pages, so a page
 * added here is findable by name everywhere (#1508).
 */
export const NAV_DOMAINS: NavDomain[] = [
    {
        key: 'overview',
        icon: LayoutDashboard,
        labelKey: 'navigation.dashboard',
        matchPrefixes: ['/'],
        items: [{ to: '/', icon: LayoutDashboard, labelKey: 'navigation.dashboard', end: true }],
    },
    {
        key: 'assessments',
        icon: BookOpen,
        labelKey: 'sidebar.domain_assessments',
        matchPrefixes: [
            '/rubrics',
            '/tests',
            '/essays',
            '/live',
            '/flashcards',
            '/news-flashes',
            '/marketplace',
            '/moderation',
            '/to-grade',
        ],
        items: [
            { to: '/to-grade', icon: ListChecks, labelKey: 'navigation.to_grade' },
            { to: '/rubrics', icon: BookOpen, labelKey: 'navigation.rubrics' },
            { to: '/tests', icon: ClipboardCheck, labelKey: 'navigation.tests' },
            { to: '/essays', icon: PenLine, labelKey: 'navigation.writing', activePrefixes: ['/live'] },
            { to: '/flashcards', icon: Layers, labelKey: 'navigation.flashcards' },
            { to: '/news-flashes', icon: Newspaper, labelKey: 'navigation.news_flashes' },
            { to: '/marketplace', icon: Store, labelKey: 'navigation.marketplace', cloudOnly: true },
            { to: '/moderation', icon: UserCheck, labelKey: 'navigation.moderation' },
        ],
    },
    {
        key: 'students',
        icon: Users,
        labelKey: 'sidebar.domain_students',
        matchPrefixes: ['/students', '/progress', '/messages'],
        items: [
            { to: '/students', icon: Users, labelKey: 'navigation.students' },
            { to: '/progress', icon: GraduationCap, labelKey: 'navigation.progress' },
            { to: '/messages', icon: Mail, labelKey: 'navigation.messages' },
        ],
    },
    {
        key: 'insights',
        icon: BarChart3,
        labelKey: 'sidebar.domain_insights',
        matchPrefixes: ['/statistics', '/export'],
        items: [
            { to: '/statistics', icon: BarChart3, labelKey: 'navigation.statistics' },
            { to: '/export', icon: Download, labelKey: 'navigation.export' },
        ],
    },
    {
        key: 'library',
        icon: Folder,
        labelKey: 'sidebar.domain_library',
        matchPrefixes: ['/library'],
        items: [{ to: '/library', icon: Library, labelKey: 'navigation.library' }],
    },
];
