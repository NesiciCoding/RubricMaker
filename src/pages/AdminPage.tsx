import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Archive, Clock, Database, HardDriveDownload, School, ScrollText, Settings, Users } from 'lucide-react';
import PageTour from '../components/Tour/PageTour';
import Topbar from '../components/Layout/Topbar';
import UsersTab from '../components/Admin/UsersTab';
import SchoolsTab from '../components/Admin/SchoolsTab';
import DatabaseTab from '../components/Admin/DatabaseTab';
import DataTab from '../components/Admin/DataTab';
import BackupTab from '../components/Admin/BackupTab';
import RetentionTab from '../components/Admin/RetentionTab';
import AuditTab from '../components/Admin/AuditTab';
import ArchiveTab from '../components/Admin/ArchiveTab';
import { usePageTourState } from '../hooks/usePageTourState';
import { useTabParam } from '../hooks/useTabParam';
import { ADMIN_TABS, type AdminTab } from '../utils/adminTabs';

export { UsersTab, SchoolsTab, DataTab, RetentionTab, ArchiveTab };

type Tab = AdminTab;

export default function AdminPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('admin');
    const [tab, setTab] = useTabParam(ADMIN_TABS, 'users');

    const tabs: { id: Tab; label: string; Icon: React.ElementType }[] = [
        { id: 'users', label: t('admin.tab_users'), Icon: Users },
        { id: 'schools', label: t('admin.tab_schools'), Icon: School },
        { id: 'database', label: t('admin.tab_database'), Icon: Database },
        { id: 'data', label: t('admin.tab_data'), Icon: Clock },
        { id: 'backup', label: t('admin.tab_backup'), Icon: HardDriveDownload },
        { id: 'retention', label: t('admin.tab_retention'), Icon: Clock },
        { id: 'audit', label: t('admin.tab_audit'), Icon: ScrollText },
        { id: 'archive', label: t('admin.tab_archive'), Icon: Archive },
    ];

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('admin.title')}
                actions={
                    <div style={{ display: 'flex', gap: 8 }}>
                        <Link
                            to="/settings?tab=administration"
                            data-tour="admin-settings-link"
                            className="btn btn-secondary btn-sm"
                        >
                            <Settings size={15} aria-hidden="true" /> {t('admin.open_settings')}
                        </Link>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                    </div>
                }
            />

            <div className="page-content fade-in">
                <div
                    data-tour="admin-tabs"
                    style={{
                        display: 'flex',
                        gap: 4,
                        marginBottom: 24,
                        borderBottom: '1px solid var(--border)',
                        paddingBottom: 0,
                        flexWrap: 'wrap',
                    }}
                >
                    {tabs.map(({ id, label, Icon }) => (
                        <button
                            key={id}
                            onClick={() => setTab(id)}
                            style={{
                                background: 'none',
                                border: 'none',
                                borderBottom: tab === id ? '2px solid var(--accent)' : '2px solid transparent',
                                padding: '8px 16px',
                                cursor: 'pointer',
                                fontWeight: tab === id ? 600 : 400,
                                color: tab === id ? 'var(--accent-text)' : 'var(--text-muted)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.9rem',
                                transition: 'color 0.15s',
                            }}
                        >
                            <Icon size={15} />
                            {label}
                        </button>
                    ))}
                </div>

                <div data-tour="admin-content">
                    {tab === 'users' && <UsersTab />}
                    {tab === 'schools' && <SchoolsTab />}
                    {tab === 'database' && <DatabaseTab />}
                    {tab === 'data' && <DataTab />}
                    {tab === 'backup' && <BackupTab />}
                    {tab === 'retention' && <RetentionTab />}
                    {tab === 'audit' && <AuditTab />}
                    {tab === 'archive' && <ArchiveTab />}
                </div>
            </div>
        </>
    );
}
