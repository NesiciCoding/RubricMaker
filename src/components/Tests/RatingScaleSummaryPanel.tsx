import { useTranslation } from 'react-i18next';
import type { StudentTest, Test, TestQuestion } from '../../types';
import { plainQuestionPromptText } from '../../utils/clozeParse';
import { RATING_MIN_COHORT, ratingAnchor, ratingScaleSummary, ratingScaleTrend } from '../../utils/ratingScale';

interface Props {
    test: Test;
    attempts: StudentTest[];
}

const cell: React.CSSProperties = { padding: '4px 8px', borderBottom: '1px solid var(--border)', textAlign: 'center' };
const headCell: React.CSSProperties = { ...cell, color: 'var(--text-muted)', fontWeight: 600 };

/** Class totals of every questionnaire in a test: never one student's answers. */
export default function RatingScaleSummaryPanel({ test, attempts }: Props) {
    const questions = test.questions.filter((q) => q.type === 'rating-scale' && q.ratingScale);
    if (questions.length === 0) return null;
    return (
        <section className="card" aria-labelledby="rating-scale-summary-title">
            <RatingScaleHeading />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 12 }}>
                {questions.map((question) => (
                    <QuestionnaireSummary key={question.id} question={question} attempts={attempts} />
                ))}
            </div>
        </section>
    );
}

function RatingScaleHeading() {
    const { t } = useTranslation();
    return (
        <h2 id="rating-scale-summary-title" style={{ fontSize: '1rem', margin: 0 }}>
            {t('tests.rating_summary_title')}
        </h2>
    );
}

function QuestionnaireSummary({ question, attempts }: { question: TestQuestion; attempts: StudentTest[] }) {
    const { t } = useTranslation();
    const spec = question.ratingScale!;
    const summary = ratingScaleSummary(question, attempts);
    const trend = ratingScaleTrend(question, attempts);
    const points = Array.from({ length: spec.points }, (_, i) => i + 1);
    const title = plainQuestionPromptText(question).trim() || t('tests.question_type_rating_scale');
    return (
        <div>
            <h3 style={{ fontSize: '0.95rem', margin: '0 0 4px' }}>{title}</h3>
            <p className="text-muted text-sm" style={{ margin: '0 0 8px' }}>
                {t('tests.rating_summary_respondents', { count: summary.respondents })}
                {spec.anonymous ? ` · ${t('tests.rating_summary_anonymous')}` : ''}
            </p>
            {summary.suppressed ? (
                <p className="text-sm" style={{ margin: 0 }}>
                    {t('tests.rating_summary_suppressed', { min: RATING_MIN_COHORT })}
                </p>
            ) : (
                <>
                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.85rem' }}>
                            <caption className="sr-only">
                                {t('tests.rating_summary_distribution_caption', { title })}
                            </caption>
                            <thead>
                                <tr>
                                    <th scope="col" style={{ ...headCell, textAlign: 'left' }}>
                                        {t('tests.rating_summary_statement')}
                                    </th>
                                    {points.map((point) => {
                                        const anchor = ratingAnchor(spec, point);
                                        return (
                                            <th key={point} scope="col" style={headCell}>
                                                {point}
                                                {anchor && (
                                                    <span
                                                        className="text-xs"
                                                        style={{ display: 'block', fontWeight: 400 }}
                                                    >
                                                        {anchor}
                                                    </span>
                                                )}
                                            </th>
                                        );
                                    })}
                                    <th scope="col" style={headCell}>
                                        {t('tests.rating_summary_mean')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {summary.statements.map(({ statement, counts, mean }) => (
                                    <tr key={statement.id}>
                                        <th scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 400 }}>
                                            {statement.text}
                                            {statement.reverse && (
                                                <span className="text-muted text-xs" style={{ display: 'block' }}>
                                                    {t('tests.rating_summary_reverse_note')}
                                                </span>
                                            )}
                                        </th>
                                        {counts.map((count, i) => (
                                            <td key={i} style={cell}>
                                                {count}
                                            </td>
                                        ))}
                                        <td style={{ ...cell, fontWeight: 600 }}>
                                            {mean === null ? '—' : mean.toFixed(1)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {summary.comments.length > 0 && (
                        <details style={{ marginTop: 8 }}>
                            <summary style={{ cursor: 'pointer' }}>
                                {t('tests.rating_summary_comments', { count: summary.comments.length })}
                            </summary>
                            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                                {summary.comments.map((comment, i) => (
                                    <li key={i}>
                                        <span className="text-muted text-xs">
                                            {spec.statements.find((s) => s.id === comment.statementId)?.text}:
                                        </span>{' '}
                                        {comment.text}
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}
                </>
            )}
            {trend.length > 1 && (
                <div style={{ overflowX: 'auto', marginTop: 10 }}>
                    <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.85rem' }}>
                        <caption style={{ textAlign: 'left', fontWeight: 600, padding: '4px 0' }}>
                            {t('tests.rating_summary_trend_caption')}
                        </caption>
                        <thead>
                            <tr>
                                <th scope="col" style={{ ...headCell, textAlign: 'left' }}>
                                    {t('tests.rating_summary_week')}
                                </th>
                                <th scope="col" style={headCell}>
                                    {t('tests.rating_summary_trend_respondents')}
                                </th>
                                {spec.statements.map((statement, i) => (
                                    <th key={statement.id} scope="col" style={headCell} title={statement.text}>
                                        {t('tests.rating_summary_statement_short', { number: i + 1 })}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {trend.map((point) => (
                                <tr key={point.week}>
                                    <th scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 400 }}>
                                        {point.week}
                                    </th>
                                    <td style={cell}>{point.respondents}</td>
                                    {spec.statements.map((statement) => (
                                        <td key={statement.id} style={cell}>
                                            {point.means[statement.id]?.toFixed(1) ?? '—'}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
