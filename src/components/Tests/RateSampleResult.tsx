import { useTranslation } from 'react-i18next';
import { parseRateSampleResponse, rateSampleMarks } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    response: string;
}

const cell: React.CSSProperties = { padding: '4px 8px', borderBottom: '1px solid var(--border)', textAlign: 'left' };

/** Each criterion with the level the student gave beside the teacher's, and which way a miss went. */
export default function RateSampleResult({ question, response }: Props) {
    const { t } = useTranslation();
    const spec = question.rateSample;
    if (!spec) return null;
    const { ratings, explanation } = parseRateSampleResponse(response);
    const marks = rateSampleMarks(question, response);
    const levelLabel = (criterionId: string, levelId: string | undefined) =>
        spec.criteria.find((c) => c.id === criterionId)?.levels.find((l) => l.id === levelId)?.label ?? '—';
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem', width: '100%' }}>
                <thead>
                    <tr>
                        <th style={cell}>{t('tests.results.rate_criterion')}</th>
                        <th style={cell}>{t('tests.results.rate_given')}</th>
                        <th style={cell}>{t('tests.results.rate_reference')}</th>
                    </tr>
                </thead>
                <tbody>
                    {marks.map((mark) => {
                        const criterion = spec.criteria.find((c) => c.id === mark.criterionId);
                        const reference = spec.reference?.find((r) => r.criterionId === mark.criterionId)?.levelId;
                        const direction =
                            mark.offset === null || mark.offset === 0
                                ? ''
                                : ` (${t(mark.offset > 0 ? 'tests.results.rate_too_lenient' : 'tests.results.rate_too_harsh')})`;
                        return (
                            <tr key={mark.criterionId}>
                                <td style={cell}>{criterion?.title}</td>
                                <td style={cell}>
                                    <span aria-hidden="true">
                                        {mark.credit === 1 ? '✓ ' : mark.credit > 0 ? '~ ' : '✗ '}
                                    </span>
                                    <span className="sr-only">
                                        {t(
                                            mark.credit === 1
                                                ? 'tests.results.rate_credit_full'
                                                : mark.credit > 0
                                                  ? 'tests.results.rate_credit_half'
                                                  : 'tests.results.rate_credit_none'
                                        )}
                                        {': '}
                                    </span>
                                    {levelLabel(mark.criterionId, ratings[mark.criterionId])}
                                    {direction}
                                </td>
                                <td style={cell}>{levelLabel(mark.criterionId, reference)}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {spec.explainCriterionId && explanation.trim() && (
                <p style={{ margin: 0, fontSize: '0.85rem' }}>
                    <strong>{t('tests.results.rate_explanation')}:</strong> {explanation}
                </p>
            )}
        </div>
    );
}
