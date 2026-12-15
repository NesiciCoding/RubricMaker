import React, { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
    LayoutDashboard,
    BookOpen,
    Users,
    FileText,
    Settings,
    Download,
    MessageSquare,
    BarChart3,
    Layers,
    Shield,
    X,
    GraduationCap,
    HelpCircle,
    Compass,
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
    LogOut,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStoreSelector } from '../../context/useStore';
import { DEFAULT_MODERATION_THRESHOLD_PERCENT, getModerationQueue } from '../../utils/coGradingModerationQueue';
import { useNotificationFeed } from '../../hooks/useNotificationFeed';
import { usePageTourRegistry } from '../../context/TourContext';
import { usePlatform } from '../../context/AppContext';
import { isLocalMode } from '../../store/storage';
import { canOpenAdmin } from '../../utils/userRole';
import { docsHref, docsSectionForPath } from '../../data/docsSections';

interface SidebarProps {
    mobileOpen?: boolean;
    onMobileClose?: () => void;
}

interface SubItem {
    to: string;
    icon: React.ElementType;
    label: string;
    end?: boolean;
    badge?: number;
    badgeLabelKey?: string;
}

interface Domain {
    key: string;
    icon: React.ElementType;
    label: string;
    /** Pathname prefixes that activate this domain (besides its own sub-items). */
    matchPrefixes: string[];
    items: SubItem[];
}

