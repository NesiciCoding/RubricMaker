import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { nanoid } from '../../utils/nanoid';
import type { EiSentence, TestQuestion } from '../../types';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Editor for elicited imitation: the sentences, easiest first, each spoken by the browser voice or an uploaded clip. */
export default function EiFields({ question, update }: Props) {
    const { t } = useTranslation();
    const sentences = question.eiSentences ?? [];
    const setSentence = (id: string, patch: Partial<EiSentence>) =>
        update({ eiSentences: sentences.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.ei_help')}{' '}
                <HelpPopover title={t('tests.help.elicited_imitation_teacher_title')}>
                    {t('tests.help.elicited_imitation_teacher_body')}
                </HelpPopover>
            </p>
            <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                <legend style={{ fontWeight: 600 }}>{t('tests.ei_sentences_label')}</legend>
                {sentences.map((sentence, i) => (
                    <div
                        key={sentence.id}
                        style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: '3px 0' }}
                    >
                        <input
                            type="text"
                            style={{ flex: 1, minWidth: 200 }}
                            aria-label={t('tests.ei_sentence_label', { number: i + 1 })}
                            value={sentence.text}
                            onChange={(e) => setSentence(sentence.id, { text: e.target.value })}
                        />
                        <input
                            type="number"
                            min={1}
                            max={60}
                            style={{ width: 90 }}
                            aria-label={t('tests.ei_syllables_label', { number: i + 1 })}
                            placeholder={t('tests.ei_syllables_placeholder')}
                            value={sentence.syllables ?? ''}
                            onChange={(e) => {
                                const n = Math.round(Number(e.target.value));
                                setSentence(sentence.id, {
                                    syllables: e.target.value === '' || !Number.isFinite(n) || n < 1 ? undefined : n,
                                });
                            }}
                        />
                        <input
                            type="url"
                            style={{ width: 200 }}
                            aria-label={t('tests.ei_audio_label', { number: i + 1 })}
                            placeholder={t('tests.ei_audio_placeholder')}
                            value={sentence.audioUrl ?? ''}
                            onChange={(e) => setSentence(sentence.id, { audioUrl: e.target.value || undefined })}
                        />
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={t('tests.ei_remove_sentence', { number: i + 1 })}
                            onClick={() => update({ eiSentences: sentences.filter((s) => s.id !== sentence.id) })}
                        >
                            <Trash2 size={14} aria-hidden="true" />
                        </button>
                    </div>
                ))}
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 6 }}
                    onClick={() => update({ eiSentences: [...sentences, { id: nanoid(), text: '' }] })}
                >
                    <Plus size={14} aria-hidden="true" /> {t('tests.ei_add_sentence')}
                </button>
            </fieldset>
        </div>
    );
}
