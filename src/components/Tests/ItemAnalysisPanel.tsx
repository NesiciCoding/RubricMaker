import React from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart2 } from 'lucide-react';
import HelpPopover from './HelpPopover';
import ItemPValueChart from './ItemPValueChart';
import { asTextColor, discriminationColor, pValueColor } from './ScoreSheet/qualityColors';
import { calcTestItemAnalysis } from '../../utils/testSummaryAggregator';
import type { Test, StudentTest } from '../../types';

interface Props {
    test: Test;
    studentTests: StudentTest[];
}

export default function ItemAnalysisPanel({ test, studentTests }: Props) {
    const { t } = useTranslation();

    if (studentTests.filter((st) => st.answers.length > 0).length === 0) {
        return (
            <div className="card">
                <h3 style={{ margin: '0 0 8px' }}>
                    <BarChart2 size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                    {t('tests.results.item_analysis_title')}
                </h3>
                <p className="text-muted text-sm">{t('tests.results.adjuster_no_submissions')}</p>
            </div>
        );
    }

    const analysis = calcTestItemAnalysis(studentTests, test);
    const chartData = analysis.map((row, index) => ({
        label: `Q${index + 1}`,
        pValue: row.pValue,
    }));

    return (
        <div className="card">
            <h3 style={{ margin: '0 0 8px' }}>
                <BarChart2 size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                {t('tests.results.item_analysis_title')}
                <HelpPopover title={t('tests.results.item_analysis_title')}>
                    {t('tests.results.item_analysis_help')}
                </HelpPopover>
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 4px' }}>
                {t('tests.results.item_analysis_pvalue_chart_title')}
            </div>
            <ItemPValueChart items={chartData} valueLabel={t('tests.results.item_analysis_pvalue')} />
            <div style={{ overflowX: 'auto', marginTop: 12 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)' }}>
                            <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                {t('tests.results.item_analysis_question')}
                            </th>
                            <th style={{ textAlign: 'right', padding: '6px 8px' }}>
                                {t('tests.results.item_analysis_pvalue')}
                            </th>
                            <th style={{ textAlign: 'right', padding: '6px 8px' }}>
                                {t('tests.results.item_analysis_discrimination')}
                            </th>
                            <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                {t('tests.results.item_analysis_distractor')}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {analysis.map((row, index) => (
                            <React.Fragment key={row.questionId}>
                                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                    <td style={{ padding: '6px 8px' }}>
                                        {t('tests.question_number', { number: index + 1 })}
                                    </td>
                                    <td
                                        style={{
                                            textAlign: 'right',
                                            padding: '6px 8px',
                                            fontWeight: 700,
                                            color: asTextColor(pValueColor(row.pValue)),
                                        }}
                                    >
                                        {row.pValue === null ? '—' : row.pValue.toFixed(2)}
                                    </td>
                                    <td
                                        style={{
                                            textAlign: 'right',
                                            padding: '6px 8px',
                                            fontWeight: 700,
                                            color: asTextColor(discriminationColor(row.discrimination)),
                                        }}
                                    >
                                        {row.discrimination === null
                                            ? t('tests.results.item_analysis_insufficient_data')
                                            : `${row.discrimination >= 0 ? '+' : ''}${row.discrimination.toFixed(2)}`}
                                    </td>
                                    <td style={{ padding: '6px 8px' }}>
                                        {row.topDistractor
                                            ? t('tests.results.item_analysis_distractor_value', {
                                                  text: row.topDistractor.text,
                                                  count: row.topDistractor.count,
                                              })
                                            : '—'}
                                    </td>
                                </tr>
                                {row.paradigmAccuracy &&
                                    (
                                        [
                                            ['columns', 'tests.results.item_analysis_paradigm_columns'],
                                            ['rows', 'tests.results.item_analysis_paradigm_rows'],
                                        ] as const
                                    ).map(([kind, labelKey]) => (
                                        <tr key={kind} style={{ borderBottom: '1px solid var(--border)' }}>
                                            <td colSpan={4} style={{ padding: '2px 8px 8px 24px', fontSize: '0.8rem' }}>
                                                <span className="text-muted">{t(labelKey)}: </span>
                                                {row.paradigmAccuracy![kind].map((part, i) => (
                                                    <span key={i} style={{ marginRight: 12, whiteSpace: 'nowrap' }}>
                                                        {part.label}{' '}
                                                        <strong
                                                            style={{ color: asTextColor(pValueColor(part.accuracy)) }}
                                                        >
                                                            {Math.round(part.accuracy * 100)}%
                                                        </strong>
                                                    </span>
                                                ))}
                                            </td>
                                        </tr>
                                    ))}
                                {row.partAccuracy && (
                                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td colSpan={4} style={{ padding: '2px 8px 8px 24px', fontSize: '0.8rem' }}>
                                            <span className="text-muted">
                                                {t('tests.results.item_analysis_parts')}:{' '}
                                            </span>
                                            {row.partAccuracy.map((part, i) => (
                                                <span key={i} style={{ marginRight: 12, whiteSpace: 'nowrap' }}>
                                                    {part.label}{' '}
                                                    <strong style={{ color: asTextColor(pValueColor(part.accuracy)) }}>
                                                        {Math.round(part.accuracy * 100)}%
                                                    </strong>
                                                </span>
                                            ))}
                                        </td>
                                    </tr>
                                )}
                                {row.twoPartTable && (
                                    <tr data-two-part-table style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td colSpan={4} style={{ padding: '2px 8px 8px 24px', fontSize: '0.8rem' }}>
                                            <span className="text-muted">
                                                {t('tests.results.item_analysis_two_part')}:{' '}
                                            </span>
                                            {(['both', 'aOnly', 'bOnly', 'neither'] as const).map((cell) => (
                                                <span
                                                    key={cell}
                                                    data-two-part-cell={cell}
                                                    style={{ marginRight: 12, whiteSpace: 'nowrap' }}
                                                >
                                                    {t(`tests.results.item_analysis_two_part_${cell}`)}{' '}
                                                    <strong
                                                        style={{
                                                            color:
                                                                cell === 'aOnly' && row.twoPartTable!.aOnly > 0
                                                                    ? 'var(--red-text)'
                                                                    : 'var(--text)',
                                                        }}
                                                    >
                                                        {row.twoPartTable![cell]}
                                                    </strong>
                                                </span>
                                            ))}
                                        </td>
                                    </tr>
                                )}
                                {row.sureWrong && (
                                    <tr data-sure-wrong style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td colSpan={4} style={{ padding: '2px 8px 8px 24px', fontSize: '0.8rem' }}>
                                            <span className="text-muted">
                                                {t('tests.results.item_analysis_sure_wrong')}:{' '}
                                            </span>
                                            <strong
                                                style={{
                                                    color:
                                                        row.sureWrong.sureWrong > 0 ? 'var(--red-text)' : 'var(--text)',
                                                }}
                                            >
                                                {t('tests.results.item_analysis_sure_wrong_value', {
                                                    percent: Math.round(
                                                        (row.sureWrong.sureWrong / row.sureWrong.rated) * 100
                                                    ),
                                                    sure: row.sureWrong.sureWrong,
                                                    rated: row.sureWrong.rated,
                                                })}
                                            </strong>
                                        </td>
                                    </tr>
                                )}
                            </React.Fragment>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
