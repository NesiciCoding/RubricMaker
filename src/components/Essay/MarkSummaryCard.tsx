import { useTranslation } from 'react-i18next';
import { getSymbol } from '../../data/proofMarks';
import type { MarkSummary } from '../../utils/markAggregation';

interface Props {
    summary: MarkSummary;
    title: string;
    intro: string;
}

export default function MarkSummaryCard({ summary, title, intro }: Props) {
    const { t } = useTranslation();
    if (summary.total === 0) return null;
    return (
        <div className="card" style={{ marginTop: 24 }}>
            <h3 style={{ marginBottom: 4 }}>{title}</h3>
            <p className="text-muted text-sm" style={{ marginBottom: 14 }}>
                {intro}
            </p>
            <p style={{ margin: '0 0 10px', fontSize: 13 }}>
                {t('markSummary.totals', { total: summary.total, accepted: summary.accepted })}
            </p>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
                {summary.bySymbol.map(({ symbolId, count }) => (
                    <li key={symbolId} style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 13 }}>
                        <span style={{ fontFamily: 'monospace', minWidth: 56 }}>{getSymbol(symbolId).glyph}</span>
                        <span style={{ flex: 1 }}>{t(getSymbol(symbolId).labelKey)}</span>
                        <strong>{count}</strong>
                    </li>
                ))}
            </ul>
        </div>
    );
}
