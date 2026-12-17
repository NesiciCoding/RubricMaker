import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../ui/EmptyState';
import ChartDataTable from './ChartDataTable';
import MultiClassTrendChart from './MultiClassTrendChart';
import type { ClassComparisonResult, Insight, MultiTrendPoint } from '../../utils/classComparisonAggregator';

const CLASS_COMPARE_COLORS = [
    'var(--accent)',
    'var(--purple, #a855f7)',
    'var(--green, #22c55e)',
    'var(--yellow, #eab308)',
];

interface Props {
    compareClassIds: string[];
    comparisonResults: ClassComparisonResult[];
    comparisonCriterionGap: Record<string, string | number>[];
    multiTrendData: MultiTrendPoint[];
    classNamesMap: Record<string, string>;
    show: (id: string) => boolean;
    trendIncludeTests: boolean;
    insights: Insight[];
}

export default function StatisticsCompareView({
    compareClassIds,
    comparisonResults,
    comparisonCriterionGap,
    multiTrendData,
    classNamesMap,
    show,
    trendIncludeTests,
    insights,
}: Props) {
    const { t } = useTranslation();
    const [insightsOpen, setInsightsOpen] = useState(false);

    return (
        <>
            {compareClassIds.length < 2 ? (
                <EmptyState icon={TrendingUp} description={t('statistics.compare.prompt')} />
            ) : comparisonResults.length === 0 && multiTrendData.length < 2 ? (
                <EmptyState icon={TrendingUp} description={t('statistics.compare.no_data')} />
            ) : (
                <>
                    {/* Class average bar chart */}
                    {show('compareAverages') && comparisonResults.length > 0 && (
                        <div className="card" style={{ marginBottom: 20 }}>
                            <h2 style={{ marginBottom: 16 }}>{t('statistics.compare.avg_title')}</h2>
                            <ResponsiveContainer width="100%" height={220}>
                                <BarChart data={comparisonResults} margin={{ top: 4, right: 16, bottom: 0, left: -16 }}>
                                    <XAxis dataKey="className" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                                    <YAxis
                                        domain={[0, 100]}
                                        tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                                        tickFormatter={(v: number) => `${v}%`}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            background: 'var(--bg-card)',
                                            border: '1px solid var(--border)',
                                            borderRadius: 8,
                                        }}
                                        /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                        formatter={(v: unknown) => [`${v}%`, t('statistics.stat_average')]}
                                    />
                                    <Bar dataKey="average" radius={[4, 4, 0, 0]} maxBarSize={80}>
                                        {comparisonResults.map((r, i) => (
                                            <Cell
                                                key={r.classId}
                                                fill={CLASS_COMPARE_COLORS[i % CLASS_COMPARE_COLORS.length]}
                                            />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                            <ChartDataTable
                                caption={t('statistics.compare.avg_title')}
                                columns={[t('statistics.chart_table_class'), t('statistics.stat_average')]}
                                rows={comparisonResults.map((r) => [r.className, `${r.average}%`])}
                            />
                        </div>
                    )}

                    {/* Per-criterion gap */}
                    {show('criterionGap') && comparisonCriterionGap.length > 0 && (
                        <div className="card" style={{ marginBottom: 20 }}>
                            <h2 style={{ marginBottom: 16 }}>{t('statistics.compare.criterion_gap')}</h2>
                            <ResponsiveContainer
                                width="100%"
                                height={Math.max(160, comparisonCriterionGap.length * 36)}
                            >
                                <BarChart
                                    data={comparisonCriterionGap}
                                    layout="vertical"
                                    margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
                                >
                                    <XAxis
                                        type="number"
                                        domain={[0, 100]}
                                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                                        tickFormatter={(v: number) => `${v}%`}
                                    />
                                    <YAxis
                                        type="category"
                                        dataKey="name"
                                        width={120}
                                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            background: 'var(--bg-card)',
                                            border: '1px solid var(--border)',
                                            borderRadius: 8,
                                        }}
                                        /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                        formatter={(v: unknown, name: unknown) => [
                                            `${v}%`,
                                            classNamesMap[String(name)] ?? String(name),
                                        ]}
                                    />
                                    {comparisonResults.map((r, i) => (
                                        <Bar
                                            key={r.classId}
                                            dataKey={r.classId}
                                            name={r.classId}
                                            fill={CLASS_COMPARE_COLORS[i % CLASS_COMPARE_COLORS.length]}
                                            radius={[0, 4, 4, 0]}
                                        />
                                    ))}
                                </BarChart>
                            </ResponsiveContainer>
                            <ChartDataTable
                                caption={t('statistics.compare.criterion_gap')}
                                columns={[
                                    t('statistics.chart_table_criterion'),
                                    ...comparisonResults.map((r) => r.className),
                                ]}
                                rows={comparisonCriterionGap.map((point) => [
                                    String(point.name),
                                    ...comparisonResults.map((r) => `${point[r.classId]}%`),
                                ])}
                            />
                        </div>
                    )}

                    {/* Multi-class trend */}
                    {show('compareTrend') && multiTrendData.length >= 2 && (
                        <div className="card" style={{ marginBottom: 20 }}>
                            <h2 style={{ marginBottom: 6 }}>{t('statistics.compare.trend_title')}</h2>
                            <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                                {t(
                                    trendIncludeTests
                                        ? 'statistics.trend_includes_tests'
                                        : 'statistics.trend_rubrics_only'
                                )}
                            </p>
                            <MultiClassTrendChart
                                data={multiTrendData}
                                classIds={compareClassIds}
                                classNames={classNamesMap}
                            />
                        </div>
                    )}

                    {/* Insights panel */}
                    {show('insights') && insights.length > 0 && (
                        <div className="card" style={{ marginBottom: 20 }}>
                            <button
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    width: '100%',
                                    background: 'none',
                                    border: 'none',
                                    cursor: 'pointer',
                                    padding: 0,
                                    color: 'var(--text)',
                                    fontWeight: 600,
                                    fontSize: '1rem',
                                }}
                                onClick={() => setInsightsOpen((o) => !o)}
                            >
                                <span>
                                    {t('statistics.insights.title')} ({insights.length})
                                </span>
                                {insightsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                            {insightsOpen && (
                                <ul style={{ marginTop: 12, paddingLeft: 20, lineHeight: 1.8 }}>
                                    {insights.map((ins, i) => (
                                        <li key={i} style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                            {t(ins.messageKey, ins.messageParams)}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </>
            )}
        </>
    );
}
