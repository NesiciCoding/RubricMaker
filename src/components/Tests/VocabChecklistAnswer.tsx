import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { parseVocabPicks } from '../../../supabase/functions/_shared/testScoring';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
    code?: string;
}

/** "Do you know this word?" for each word: a yes/no pair per word, laid out as a fast grid. */
export default function VocabChecklistAnswer({ question, value, onChange, lang, code = '' }: Props) {
    const { t } = useTranslation();
    const picks = useMemo(() => parseVocabPicks(value), [value]);
    const items = (question.vocabChecklistItems ?? []).filter((item) => item.word.trim() !== '');
    const answered = items.filter((item) => picks.has(item.id)).length;
    const set = (id: string, known: boolean) => {
        const next: Record<string, boolean> = Object.fromEntries(picks);
        next[id] = known;
        onChange(JSON.stringify(next));
    };
    const choice = (selected: boolean) => ({
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '4px 10px',
        borderRadius: 6,
        border: '1px solid var(--border)',
        cursor: 'pointer',
        background: selected ? 'var(--accent-soft)' : 'transparent',
        fontWeight: selected ? 700 : 400,
    });
    return (
        <div>
            <p className="text-muted text-xs" style={{ margin: '0 0 8px' }} aria-live="polite">
                {t('tests.taking.vocab_progress', { answered, total: items.length })}
            </p>
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                    gap: 8,
                }}
            >
                {items.map((item) => {
                    const known = picks.get(item.id);
                    const name = `vocab-${code}-${question.id}-${item.id}`;
                    return (
                        <fieldset
                            key={item.id}
                            data-vocab-word={item.id}
                            style={{
                                margin: 0,
                                padding: '6px 10px',
                                border: '1px solid var(--border)',
                                borderRadius: 8,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                            }}
                        >
                            <legend className="sr-only">{item.word}</legend>
                            <span
                                lang={lang ?? 'en'}
                                aria-hidden="true"
                                style={{ fontWeight: 600, color: 'var(--text)' }}
                            >
                                {item.word}
                            </span>
                            <span style={{ display: 'flex', gap: 4 }}>
                                <label style={choice(known === true)}>
                                    <input
                                        type="radio"
                                        name={name}
                                        checked={known === true}
                                        onChange={() => set(item.id, true)}
                                    />
                                    {t('tests.taking.vocab_yes')}
                                </label>
                                <label style={choice(known === false)}>
                                    <input
                                        type="radio"
                                        name={name}
                                        checked={known === false}
                                        onChange={() => set(item.id, false)}
                                    />
                                    {t('tests.taking.vocab_no')}
                                </label>
                            </span>
                        </fieldset>
                    );
                })}
            </div>
        </div>
    );
}
