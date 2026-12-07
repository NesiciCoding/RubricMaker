import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { parseVocabPicks, vocabChecklistResult } from '../../../supabase/functions/_shared/testScoring';
import { PART_TONES } from './partVerdict';

const pct = (value: number) => `${Math.round(value * 100)}%`;

/**
 * The yes/no checklist read per CEFR band: the hit rate on real words, and that rate corrected by the
 * false-alarm rate on pseudowords. Labelled as CEFR bands, since the word index is level-banded rather
 * than a count of word families.
 */
export default function VocabProfileTable({
    question,
    response,
    showWords = false,
}: {
    question: TestQuestion;
    response: string;
    /** List every word with the student's answer, false alarms marked. */
    showWords?: boolean;
}) {
    const { t } = useTranslation();
    const result = vocabChecklistResult(question, response);
    const picks = parseVocabPicks(response);
    const cell = { padding: '3px 8px', borderBottom: '1px solid var(--border)', textAlign: 'right' as const };
    return (
        <div data-vocab-profile>
            {showWords && (
                <ul
                    style={{
                        listStyle: 'none',
                        margin: '0 0 8px',
                        padding: 0,
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 4,
                    }}
                >
                    {(question.vocabChecklistItems ?? []).map((item) => {
                        const known = picks.get(item.id);
                        const falseAlarm = item.pseudo && known === true;
                        const tone = falseAlarm
                            ? PART_TONES.wrong
                            : known === true
                              ? PART_TONES.correct
                              : 'var(--border)';
                        const state = falseAlarm
                            ? 'false_alarm'
                            : known === undefined
                              ? 'unanswered'
                              : known
                                ? 'known'
                                : 'unknown';
                        return (
                            <li
                                key={item.id}
                                data-vocab-word-result={state}
                                style={{
                                    border: `1px solid ${tone}`,
                                    borderLeftWidth: 4,
                                    borderRadius: 6,
                                    padding: '1px 6px',
                                    fontSize: '0.8rem',
                                    textDecoration: item.pseudo ? 'underline dotted' : undefined,
                                }}
                            >
                                {item.word}
                                <span className="sr-only">
                                    {' '}
                                    — {t(`tests.results.vocab_word_${state}`)}
                                    {item.pseudo ? `, ${t('tests.results.vocab_pseudoword')}` : ''}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
            <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem', color: 'var(--text)' }}>
                <caption style={{ textAlign: 'left', fontWeight: 600, padding: '0 0 4px' }}>
                    {t('tests.results.vocab_profile_title')}
                </caption>
                <thead>
                    <tr>
                        <th scope="col" style={{ ...cell, textAlign: 'left' }}>
                            {t('tests.results.vocab_band')}
                        </th>
                        <th scope="col" style={cell}>
                            {t('tests.results.vocab_known_words')}
                        </th>
                        <th scope="col" style={cell}>
                            {t('tests.results.vocab_estimate')}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {result.bands.map((band) => (
                        <tr key={band.band} data-vocab-band={band.band}>
                            <th scope="row" style={{ ...cell, textAlign: 'left' }}>
                                {band.band || t('tests.results.vocab_no_band')}
                            </th>
                            <td style={cell}>
                                {band.hits}/{band.realWords}
                            </td>
                            <td style={{ ...cell, fontWeight: 700 }}>{pct(band.score)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                {result.pseudowords > 0
                    ? t('tests.results.vocab_false_alarm_summary', {
                          found: result.falseAlarms,
                          total: result.pseudowords,
                          pct: pct(result.falseAlarmRate),
                      })
                    : t('tests.results.vocab_no_pseudowords')}
            </p>
            {result.doubt && (
                <p data-vocab-doubt={result.doubt} style={{ margin: '4px 0 0', color: 'var(--yellow-text)' }}>
                    {t(`tests.results.vocab_doubt_${result.doubt.replace('-', '_')}`)}
                </p>
            )}
        </div>
    );
}
