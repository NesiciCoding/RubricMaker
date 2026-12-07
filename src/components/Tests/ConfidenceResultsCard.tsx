import { useTranslation } from 'react-i18next';
import type { StudentTest, Test } from '../../types';
import { calibrationCurve, confidenceRows, type ConfidenceQuadrant } from '../../utils/confidenceInsight';

interface Props {
    test: Test;
    studentTest: Pick<StudentTest, 'answers'>;
}

const QUADRANTS: ConfidenceQuadrant[] = ['sure-right', 'sure-wrong', 'unsure-right', 'unsure-wrong'];

const quadrantKey = (q: ConfidenceQuadrant) => `tests.results.confidence_quadrant_${q.replace('-', '_')}`;

/** How sure the student was against how they did: a confidence-by-correctness grid and a calibration row per level. */
export default function ConfidenceResultsCard({ test, studentTest }: Props) {
    const { t } = useTranslation();
    const rows = confidenceRows(test, studentTest);
    if (rows.length === 0) return null;
    const counts = new Map(QUADRANTS.map((q) => [q, rows.filter((r) => r.quadrant === q).length]));
    const curve = calibrationCurve(rows);
    const cell = { padding: '6px 8px', textAlign: 'left' as const };
    return (
        <div className="card" data-testid="confidence-results">
            <h3 style={{ margin: '0 0 4px' }}>{t('tests.results.confidence_title')}</h3>
            <p className="text-muted text-sm" style={{ margin: '0 0 10px' }}>
                {t('tests.results.confidence_help')}
            </p>
            <ul
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                    gap: 8,
                    margin: '0 0 12px',
                    padding: 0,
                    listStyle: 'none',
                }}
            >
                {QUADRANTS.map((q) => (
                    <li
                        key={q}
                        data-quadrant={q}
                        style={{
                            border: `1px solid ${q === 'sure-wrong' && counts.get(q)! > 0 ? 'var(--red-text)' : 'var(--border)'}`,
                            borderRadius: 8,
                            padding: '8px 10px',
                        }}
                    >
                        <div style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text)' }}>{counts.get(q)}</div>
                        <div className="text-muted text-xs">{t(quadrantKey(q))}</div>
                    </li>
                ))}
            </ul>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                        <th style={cell}>{t('tests.results.confidence_level')}</th>
                        <th style={cell}>{t('tests.results.confidence_answers')}</th>
                        <th style={cell}>{t('tests.results.confidence_right')}</th>
                        <th style={cell}>{t('tests.results.confidence_reading')}</th>
                    </tr>
                </thead>
                <tbody>
                    {curve.map((point) => (
                        <tr
                            key={point.level}
                            data-reading={point.reading ?? undefined}
                            style={{ borderBottom: '1px solid var(--border)' }}
                        >
                            <td style={cell}>{t(`tests.taking.confidence_${point.level}`)}</td>
                            <td style={cell}>{point.count}</td>
                            <td style={cell}>
                                {point.meanCredit === null ? '—' : `${Math.round(point.meanCredit * 100)}%`}
                            </td>
                            <td style={cell}>
                                {point.reading ? t(`tests.results.confidence_reading_${point.reading}`) : '—'}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
