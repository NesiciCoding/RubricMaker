import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GjtItem } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';
import { nanoid } from '../../utils/nanoid';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Text that is only normalised when editing ends, so a space or a trailing separator survives while typing. */
function CommittedInput({
    value,
    onCommit,
    ...rest
}: {
    value: string;
    onCommit: (text: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>) {
    const [draft, setDraft] = useState(value);
    useEffect(() => setDraft(value), [value]);
    return <input {...rest} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft)} />;
}

/** Editor for a grammaticality judgement: the sentences with their verdict, an optional time per sentence and a rewrite step. */
export default function GjtFields({ question, update }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const items = question.gjtItems ?? [];
    const setItem = (itemId: string, patch: Partial<GjtItem>) =>
        update({ gjtItems: items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)) });
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.gjt_help')}{' '}
                <HelpPopover title={t('tests.help.grammaticality_judgement_teacher_title')}>
                    {t('tests.help.grammaticality_judgement_teacher_body')}
                </HelpPopover>
            </p>
            <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                <legend style={{ fontWeight: 600 }}>{t('tests.gjt_items_label')}</legend>
                {items.map((item, i) => (
                    <div
                        key={item.id}
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                            padding: '6px 0',
                            borderBottom: '1px solid var(--border)',
                        }}
                    >
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                                type="text"
                                aria-label={t('tests.gjt_sentence_label', { number: i + 1 })}
                                value={item.sentence}
                                onChange={(e) => setItem(item.id, { sentence: e.target.value })}
                                style={{ flex: 1, minWidth: 200 }}
                            />
                            <select
                                aria-label={t('tests.gjt_verdict_label', { number: i + 1 })}
                                value={item.grammatical === undefined ? '' : item.grammatical ? 'yes' : 'no'}
                                onChange={(e) =>
                                    setItem(item.id, {
                                        grammatical: e.target.value === '' ? undefined : e.target.value === 'yes',
                                    })
                                }
                            >
                                <option value="">{t('tests.gjt_verdict_unset')}</option>
                                <option value="yes">{t('tests.gjt_verdict_correct')}</option>
                                <option value="no">{t('tests.gjt_verdict_incorrect')}</option>
                            </select>
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                aria-label={t('tests.gjt_remove_item', { number: i + 1 })}
                                onClick={() => update({ gjtItems: items.filter((other) => other.id !== item.id) })}
                            >
                                ×
                            </button>
                        </div>
                        {question.gjtCorrect && item.grammatical === false && (
                            <CommittedInput
                                type="text"
                                aria-label={t('tests.gjt_corrections_label', { number: i + 1 })}
                                placeholder={t('tests.gjt_corrections_placeholder')}
                                value={(item.corrections ?? []).join(' | ')}
                                onCommit={(text) =>
                                    setItem(item.id, {
                                        corrections: text
                                            .split('|')
                                            .map((c) => c.trim())
                                            .filter(Boolean),
                                    })
                                }
                            />
                        )}
                    </div>
                ))}
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 6 }}
                    onClick={() => update({ gjtItems: [...items, { id: nanoid(), sentence: '' }] })}
                >
                    {t('tests.gjt_add_item')}
                </button>
            </fieldset>
            <label htmlFor={`gjt-seconds-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t('tests.gjt_seconds_label')}
                <CommittedInput
                    id={`gjt-seconds-${id}`}
                    type="number"
                    min={2}
                    max={60}
                    style={{ width: 90 }}
                    value={question.gjtSecondsPerItem === undefined ? '' : String(question.gjtSecondsPerItem)}
                    placeholder={t('tests.gjt_seconds_placeholder')}
                    onCommit={(text) => {
                        const n = Math.round(Number(text));
                        update({
                            gjtSecondsPerItem:
                                text === '' || !Number.isFinite(n) ? undefined : Math.max(2, Math.min(60, n)),
                        });
                    }}
                />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                    type="checkbox"
                    checked={!!question.gjtCorrect}
                    onChange={(e) => update({ gjtCorrect: e.target.checked || undefined })}
                />
                {t('tests.gjt_correct_step_label')}
            </label>
        </div>
    );
}
