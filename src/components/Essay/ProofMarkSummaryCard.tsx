import React from 'react';
import { useTranslation } from 'react-i18next';
import { getSymbol } from '../../data/proofMarks';
import type { MarkSummary } from '../../utils/markAggregation';
import MarkGlyph from '../Editor/MarkGlyph';

interface Props {
    summary: MarkSummary;
    scope: 'student' | 'class';
}

/**
 * Which corrections keep coming up. Counts only — a teacher reads it as "this student keeps
 * missing capitals", and every symbol is spelled out in the same plain-language label the rail
 * uses, so the card doubles as the legend for the marks it lists.
 */
export default function ProofMarkSummaryCard({ summary, scope }: Props) {
    const { t } = useTranslation();
    if (summary.total === 0) return null;

    return (
        <div className="card" style={{ marginTop: 24 }} data-testid={`proof-mark-summary-${scope}`}>
            <h3 style={{ marginBottom: 4 }}>{t(`proofMarks.summary.title_${scope}`)}</h3>
            <p className="text-muted text-sm" style={{ marginBottom: 12 }}>
                {t('proofMarks.summary.intro', { count: summary.total })}
                {summary.byStatus.accepted > 0 &&
                    ` ${t('proofMarks.summary.accepted', { count: summary.byStatus.accepted })}`}
            </p>
            <table className="data-table">
                <thead>
                    <tr>
                        <th scope="col">{t('proofMarks.summary.col_mark')}</th>
                        <th scope="col">{t('proofMarks.summary.col_count')}</th>
                        <th scope="col">{t('proofMarks.summary.col_accepted')}</th>
                    </tr>
                </thead>
                <tbody>
                    {summary.bySymbol.map((row) => {
                        const symbol = getSymbol(row.symbolId);
                        return (
                            <tr key={row.symbolId}>
                                <td>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                        <MarkGlyph id={symbol.glyph} size={16} />
                                        {t(symbol.labelKey)}
                                    </span>
                                </td>
                                <td>{row.count}</td>
                                <td>{row.accepted}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
