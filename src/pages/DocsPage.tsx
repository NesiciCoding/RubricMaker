import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import { DEFAULT_DOCS_SECTION, DOCS_SECTION_IDS, isDocsSectionId, type DocsSectionId } from '../data/docsSections';
import { countDocsMatches, findDocsMatchRanges, normalizeDocsQuery } from '../utils/docsSearch';

const MATCH_HIGHLIGHT = 'docs-search-match';
const CURRENT_HIGHLIGHT = 'docs-search-current';

function getDocsTabs(t: TFunction): { id: DocsSectionId; label: string; icon: React.ElementType }[] {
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

const TAB_CONTENT: Record<DocsSectionId, React.ReactNode> = {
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

type SectionText = Record<DocsSectionId, string>;

/** Renders every section once, off screen, so search covers the text people actually read in the current language. */
function SectionTextIndexer({ onIndexed }: { onIndexed: (text: SectionText) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const text = {} as SectionText;
        for (const id of DOCS_SECTION_IDS) {
            text[id] = ref.current?.querySelector(`[data-docs-section="${id}"]`)?.textContent ?? '';
        }
        onIndexed(text);
    }, [onIndexed]);
    return (
        <div ref={ref} hidden aria-hidden="true">
            {DOCS_SECTION_IDS.map((id) => (
                <div key={id} data-docs-section={id}>
                    {TAB_CONTENT[id]}
                </div>
            ))}
        </div>
    );
}

function textRanges(root: HTMLElement, query: string): Range[] {
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const [start, end] of findDocsMatchRanges(node.textContent ?? '', query)) {
            const range = document.createRange();
            range.setStart(node, start);
            range.setEnd(node, end);
            ranges.push(range);
        }
    }
    return ranges;
}

function highlightsSupported(): boolean {
    return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';
}

function clearHighlights() {
    if (!highlightsSupported()) return;
    CSS.highlights.delete(MATCH_HIGHLIGHT);
    CSS.highlights.delete(CURRENT_HIGHLIGHT);
}

function showMatch(ranges: Range[], index: number) {
    const current = ranges[index];
    if (!current) return;
    if (highlightsSupported()) {
        CSS.highlights.set(MATCH_HIGHLIGHT, new Highlight(...ranges));
        CSS.highlights.set(CURRENT_HIGHLIGHT, new Highlight(current));
    }
    current.startContainer.parentElement?.scrollIntoView?.({ block: 'center' });
}

export default function DocsPage() {
    const { t, i18n } = useTranslation();
    const [searchParams, setSearchParams] = useSearchParams();
    const requested = searchParams.get('section');
    const activeTab: DocsSectionId = isDocsSectionId(requested) ? requested : DEFAULT_DOCS_SECTION;
    const [filter, setFilter] = useState('');
    const [index, setIndex] = useState<{ key: string; text: SectionText } | null>(null);
    const [matches, setMatches] = useState({ count: 0, cursor: 0 });
    const contentRef = useRef<HTMLDivElement>(null);
    const rangesRef = useRef<Range[]>([]);
    const tabs = useMemo(() => getDocsTabs(t), [t]);
    const query = normalizeDocsQuery(filter);

    // The section names change once a lazily loaded locale arrives, so together with the language they key the index.
    const textKey = `${i18n.language}|${tabs.map((tab) => tab.label).join('|')}`;
    const freshIndex = index?.key === textKey ? index.text : null;
    const needsIndex = query !== '' && freshIndex === null;
    const handleIndexed = useCallback((text: SectionText) => setIndex({ key: textKey, text }), [textKey]);

    const matchCounts = useMemo(() => {
        const counts = {} as Record<DocsSectionId, number>;
        for (const tab of tabs) {
            counts[tab.id] =
                countDocsMatches(tab.label, query) + (freshIndex ? countDocsMatches(freshIndex[tab.id], query) : 0);
        }
        return counts;
    }, [tabs, query, freshIndex]);
    const visibleTabs = query ? tabs.filter((tab) => matchCounts[tab.id] > 0) : tabs;

    const selectTab = (id: DocsSectionId) => {
        setSearchParams(
            (previous) => {
                const next = new URLSearchParams(previous);
                if (id === DEFAULT_DOCS_SECTION) next.delete('section');
                else next.set('section', id);
                return next;
            },
            { replace: true }
        );
    };

    // The ranges point into the rendered section, so they are rebuilt whenever the section or its language changes.
    useEffect(() => {
        const root = contentRef.current;
        rangesRef.current = root && query ? textRanges(root, query) : [];
        const count = rangesRef.current.length;
        setMatches((previous) => (previous.count === count && previous.cursor === 0 ? previous : { count, cursor: 0 }));
        clearHighlights();
        showMatch(rangesRef.current, 0);
    }, [activeTab, query, textKey]);

    useEffect(() => clearHighlights, []);

    const stepMatch = (direction: 1 | -1) => {
        const total = rangesRef.current.length;
        if (total === 0) return;
        const cursor = (matches.cursor + direction + total) % total;
        setMatches({ count: total, cursor });
        showMatch(rangesRef.current, cursor);
    };

    return (
        <>
            <Topbar title={t('navigation.docs')} />
            <div className="page-content fade-in">
                {needsIndex && <SectionTextIndexer onIndexed={handleIndexed} />}
                <div className="docs-layout">
                    <nav aria-label={t('docs.sections_nav_label')} className="focus-inset docs-nav">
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
                                onKeyDown={(e) => {
                                    if (e.key !== 'Enter') return;
                                    e.preventDefault();
                                    stepMatch(e.shiftKey ? -1 : 1);
                                }}
                                placeholder={t('docs.filter_placeholder')}
                                aria-label={t('docs.filter_label')}
                                aria-describedby="docs-search-hint"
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
                            <div
                                id="docs-search-hint"
                                role="status"
                                style={{ marginTop: 6, fontSize: '0.72rem', color: 'var(--text-muted)' }}
                            >
                                {query
                                    ? matches.count > 0
                                        ? t('docs.search_position', {
                                              current: matches.cursor + 1,
                                              total: matches.count,
                                          })
                                        : visibleTabs.length > 0
                                          ? t('docs.search_other_sections')
                                          : ''
                                    : t('docs.search_hint')}
                            </div>
                        </div>
                        {visibleTabs.length === 0 && (
                            <div style={{ padding: '12px 14px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                {t('docs.filter_empty')}
                            </div>
                        )}
                        {visibleTabs.map(({ id, label, icon: Icon }) => (
                            <button
                                key={id}
                                onClick={() => selectTab(id)}
                                aria-current={activeTab === id ? 'true' : undefined}
                                aria-label={
                                    query
                                        ? `${label}, ${t('docs.search_match_count', { count: matchCounts[id] })}`
                                        : undefined
                                }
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
                                <Icon size={14} aria-hidden="true" />
                                <span style={{ flex: 1 }}>{label}</span>
                                {query && (
                                    <span className="badge" aria-hidden="true">
                                        {matchCounts[id]}
                                    </span>
                                )}
                            </button>
                        ))}
                    </nav>

                    <div className="card" style={{ minHeight: 600, minWidth: 0 }}>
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
                        <div ref={contentRef}>{TAB_CONTENT[activeTab]}</div>
                    </div>
                </div>
            </div>
        </>
    );
}