export default function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
    const { t } = useTranslation();
    const { hasPageTour, startPageTour } = usePageTourRegistry();
    const { signOutFromDatabase } = usePlatform();
    const {
        students: allStudents,
        studentRubrics: allStudentRubrics,
        rubrics,
        peerReviews,
        userRole,
    } = useStoreSelector((s) => ({
        students: s.students,
        studentRubrics: s.studentRubrics,
        rubrics: s.rubrics,
        peerReviews: s.peerReviews,
        userRole: s.settings.userRole,
    }));

    const isAdmin = canOpenAdmin(userRole, isLocalMode());
    const location = useLocation();

    // Same active-filtering the roster domain hooks applied: soft-deleted (archived)
    // students and soft-deleted student rubrics must not count toward pending work.
    const students = React.useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = React.useMemo(() => allStudentRubrics.filter((sr) => !sr.deletedAt), [allStudentRubrics]);

    // Same default threshold as ModerationQueuePage's own initial state; colleagueIds is
    // left undefined here (falls back to the "not a known student id" heuristic) since
    // fetching the school directory is async and page-specific — good enough for a count.
    const moderationPendingCount = React.useMemo(
        () =>
            getModerationQueue(rubrics, studentRubrics, peerReviews, students, DEFAULT_MODERATION_THRESHOLD_PERCENT)
                .length,
        [rubrics, studentRubrics, peerReviews, students]
    );

    // Deliberately a separate computation from useNotificationFeed's own (dismissal-
    // filtered) moderationItems count above: a teacher snoozing a moderation notification
    // shouldn't make this page's own queue-depth badge under-report real pending work.
    const { count: notificationCount } = useNotificationFeed();

    // Auto-close mobile drawer on navigation
    useEffect(() => {
        if (mobileOpen && onMobileClose) {
            onMobileClose();
        }
        // We intentionally only depend on location — not mobileOpen/onMobileClose
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location]);

    const domains: Domain[] = [
        {
            key: 'overview',
            icon: LayoutDashboard,
            label: t('sidebar.domain_overview'),
            matchPrefixes: ['/', '/activity-dashboard'],
            items: [
                { to: '/', icon: LayoutDashboard, label: t('navigation.dashboard'), end: true },
                { to: '/activity-dashboard', icon: LayoutGrid, label: t('navigation.activity_dashboard') },
            ],
        },
        {
            key: 'assessments',
            icon: BookOpen,
            label: t('sidebar.domain_assessments'),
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
            ],
            items: [
                { to: '/rubrics', icon: BookOpen, label: t('navigation.rubrics') },
                { to: '/tests', icon: ClipboardCheck, label: t('navigation.tests') },
                { to: '/essays', icon: PenLine, label: t('navigation.essays') },
                { to: '/live', icon: Radio, label: t('navigation.live_writing') },
                { to: '/flashcards', icon: Layers, label: t('navigation.flashcards') },
                { to: '/news-flashes', icon: Newspaper, label: t('navigation.news_flashes') },
                { to: '/marketplace', icon: Store, label: t('navigation.marketplace') },
                {
                    to: '/moderation',
                    icon: UserCheck,
                    label: t('navigation.moderation'),
                    badge: moderationPendingCount > 0 ? moderationPendingCount : undefined,
                },
            ],
        },
        {
            key: 'students',
            icon: Users,
            label: t('sidebar.domain_students'),
            matchPrefixes: ['/students', '/cefr-overview', '/grammar-overview', '/vocabulary', '/messages'],
            items: [
                { to: '/students', icon: Users, label: t('navigation.students') },
                { to: '/cefr-overview', icon: GraduationCap, label: t('navigation.cefr_overview') },
                { to: '/grammar-overview', icon: Languages, label: t('navigation.grammar_overview') },
                { to: '/vocabulary', icon: Languages, label: t('navigation.vocabulary') },
                { to: '/messages', icon: Mail, label: t('navigation.messages') },
            ],
        },
        {
            key: 'insights',
            icon: BarChart3,
            label: t('sidebar.domain_insights'),
            matchPrefixes: ['/statistics', '/export', '/notifications'],
            items: [
                { to: '/statistics', icon: BarChart3, label: t('navigation.statistics') },
                { to: '/export', icon: Download, label: t('navigation.export') },
                {
                    to: '/notifications',
                    icon: Bell,
                    label: t('navigation.notifications'),
                    badge: notificationCount > 0 ? notificationCount : undefined,
                    badgeLabelKey: 'sidebar.notifications_badge',
                },
            ],
        },
        {
            key: 'library',
            icon: Folder,
            label: t('sidebar.domain_library'),
            matchPrefixes: ['/comments', '/attachments', '/question-bank'],
            items: [
                { to: '/comments', icon: MessageSquare, label: t('navigation.comment_bank') },
                { to: '/question-bank', icon: Library, label: t('navigation.question_bank') },
                { to: '/attachments', icon: FileText, label: t('navigation.attachments') },
            ],
        },
    ];

    const matchedDomain = domains.find((d) =>
        d.matchPrefixes.some((p) => (p === '/' ? location.pathname === '/' : location.pathname.startsWith(p)))
    );
    // Footer pages (/settings, /docs, /admin, /privacy) and unmapped dynamic routes match no
    // domain — keep the previously-active domain highlighted instead of jumping to Overview.
    const [lastDomainKey, setLastDomainKey] = React.useState(matchedDomain?.key ?? domains[0].key);
    useEffect(() => {
        if (matchedDomain) setLastDomainKey(matchedDomain.key);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [matchedDomain?.key]);
    /* v8 ignore next -- lastDomainKey is always a valid domain key, so the find never misses */
    const activeDomain = matchedDomain ?? domains.find((d) => d.key === lastDomainKey) ?? domains[0];

    const renderNavLink = ({ to, icon: Icon, label, end, badge, badgeLabelKey }: SubItem) => (
        <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            data-tour={to}
        >
            <Icon size={16} aria-hidden="true" />
            {label}
            {!!badge && (
                // flexShrink 0 keeps the count from being squeezed out of view at the panel edge.
                <span
                    className="badge badge-orange"
                    style={{ marginLeft: 'auto', fontSize: '0.7rem', flexShrink: 0 }}
                    aria-label={t(badgeLabelKey ?? 'sidebar.moderation_pending_badge', { count: badge })}
                >
                    {badge}
                </span>
            )}
        </NavLink>
    );

    return (
        <>
            {/* Mobile backdrop — click to close drawer */}
            <div
                className={`sidebar-backdrop${mobileOpen ? ' visible' : ''}`}
                onClick={onMobileClose}
                aria-hidden="true"
            />
            <aside className={`sidebar${mobileOpen ? ' mobile-open' : ''}`} aria-label={t('sidebar.nav_label')}>
                {/* Icon rail — one button per domain */}
                <nav className="nav-rail" aria-label={t('sidebar.domain_rail_label')}>
                    <div className="nav-rail-logo">
                        <Layers size={18} />
                    </div>
                    {domains.map((d) => (
                        <NavLink
                            key={d.key}
                            to={d.items[0].to}
                            className={`nav-rail-item${d.key === activeDomain.key ? ' active' : ''}`}
                            aria-label={d.label}
                            data-tour={`rail:${d.key}`}
                        >
                            <d.icon size={20} aria-hidden="true" />
                            {d.label}
                        </NavLink>
                    ))}
                </nav>

                {/* Sub-panel — items within the active domain */}
                <div className="nav-sub-panel">
                    <div
                        className="nav-sub-panel-header"
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                    >
                        {activeDomain.label}
                        <button
                            className="btn btn-ghost btn-icon btn-sm sidebar-close-btn"
                            onClick={onMobileClose}
                            aria-label={t('a11y.close_nav')}
                        >
                            <X size={15} />
                        </button>
                    </div>
                    <nav className="sidebar-nav" aria-label={activeDomain.label}>
                        {activeDomain.items.map(renderNavLink)}
                    </nav>

                    <div className="sidebar-footer">
                        <NavLink
                            to="/settings"
                            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                            data-tour="/settings"
                        >
                            <Settings size={16} aria-hidden="true" />
                            {t('common.settings')}
                        </NavLink>
                        <NavLink
                            to={docsHref(docsSectionForPath(location.pathname))}
                            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                            data-tour="help"
                        >
                            <HelpCircle size={16} aria-hidden="true" />
                            {t('navigation.docs')}
                        </NavLink>
                        {hasPageTour && (
                            <button
                                type="button"
                                className="nav-item"
                                style={{ background: 'none', border: 'none', width: '100%', textAlign: 'start' }}
                                onClick={() => {
                                    onMobileClose?.();
                                    startPageTour();
                                }}
                            >
                                <Compass size={16} aria-hidden="true" />
                                {t('tutorial.page_tour_button')}
                            </button>
                        )}
                        {isAdmin && (
                            <NavLink to="/admin" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                                <Shield size={16} aria-hidden="true" />
                                {t('admin.title')}
                            </NavLink>
                        )}
                        <NavLink to="/privacy" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                            <Shield size={16} aria-hidden="true" />
                            Privacy & AVG
                        </NavLink>
                        {!isLocalMode() && (
                            <button
                                type="button"
                                className="nav-item"
                                style={{ background: 'none', border: 'none', width: '100%', textAlign: 'start' }}
                                onClick={() => {
                                    onMobileClose?.();
                                    void signOutFromDatabase();
                                }}
                            >
                                <LogOut size={16} aria-hidden="true" />
                                {t('admin.sign_out')}
                            </button>
                        )}
                    </div>
                </div>
            </aside>
        </>
    );
}
