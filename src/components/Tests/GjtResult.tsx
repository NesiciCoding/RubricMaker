import { useTranslation } from 'react-i18next';
import { gjtItemMarks, parseGjtResponse, scorableGjtItems } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    response: string;
}

const cell: React.CSSProperties = { padding: '4px 8px', borderBottom: '1px solid var(--border)', textAlign: 'left' };

/** Each sentence with the judgement the student gave beside the right one; a timed-out sentence says so in words. */
export default function GjtResult({ question, response }: Props) {
    const { t } = useTranslation();
    const { judgements, corrections } = parseGjtResponse(response);
    const items = scorableGjtItems(question);
    const marks = gjtItemMarks(question, response);
    if (items.length === 0) return null;
    const verdict = (value: boolean | null | undefined) =>
        value === undefined
            ? '—'
            : value === null
              ? t('tests.results.gjt_timed_out')
              : t(value ? 'tests.results.gjt_correct' : 'tests.results.gjt_incorrect');
    return (
        <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem', width: '100%' }}>
            <thead>
                <tr>
                    <th style={cell}>{t('tests.results.gjt_sentence')}</th>
                    <th style={cell}>{t('tests.results.gjt_given')}</th>
                    <th style={cell}>{t('tests.results.gjt_key')}</th>
                    {question.gjtCorrect && <th style={cell}>{t('tests.results.gjt_rewrite')}</th>}
                </tr>
            </thead>
            <tbody>
                {items.map((item, i) => {
                    const mark = marks[i];
                    return (
                        <tr key={item.id}>
                            <td style={cell}>{item.sentence}</td>
                            <td style={cell}>
                                <span aria-hidden="true">{mark.judged ? '✓ ' : '✗ '}</span>
                                {verdict(judgements[item.id])}
                            </td>
                            <td style={cell}>{verdict(item.grammatical)}</td>
                            {question.gjtCorrect && (
                                <td style={cell}>
                                    {corrections[item.id]?.trim() || '—'}
                                    {mark.nearMiss && ` (${t('tests.results.gjt_near_miss')})`}
                                    {mark.corrected === true && <span aria-hidden="true"> ✓</span>}
                                </td>
                            )}
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}
