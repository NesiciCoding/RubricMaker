import React, { useState } from 'react';
import {
    BookOpen,
    FileText,
    BarChart3,
    GraduationCap,
    Database,
    Map,
    CheckCircle,
    PenLine,
    LayoutDashboard,
    ArrowRight,
    Radio,
} from 'lucide-react';
import Topbar from '../components/Layout/Topbar';
import { useTabParam } from '../hooks/useTabParam';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import RouteMapTab from '../components/Docs/RouteMapTab';
import GettingStartedTab from '../components/Docs/GettingStartedTab';
import RubricsTab from '../components/Docs/RubricsTab';
import GradingTab from '../components/Docs/GradingTab';
import CefrTab from '../components/Docs/CefrTab';
import EssaysTab from '../components/Docs/EssaysTab';
import LiveWritingTab from '../components/Docs/LiveWritingTab';
import AnalyticsTab from '../components/Docs/AnalyticsTab';
import DataTab from '../components/Docs/DataTab';

// ── Types ──────────────────────────────────────────────────────────────────────

const TAB_IDS = [
    'route-map',
    'getting-started',
    'rubrics',
    'grading',
    'cefr',
    'essays',
    'live-writing',
    'analytics',
    'data',
] as const;
type TabId = (typeof TAB_IDS)[number];

// ── Docs sections ──────────────────────────────────────────────────────────────

function getDocsTabs(t: TFunction): { id: TabId; label: string; icon: React.ElementType }[] {
    return [
        { id: 'route-map', label: t('docs.tab_route_map'), icon: Map },
        { id: 'getting-started', label: t('docs.tab_getting_started'), icon: CheckCircle },
        { id: 'rubrics', label: t('docs.tab_rubrics'), icon: BookOpen },
        { id: 'grading', label: t('docs.tab_grading'), icon: PenLine },
        { id: 'cefr', label: t('docs.tab_cefr'), icon: GraduationCap },
        { id: 'essays', label: t('docs.tab_essays'), icon: FileText },
        { id: 'live-writing', label: t('docs.tab_live_writing'), icon: Radio },
        { id: 'analytics', label: t('docs.tab_analytics'), icon: BarChart3 },
        { id: 'data', label: t('docs.tab_data'), icon: Database },
    ];
}

const TAB_CONTENT: Record<TabId, React.ReactNode> = {
    'route-map': <RouteMapTab />,
    'getting-started': <GettingStartedTab />,
    rubrics: <RubricsTab />,
    grading: <GradingTab />,
    cefr: <CefrTab />,
    essays: <EssaysTab />,
    'live-writing': <LiveWritingTab />,
    analytics: <AnalyticsTab />,
    data: <DataTab />,
};

// ── Main page ──────────────────────────────────────────────────────────────────

export default function DocsPage() {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useTabParam(TAB_IDS, 'getting-started');
    const [filter, setFilter] = useState('');
    const tabs = getDocsTabs(t);
    const q = filter.trim().toLowerCase();
    const visibleTabs = q ? tabs.filter((tab) => tab.label.toLowerCase().includes(q)) : tabs;

    return (
        <>
            <Topbar title={t('navigation.docs')} />
            <div className="page-content fade-in">
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: '200px 1fr',
                        gap: 24,
                        alignItems: 'start',
                    }}
                >
                    {/* ── Left nav ── */}
                    <nav
                        aria-label={t('docs.sections_nav_label')}
                        className="focus-inset"
                        style={{
                            position: 'sticky',
                            top: 16,
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border)',
                            borderRadius: 12,
                            overflow: 'hidden',
                        }}
                    >
                        <div
                            style={{
                                padding: '12px 14px',
                                borderBottom: '1px solid var(--border)',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                color: 'var(--text-dim)',
                                textTransform: 'uppercase',
                                letterSpacing: '0.06em',
                            }}
                        >
                            {t('docs.section_title')}
                        </div>
                        <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                            <input
                                type="search"
                                value={filter}
                                onChange={(e) => setFilter(e.target.value)}
                                placeholder={t('docs.filter_placeholder', { defaultValue: 'Filter sections…' })}
                                aria-label={t('docs.filter_label', { defaultValue: 'Filter documentation sections' })}
                                style={{
                                    width: '100%',
                                    boxSizing: 'border-box',
                                    padding: '7px 10px',
                                    borderRadius: 8,
                                    border: '1px solid var(--border)',
                                    background: 'var(--bg, transparent)',
                                    color: 'var(--text)',
                                    fontSize: '0.82rem',
                                }}
                            />
                        </div>
                        {visibleTabs.length === 0 && (
                            <div style={{ padding: '12px 14px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                {t('docs.filter_empty', { defaultValue: 'No sections match.' })}
                            </div>
                        )}
                        {visibleTabs.map(({ id, label, icon: Icon }) => (
                            <button
                                key={id}
                                onClick={() => setActiveTab(id)}
                                aria-current={activeTab === id ? 'true' : undefined}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    width: '100%',
                                    minHeight: 44,
                                    padding: '9px 14px',
                                    background: activeTab === id ? 'var(--accent-soft)' : 'transparent',
                                    color: activeTab === id ? 'var(--accent-text)' : 'var(--text-muted)',
                                    border: 'none',
                                    borderLeft: `3px solid ${activeTab === id ? 'var(--accent)' : 'transparent'}`,
                                    cursor: 'pointer',
                                    fontSize: '0.85rem',
                                    fontWeight: activeTab === id ? 600 : 400,
                                    textAlign: 'left',
                                    transition: 'all 0.15s',
                                }}
                            >
                                <Icon size={14} />
                                {label}
                            </button>
                        ))}
                    </nav>

                    {/* ── Content ── */}
                    <div className="card" style={{ minHeight: 600 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
                            <LayoutDashboard size={14} style={{ color: 'var(--text-dim)' }} />
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                                {t('navigation.docs')}
                            </span>
                            <ArrowRight size={12} style={{ color: 'var(--text-dim)' }} />
                            <span style={{ fontSize: '0.78rem', color: 'var(--text)' }}>
                                {tabs.find((tab) => tab.id === activeTab)?.label}
                            </span>
                        </div>
                        {TAB_CONTENT[activeTab]}
                    </div>
                </div>
            </div>
        </>
    );
}
