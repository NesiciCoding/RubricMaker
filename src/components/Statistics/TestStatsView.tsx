import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { ClipboardList } from 'lucide-react';
import type { Test } from '../../types';
import type { TestStatistics, TestStatsQuestion } from '../../utils/testStatistics';
import { formatShortDate } from '../../utils/dateInput';
import { EmptyState } from '../ui/EmptyState';
import ChartDataTable from './ChartDataTable';
import CriterionHeatmap from './CriterionHeatmap';
import ScoreHistogram from './ScoreHistogram';

interface Props {
    test: Test;
    data: TestStatistics;
    /** Students in scope (the selected class, or everyone), for the completion banner. */
    enrolledCount: number;
    show: (sectionId: string) => boolean;
    distributionMode: 'letter' | 'percentage';
    onDistributionModeChange: (mode: 'letter' | 'percentage') => void;
}

const TOOLTIP_STYLE = { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8 };

/** The By Test view of the Statistics page: one test's results laid out like the By Rubric view. */
export default function TestStatsView({
    test,
    data,
    enrolledCount,
    show,
    distributionMode,
    onDistributionModeChange,
}: Props) {
    const { t, i18n } = useTranslation();
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const { rows, stats, questions, absentCount } = data;
    const heatmapRows = rows.filter((r) => Object.keys(r.questionScores).length > 0);

    // Score-only tests are typed into the score sheet per part, so the part name is the useful label.
    const questionLabel = (q: TestStatsQuestion) =>
        test.scoreOnly && q.prompt ? q.prompt : t('statistics.tests.question_short', { number: q.number });
    const questionChartData = questions.map((q) => ({ name: questionLabel(q), avg: q.average, n: q.sampleSize }));

    if (rows.length === 0) {
        return (
            <>
                {absentCount > 0 && <AbsentCard count={absentCount} />}
                <EmptyState icon={ClipboardList} description={t('statistics.tests.no_results')} />
            </>
        );
    }

    /* v8 ignore next -- rows can only be non-empty when students are in scope */
    const completionPct = enrolledCount > 0 ? Math.round((rows.length / enrolledCount) * 100) : 0;

    return (
        <>
            {show('testSummaryCards') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
                    <div
                        className="card"
                        style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 16 }}
                    >
                        <div style={{ flex: 1 }}>
                            <div
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    fontSize: '0.8rem',
                                    color: 'var(--text-muted)',
                                    marginBottom: 4,
                                }}
                            >
                                <span>{t('statistics.tests.stat_students_scored')}</span>
                                <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                                    {rows.length} / {enrolledCount}
                                </span>
                            </div>
                            <div
                                style={{
                                    height: 6,
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 3,
                                    overflow: 'hidden',
                                }}
                            >
                                <div
                                    style={{
                                        width: `${Math.min(100, completionPct)}%`,
                                        height: '100%',
                                        background: 'var(--accent)',
                                        borderRadius: 3,
                                        transition: 'width 0.4s ease',
                                    }}
                                />
                            </div>
                        </div>
                        <span
                            style={{
                                fontSize: '1.1rem',
                                fontWeight: 700,
                                color: 'var(--accent-text)',
                                minWidth: 42,
                                textAlign: 'right',
                            }}
                        >
                            {completionPct}%
                        </span>
                    </div>
                    <div className="grid-4">
                        {[
                            { label: t('statistics.stat_average'), value: stats.average, color: 'var(--green-text)' },
                            { label: t('statistics.stat_median'), value: stats.median, color: 'var(--purple-text)' },
                            {
                                label: t('statistics.stat_highest'),
                                value: stats.highest,
                                color: 'var(--teal-text, #0c6e64)',
                            },
                            { label: t('statistics.stat_lowest'), value: stats.lowest, color: 'var(--yellow-text)' },
                        ].map(({ label, value, color }) => (
                            <div
                                key={label}
                                className="card"
                                style={{ borderTop: `3px solid ${color}`, padding: '10px 14px' }}
                            >
                                <div style={{ fontSize: '1.35rem', fontWeight: 700, color }}>{value.toFixed(1)}%</div>
                                <div className="text-muted text-sm" style={{ marginTop: 2 }}>
                                    {label}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {absentCount > 0 && <AbsentCard count={absentCount} />}

            <div
                className={show('testGradeDistribution') && show('testQuestionChart') ? 'grid-2' : undefined}
                style={{ display: 'grid', gap: 20, marginBottom: 20 }}
            >
                {show('testGradeDistribution') && (
                    <div className="card">
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 16,
                            }}
                        >
                            <h2 className="card-heading" style={{ margin: 0 }}>
                                {t('statistics.grade_distribution')}
                            </h2>
                            <div
                                style={{
                                    display: 'flex',
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 8,
                                    padding: 4,
                                }}
                            >
                                <button
                                    className={`btn btn-sm ${distributionMode === 'letter' ? 'btn-primary' : 'btn-ghost'}`}
                                    aria-pressed={distributionMode === 'letter'}
                                    onClick={() => onDistributionModeChange('letter')}
                                >
                                    {t('statistics.distribution_letter')}
                                </button>
                                <button
                                    className={`btn btn-sm ${distributionMode === 'percentage' ? 'btn-primary' : 'btn-ghost'}`}
                                    aria-pressed={distributionMode === 'percentage'}
                                    onClick={() => onDistributionModeChange('percentage')}
                                >
                                    {t('statistics.distribution_percentage')}
                                </button>
                            </div>
                        </div>
                        {distributionMode === 'letter' ? (
                            stats.distribution.length === 0 ? (
                                <EmptyState
                                    style={{ height: 280 }}
                                    description={t('statistics.tests.no_grade_scale')}
                                />
                            ) : (
                                <>
                                    <ResponsiveContainer width="100%" height={280}>
                                        <BarChart
                                            data={stats.distribution}
                                            margin={{ top: 4, right: 8, bottom: 0, left: -16 }}
                                        >
                                            <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                                            <YAxis
                                                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                                                allowDecimals={false}
                                                domain={[0, (max: number) => Math.max(max + 1, 3)]}
                                            />
                                            <Tooltip
                                                contentStyle={TOOLTIP_STYLE}
                                                labelStyle={{ color: 'var(--text)', fontWeight: 600 }}
                                                itemStyle={{ color: 'var(--text-muted)' }}
                                                /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                                formatter={(v: unknown) => [
                                                    typeof v === 'number' ? v : 0,
                                                    t('statistics.students'),
                                                ]}
                                            />
                                            <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={60}>
                                                {stats.distribution.map((entry, i) => (
                                                    <Cell key={i} fill={entry.color} />
                                                ))}
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                    <ChartDataTable
                                        caption={t('statistics.grade_distribution')}
                                        columns={[t('statistics.table_grade'), t('statistics.students')]}
                                        rows={stats.distribution.map((d) => [d.label, d.count])}
                                    />
                                </>
                            )
                        ) : (
                            <ScoreHistogram scores={rows.map((r) => r.percentage)} />
                        )}
                    </div>
                )}

                {show('testQuestionChart') && (
                    <div className="card">
                        <h2 className="card-heading" style={{ marginTop: 0, marginBottom: 16 }}>
                            {t('statistics.tests.question_avg')}
                        </h2>
                        {questionChartData.length === 0 ? (
                            <EmptyState style={{ height: 280 }} description={t('statistics.no_data')} />
                        ) : (
                            <>
                                <ResponsiveContainer width="100%" height={Math.max(280, questionChartData.length * 26)}>
                                    <BarChart
                                        data={questionChartData}
                                        layout="vertical"
                                        margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
                                    >
                                        <XAxis
                                            type="number"
                                            domain={[0, 100]}
                                            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                                        />
                                        <YAxis
                                            type="category"
                                            dataKey="name"
                                            width={100}
                                            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                                        />
                                        <Tooltip
                                            /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                            formatter={(v: unknown) => (v != null ? `${v}%` : '')}
                                            contentStyle={TOOLTIP_STYLE}
                                        />
                                        <Bar dataKey="avg" fill="var(--accent)" radius={[0, 4, 4, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                                <ChartDataTable
                                    caption={t('statistics.tests.question_avg')}
                                    columns={[t('statistics.tests.chart_table_question'), t('statistics.stat_average')]}
                                    rows={questionChartData.map((q) => [q.name, `${q.avg}%`])}
                                />
                            </>
                        )}
                    </div>
                )}
            </div>

            {show('testHeatmap') && heatmapRows.length > 0 && (
                <div className="card">
                    <h2 className="card-heading" style={{ marginBottom: 4 }}>
                        {t('statistics.tests.heatmap')}
                    </h2>
                    <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                        {t('statistics.tests.heatmap_subtitle')}
                    </p>
                    <CriterionHeatmap
                        students={heatmapRows.map((r) => ({ id: r.student.id, name: r.student.name }))}
                        criteria={questions.map((q) => ({ id: q.id, title: questionLabel(q) }))}
                        scores={Object.fromEntries(heatmapRows.map((r) => [r.student.id, r.questionScores]))}
                        expandedId={expandedId}
                        onToggleExpand={(id) => setExpandedId((cur) => (cur === id ? null : id))}
                        renderDetail={(studentId) => {
                            const row = heatmapRows.find((r) => r.student.id === studentId);
                            /* v8 ignore next -- the expanded row always exists in rows */
                            if (!row) return null;
                            return (
                                <div
                                    style={{
                                        display: 'flex',
                                        gap: 20,
                                        flexWrap: 'wrap',
                                        alignItems: 'center',
                                        fontSize: '0.82rem',
                                        background: 'var(--bg-elevated)',
                                        borderRadius: 6,
                                        padding: '8px 12px',
                                    }}
                                >
                                    <span>
                                        {t('statistics.table_score')}: <strong>{row.percentage.toFixed(1)}%</strong>
                                    </span>
                                    <span>
                                        {t('statistics.tests.table_points')}:{' '}
                                        <strong>
                                            {row.totalPoints}/{row.maxPoints}
                                        </strong>
                                    </span>
                                    <span>
                                        {t('statistics.table_grade')}:{' '}
                                        <strong style={{ color: row.gradeColor }}>{row.letterGrade}</strong>
                                    </span>
                                    <span>
                                        {t('statistics.tests.table_date')}:{' '}
                                        <strong>{formatShortDate(row.date, i18n.language)}</strong>
                                    </span>
                                    <Link
                                        to={`/tests/${test.id}/results/${row.studentTest.id}`}
                                        className="no-print"
                                        style={{ color: 'var(--accent-text)' }}
                                    >
                                        {t('statistics.tests.open_result')}
                                    </Link>
                                </div>
                            );
                        }}
                    />
                </div>
            )}
        </>
    );
}

function AbsentCard({ count }: { count: number }) {
    const { t } = useTranslation();
    return (
        <div
            className="card"
            style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 16, padding: '12px 20px' }}
        >
            <span style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--red, #ef4444)' }}>{count}</span>
            <span className="text-muted text-sm">{t('statistics.tests.absent')}</span>
        </div>
    );
}
