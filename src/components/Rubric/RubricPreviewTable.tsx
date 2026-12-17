import { useTranslation } from 'react-i18next';
import type { RubricCriterion, RubricFormat } from '../../types';
import { sharedColumns, subItemPreview } from '../../utils/rubricBuilderHelpers';

export default function RubricPreviewTable({
    name,
    criteria,
    format,
    showDescriptions = false,
}: {
    name: string;
    criteria: RubricCriterion[];
    format: RubricFormat;
    showDescriptions?: boolean;
}) {
    const { t } = useTranslation();
    const { columnCount, headerLevels: headers } = sharedColumns(criteria);
    return (
        <div style={{ fontFamily: format.fontFamily, fontSize: format.fontSize }}>
            <h2 style={{ marginBottom: 12 }}>{name}</h2>
            <table className="rubric-grid" style={{ tableLayout: 'fixed' }}>
                <thead>
                    <tr style={{ background: format.headerColor, color: format.headerTextColor }}>
                        <th
                            style={{
                                width: format.criterionColWidth,
                                textAlign: 'left',
                                border: format.showBorders ? '1px solid var(--border)' : 'none',
                                padding: 8,
                            }}
                        >
                            {t('rubricBuilder.label_criterion')}
                        </th>
                        {headers.map((h) => (
                            <th
                                key={h.id}
                                style={{
                                    width: format.levelColWidth,
                                    textAlign: format.headerTextAlign,
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    padding: 8,
                                }}
                            >
                                {h.label}
                                {format.showPoints
                                    ? ` (${h.minPoints}${h.minPoints !== h.maxPoints ? `–${h.maxPoints}` : ''} ${t('rubricBuilder.points_unit')})`
                                    : ''}
                            </th>
                        ))}
                        {format.showWeights && (
                            <th
                                style={{
                                    width: 80,
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    padding: 8,
                                }}
                            >
                                {t('rubricBuilder.label_weight_th')}
                            </th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {criteria.map((c, i) => (
                        <tr
                            key={c.id}
                            style={{
                                background: format.rowStriping && i % 2 !== 0 ? 'var(--bg-elevated)' : 'transparent',
                            }}
                        >
                            <td
                                className="criterion-cell"
                                style={{ border: format.showBorders ? '1px solid var(--border)' : 'none', padding: 8 }}
                            >
                                <div style={{ fontWeight: 600 }}>{c.title}</div>
                                {c.description && (
                                    <div style={{ fontSize: '0.8em', color: 'var(--text-muted)', marginTop: 4 }}>
                                        {c.description}
                                    </div>
                                )}
                                {c.linkedStandard && (
                                    <div
                                        style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                        title={
                                            showDescriptions
                                                ? (c.linkedStandard.statementNotation ?? '')
                                                : c.linkedStandard.description
                                        }
                                    >
                                        📌{' '}
                                        {showDescriptions
                                            ? c.linkedStandard.description
                                            : (c.linkedStandard.statementNotation ?? c.linkedStandard.guid)}
                                    </div>
                                )}
                                {(c.linkedStandards || []).map((std, idx) => (
                                    <div
                                        key={idx}
                                        style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                        title={showDescriptions ? (std.statementNotation ?? '') : std.description}
                                    >
                                        📌 {showDescriptions ? std.description : (std.statementNotation ?? std.guid)}
                                    </div>
                                ))}
                            </td>
                            {c.levels.map((l) => (
                                <td
                                    key={l.id}
                                    className="level-cell"
                                    style={{
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: 8,
                                    }}
                                >
                                    {l.description || <span style={{ color: 'var(--text-dim)' }}>—</span>}
                                    {l.subItems.length > 0 && (
                                        <ul
                                            style={{
                                                margin: '6px 0 0',
                                                padding: '0 0 0 14px',
                                                fontSize: '0.85em',
                                                color: 'var(--text-muted)',
                                            }}
                                        >
                                            {l.subItems.map((si) => (
                                                <li key={si.id}>
                                                    {subItemPreview(c, si, t('rubricBuilder.points_unit'))}
                                                    {si.linkedStandards && si.linkedStandards.length > 0 && (
                                                        <div
                                                            style={{
                                                                fontSize: '0.85em',
                                                                color: 'var(--accent-text)',
                                                                marginTop: 2,
                                                            }}
                                                        >
                                                            {si.linkedStandards
                                                                .map((std) =>
                                                                    showDescriptions
                                                                        ? std.description
                                                                        : `[${std.statementNotation ?? std.guid}]`
                                                                )
                                                                .join(' ')}
                                                        </div>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </td>
                            ))}
                            {Array.from({ length: columnCount - c.levels.length }, (_, k) => (
                                <td
                                    key={`missing-${k}`}
                                    className="level-cell"
                                    aria-label={t('rubricBuilder.level_missing')}
                                    style={{
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: 8,
                                        color: 'var(--text-dim)',
                                    }}
                                >
                                    —
                                </td>
                            ))}
                            {format.showWeights && (
                                <td
                                    style={{
                                        textAlign: 'center',
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: 8,
                                    }}
                                >
                                    {c.weight}%
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
