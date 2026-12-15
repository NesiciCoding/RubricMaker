import type React from 'react';
import {
    LayoutDashboard,
    BookOpen,
    Users,
    FileText,
    Download,
    MessageSquare,
    BarChart3,
    Layers,
    GraduationCap,
    Languages,
    ClipboardCheck,
    PenLine,
    Radio,
    LayoutGrid,
    Store,
    UserCheck,
    Folder,
    Mail,
    Newspaper,
    Library,
    Bell,
    SpellCheck,
    ListChecks,
} from 'lucide-react';

export interface NavItem {
    to: string;
    icon: React.ElementType;
    labelKey: string;
    end?: boolean;
    /** Needs the Supabase backend; the sidebar marks it while the app runs in local mode. */
    cloudOnly?: boolean;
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
        labelKey: 'sidebar.domain_overview',
        matchPrefixes: ['/', '/activity-dashboard'],
        items: [
            { to: '/', icon: LayoutDashboard, labelKey: 'navigation.dashboard', end: true },
            { to: '/activity-dashboard', icon: LayoutGrid, labelKey: 'navigation.activity_dashboard' },
        ],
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
            '/peer-analytics',
            '/grade-comparative',
            '/speaking',
            '/moderation',
            '/to-grade',
        ],
        items: [
            { to: '/to-grade', icon: ListChecks, labelKey: 'navigation.to_grade' },
            { to: '/rubrics', icon: BookOpen, labelKey: 'navigation.rubrics' },
            { to: '/tests', icon: ClipboardCheck, labelKey: 'navigation.tests' },
            { to: '/essays', icon: PenLine, labelKey: 'navigation.essays' },
            { to: '/live', icon: Radio, labelKey: 'navigation.live_writing', cloudOnly: true },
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
        matchPrefixes: ['/students', '/cefr-overview', '/grammar-overview', '/vocabulary', '/messages'],
        items: [
            { to: '/students', icon: Users, labelKey: 'navigation.students' },
            { to: '/cefr-overview', icon: GraduationCap, labelKey: 'navigation.cefr_overview' },
            { to: '/grammar-overview', icon: SpellCheck, labelKey: 'navigation.grammar_overview' },
            { to: '/vocabulary', icon: Languages, labelKey: 'navigation.vocabulary' },
            { to: '/messages', icon: Mail, labelKey: 'navigation.messages' },
        ],
    },
    {
        key: 'insights',
        icon: BarChart3,
        labelKey: 'sidebar.domain_insights',
        matchPrefixes: ['/statistics', '/export', '/notifications'],
        items: [
            { to: '/statistics', icon: BarChart3, labelKey: 'navigation.statistics' },
            { to: '/export', icon: Download, labelKey: 'navigation.export' },
            { to: '/notifications', icon: Bell, labelKey: 'navigation.notifications' },
        ],
    },
    {
        key: 'library',
        icon: Folder,
        labelKey: 'sidebar.domain_library',
        matchPrefixes: ['/comments', '/attachments', '/question-bank'],
        items: [
            { to: '/comments', icon: MessageSquare, labelKey: 'navigation.comment_bank' },
            { to: '/question-bank', icon: Library, labelKey: 'navigation.question_bank' },
            { to: '/attachments', icon: FileText, labelKey: 'navigation.attachments' },
        ],
    },
];
