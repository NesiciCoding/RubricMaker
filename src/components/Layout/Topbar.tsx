import { ReactNode, useEffect, useRef, useState } from 'react';
import { Moon, Sun, Menu, Search, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useClasses, useSettings } from '../../context/AppContext';
import { useMobileMenu } from '../../context/MobileMenuContext';
import NotificationBell from './NotificationBell';
import GlobalSearch from '../Search/GlobalSearch';
import SegmentedToggle from '../ui/SegmentedToggle';
import { useRosterScope } from '../../hooks/useRosterScope';
import { usePendingSync, retryPendingSync } from '../../hooks/usePendingSync';
import { useToast } from '../../hooks/useToast';

interface TopbarProps {
    title: string;
    actions?: ReactNode;
    /** Show the active-class selector. Only pages that scope their content by settings.activeClassId pass this (#661). */
    classSelector?: boolean;
}

function isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    /* v8 ignore next -- keyboard events always carry a target */
    if (!el) return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

export default function Topbar({ title, actions, classSelector = false }: TopbarProps) {
    const { classes = [] } = useClasses();

    const { settings, updateSettings } = useSettings();
    const { scope, canSwitchScope } = useRosterScope();

    const { t, i18n } = useTranslation();
    const { open: openMobileMenu } = useMobileMenu();
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchOrigin, setSearchOrigin] = useState<{ x: number; y: number } | undefined>();
    const searchBtnRef = useRef<HTMLButtonElement>(null);
    const pendingSync = usePendingSync();
    const { showToast } = useToast();
    const [retrying, setRetrying] = useState(false);

    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !isTypingTarget(e.target)) {
                e.preventDefault();
                setSearchOrigin(buttonCenter(searchBtnRef.current));
                setSearchOpen(true);
            }
        }
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    function buttonCenter(el: HTMLElement | null): { x: number; y: number } | undefined {
        /* v8 ignore next -- the search button is always mounted when this runs */
        if (!el) return undefined;
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }

    async function handleRetry() {
        if (retrying) return;
        if (!navigator.onLine) {
            showToast(t('pendingSync.retry_offline'), 'warning');
            return;
        }
        setRetrying(true);
        try {
            const remaining = await retryPendingSync();
            if (remaining === 0) showToast(t('pendingSync.retry_success'), 'success');
            else showToast(t('pendingSync.retry_remaining', { count: remaining }), 'warning');
        } catch {
            showToast(t('toast.sync_error'), 'error');
        } finally {
            setRetrying(false);
        }
    }

    const pendingDetail = [
        pendingSync.oldestQueuedAt
            ? t('pendingSync.pending_since', {
                  time: new Date(pendingSync.oldestQueuedAt).toLocaleTimeString(i18n.language, {
                      hour: '2-digit',
                      minute: '2-digit',
                  }),
              })
            : null,
        pendingSync.lastError ? t('pendingSync.last_error', { error: pendingSync.lastError }) : null,
    ]
        .filter(Boolean)
        .join('\n');

    return (
        <header className="topbar">
            <button
                className="btn btn-ghost btn-icon topbar-menu-btn"
                onClick={openMobileMenu}
                aria-label={t('a11y.open_nav')}
            >
                <Menu size={20} aria-hidden="true" />
            </button>
            <h1 className="topbar-title">{title}</h1>
            {classSelector && classes.length > 0 && (
                <select
                    className="topbar-class-select"
                    aria-label={t('search.active_class_label')}
                    title={classes.find((c) => c.id === settings.activeClassId)?.name ?? t('search.all_classes')}
                    value={settings.activeClassId ?? ''}
                    onChange={(e) => updateSettings({ activeClassId: e.target.value || undefined })}
                    style={{ maxWidth: 160, textOverflow: 'ellipsis', overflow: 'hidden' }}
                >
                    <option value="">{t('search.all_classes')}</option>
                    {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                            {c.name}
                        </option>
                    ))}
                </select>
            )}
            {canSwitchScope && (
                <SegmentedToggle
                    size="sm"
                    minTargetHeight={24}
                    ariaLabel={t('scope.label')}
                    value={scope}
                    onChange={(next) => updateSettings({ rosterScope: next })}
                    options={[
                        { value: 'mine', label: t('scope.mine') },
                        { value: 'school', label: t('scope.school') },
                    ]}
                />
            )}
            {actions && <div className="topbar-actions">{actions}</div>}
            <div className="topbar-global">
                <button
                    ref={searchBtnRef}
                    className="btn btn-ghost btn-icon"
                    onClick={() => {
                        setSearchOrigin(buttonCenter(searchBtnRef.current));
                        setSearchOpen(true);
                    }}
                    title={t('search.open_search')}
                    aria-label={t('search.open_search')}
                >
                    <Search size={18} />
                </button>
                {pendingSync.count > 0 && (
                    <div
                        className="topbar-pending-sync"
                        role="status"
                        title={pendingDetail || undefined}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            padding: '0.125rem 0.375rem',
                            borderRadius: '999px',
                            border: '1px solid var(--yellow)',
                            background: 'color-mix(in srgb, var(--yellow) 14%, var(--bg-elevated))',
                            color: 'var(--text)',
                            fontSize: '0.75rem',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        <RefreshCw size={14} aria-hidden="true" />
                        <span>{t('pendingSync.pending_count', { count: pendingSync.count })}</span>
                        <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={handleRetry}
                            disabled={retrying}
                            style={{ padding: '0 0.375rem', minHeight: 24, fontSize: '0.75rem' }}
                        >
                            {retrying ? t('pendingSync.retrying') : t('pendingSync.retry_now')}
                        </button>
                    </div>
                )}
                <NotificationBell />
                <button
                    className="btn btn-ghost btn-icon"
                    onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
                    title={t('common.toggle_theme')}
                    aria-label={t('common.toggle_theme')}
                >
                    {settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                </button>
            </div>
            {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} growFrom={searchOrigin} />}
        </header>
    );
}
