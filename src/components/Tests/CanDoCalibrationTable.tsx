import { useTranslation } from 'react-i18next';
import type { StudentTest, Test } from '../../types';
import CefrBadge from '../CEFR/CefrBadge';
import { CONFIDENCE_LABEL_KEYS, canDoCalibration, canDoText } from '../../utils/canDoRating';

interface Props {
    test: Pick<Test, 'questions'>;
    studentTest: StudentTest;
}

/** How the student rated each Can-Do statement next to how they did on the items linked to it. */
export default function CanDoCalibrationTable({ test, studentTest }: Props) {
    const { t, i18n } = useTranslation();
    const rows = canDoCalibration(test, studentTest);
    if (rows.length === 0) return null;
    const cell = { padding: '6px 8px', textAlign: 'left' as const, verticalAlign: 'top' as const };
    return (
        <div className="card">
            <h3 style={{ margin: '0 0 4px' }}>{t('tests.results.can_do_title')}</h3>
            <p className="text-muted text-sm" style={{ margin: '0 0 8px' }}>
                {t('tests.results.can_do_help')}
            </p>
            <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)' }}>
                            <th style={cell}>{t('tests.results.can_do_statement')}</th>
                            <th style={cell}>{t('tests.results.can_do_rating')}</th>
                            <th style={cell}>{t('tests.results.can_do_performance')}</th>
                            <th style={cell}>{t('tests.results.can_do_reading')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr
                                key={row.descriptor.descriptorId}
                                data-quadrant={row.quadrant ?? undefined}
                                style={{ borderBottom: '1px solid var(--border)' }}
                            >
                                <td style={cell}>
                                    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'flex-start' }}>
                                        <CefrBadge level={row.descriptor.level} size="sm" />
                                        {canDoText(row.descriptor, i18n.language)}
                                    </span>
                                </td>
                                <td style={cell}>
                                    {row.rating === null
                                        ? t('tests.results.can_do_not_rated')
                                        : t(CONFIDENCE_LABEL_KEYS[row.rating])}
                                </td>
                                <td style={cell}>
                                    {row.performance === null
                                        ? t('tests.results.can_do_no_items')
                                        : t('tests.results.can_do_performance_value', {
                                              percent: Math.round(row.performance * 100),
                                              count: row.itemCount,
                                          })}
                                </td>
                                <td style={cell}>
                                    {row.quadrant
                                        ? t(`tests.results.can_do_quadrant_${row.quadrant.replace('-', '_')}`)
                                        : '—'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
