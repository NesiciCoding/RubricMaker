import React, { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Settings, Layers, Shield, X, HelpCircle, Compass, LogOut, CloudOff, Lock } from 'lucide-react';
import { NAV_DOMAINS } from '../../data/navItems';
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
    cloudOnly?: boolean;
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

    const badges: Record<string, Pick<SubItem, 'badge' | 'badgeLabelKey'>> = {
        '/moderation': { badge: moderationPendingCount > 0 ? moderationPendingCount : undefined },
        '/notifications': {
            badge: notificationCount > 0 ? notificationCount : undefined,
            badgeLabelKey: 'sidebar.notifications_badge',
        },
    };
    const domains: Domain[] = NAV_DOMAINS.map((d) => ({
        key: d.key,
        icon: d.icon,
        label: t(d.labelKey),
        matchPrefixes: d.matchPrefixes,
        items: d.items.map((item) => ({
            to: item.to,
            icon: item.icon,
            label: t(item.labelKey),
            end: item.end,
            cloudOnly: item.cloudOnly,
            ...badges[item.to],
        })),
    }));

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

    const localMode = isLocalMode();
    const renderNavLink = ({ to, icon: Icon, label, end, badge, badgeLabelKey, cloudOnly }: SubItem) => (
        <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            data-tour={to}
        >
            <Icon size={16} aria-hidden="true" />
            {label}
            {cloudOnly && localMode && (
                <span
                    title={t('sidebar.cloud_only')}
                    style={{ marginLeft: 'auto', display: 'inline-flex', color: 'var(--text-muted)', flexShrink: 0 }}
                >
                    <CloudOff size={13} aria-hidden="true" />
                    <span className="sr-only">{t('sidebar.cloud_only')}</span>
                </span>
            )}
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
                            <Lock size={16} aria-hidden="true" />
                            {t('navigation.privacy')}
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
