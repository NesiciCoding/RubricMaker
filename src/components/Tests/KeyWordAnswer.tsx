import { useTranslation } from 'react-i18next';
import { answerWordCount, isSentenceCombining, keyWordLimit } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    /** Effective content language of the question (BCP-47 base code). */
    lang?: string;
}

/**
 * Complete the second sentence with the key word unchanged, inside the word limit. In sentence
 * combining the student joins the listed sentences into one with the key word (the linker).
 */
export default function KeyWordAnswer({ question, value, onChange, lang }: Props) {
    const { t } = useTranslation();
    const combining = isSentenceCombining(question);
    const limit = keyWordLimit(question);
    const words = answerWordCount(value);
    const outside = !!limit && words > 0 && (words < limit.min || words > limit.max);
    const frame = question.gappedSentence ?? '';
    const [before, after] = frame.split(/_{3,}/, 2);
    const hasGap = /_{3,}/.test(frame);
    const sources = (question.combineSources ?? []).filter((source) => source.trim());
    const input =
        combining && !frame.trim() ? (
            <textarea
                value={value}
                onChange={(e) => onChange(e.target.value)}
                aria-label={t('tests.taking.kwt_combined_label')}
                lang={lang ?? 'en'}
                rows={3}
                style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'var(--bg)',
                    color: 'var(--text)',
                    fontSize: '0.95rem',
                }}
            />
        ) : (
            <input
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                aria-label={t('tests.taking.kwt_answer_label')}
                lang={lang ?? 'en'}
                style={{
                    margin: '0 6px',
                    padding: '4px 8px',
                    minWidth: 220,
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'var(--bg)',
                    color: 'var(--text)',
                    fontSize: '0.95rem',
                }}
            />
        );
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {combining && sources.length > 0 && (
                <ol
                    lang={lang ?? 'en'}
                    aria-label={t('tests.taking.kwt_combine_sources_label')}
                    style={{ margin: 0, paddingLeft: 24, color: 'var(--text)' }}
                >
                    {sources.map((source, i) => (
                        <li key={i}>{source}</li>
                    ))}
                </ol>
            )}
            {question.keyWord && (
                <div
                    style={{
                        alignSelf: 'flex-start',
                        padding: '4px 14px',
                        border: '2px solid var(--border)',
                        borderRadius: 6,
                        fontWeight: 700,
                        letterSpacing: '0.05em',
                        textTransform: 'uppercase',
                    }}
                >
                    {question.keyWord}
                </div>
            )}
            {combining && !frame.trim() ? (
                input
            ) : (
                <p lang={lang ?? 'en'} style={{ margin: 0, lineHeight: 2.2, color: 'var(--text)' }}>
                    {hasGap ? (
                        <>
                            {before}
                            {input}
                            {after}
                        </>
                    ) : (
                        <>
                            {question.gappedSentence} {input}
                        </>
                    )}
                </p>
            )}
            {limit && (
                <span
                    role="status"
                    className="text-sm"
                    style={{ color: outside ? 'var(--red-text)' : 'var(--text-muted)' }}
                >
                    {t('tests.taking.kwt_word_count', { count: words, min: limit.min, max: limit.max })}
                    {outside ? ` — ${t('tests.taking.kwt_out_of_limit')}` : ''}
                </span>
            )}
        </div>
    );
}
