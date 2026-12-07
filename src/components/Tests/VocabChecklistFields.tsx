import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CefrLevel, TestQuestion } from '../../types';
import { CEFR_LEVELS } from '../../data/cefrDescriptors';
import { VOCAB_FALSE_ALARM_LIMIT } from '../../../supabase/functions/_shared/testScoring';
import { buildVocabChecklist, parseVocabWordLines, vocabWordLines, withVocabWords } from '../../utils/vocabChecklist';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Kept as typed so a blank line being entered survives until the next keystroke. */
function WordsArea({
    id,
    label,
    help,
    stored,
    onChange,
}: {
    id: string;
    label: string;
    help: string;
    stored: string;
    onChange: (text: string) => void;
}) {
    const [draft, setDraft] = useState(stored);
    const normalise = (text: string) =>
        text
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .join('\n');
    const shown = normalise(draft) === normalise(stored) ? draft : stored;
    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <textarea
                id={id}
                rows={6}
                value={shown}
                spellCheck={false}
                onChange={(e) => {
                    setDraft(e.target.value);
                    onChange(e.target.value);
                }}
            />
            <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                {help}
            </p>
        </div>
    );
}

/** Editor for a yes/no vocabulary checklist: real words with their bands, pseudowords, and a generator. */
export default function VocabChecklistFields({ question, update }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const items = question.vocabChecklistItems ?? [];
    const real = items.filter((item) => !item.pseudo);
    const pseudo = items.filter((item) => item.pseudo);
    const [bands, setBands] = useState<CefrLevel[]>(['A1', 'A2', 'B1', 'B2']);
    const [perBand, setPerBand] = useState(10);
    const [pseudoPct, setPseudoPct] = useState(33);
    const [building, setBuilding] = useState(false);

    const generate = async () => {
        setBuilding(true);
        try {
            // The index is large; load it only when the teacher asks for a list.
            const { CEFR_WORD_LEVELS } = await import('../../data/cefrLevels');
            update({
                vocabChecklistItems: buildVocabChecklist(CEFR_WORD_LEVELS, {
                    bands,
                    perBand,
                    pseudoRatio: pseudoPct / 100,
                    language: 'en',
                    firstLanguage: 'nl',
                    seed: id,
                }),
            });
        } finally {
            setBuilding(false);
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 600 }}>{t('tests.vocab_label')}</span>
                <HelpPopover title={t('tests.help.vocab_checklist_teacher_title')}>
                    {t('tests.help.vocab_checklist_teacher_body')}
                </HelpPopover>
            </div>
            <fieldset
                style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', margin: 0 }}
                data-vocab-generator
            >
                <legend style={{ padding: '0 4px', fontWeight: 600, fontSize: '0.85rem' }}>
                    {t('tests.vocab_generate_title')}
                </legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <span role="group" aria-label={t('tests.vocab_bands_label')} style={{ display: 'flex', gap: 6 }}>
                        {CEFR_LEVELS.map((band) => (
                            <label key={band} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <input
                                    type="checkbox"
                                    checked={bands.includes(band)}
                                    onChange={(e) =>
                                        setBands(
                                            e.target.checked
                                                ? CEFR_LEVELS.filter((b) => b === band || bands.includes(b))
                                                : bands.filter((b) => b !== band)
                                        )
                                    }
                                />
                                {band}
                            </label>
                        ))}
                    </span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {t('tests.vocab_per_band_label')}
                        <input
                            type="number"
                            min={1}
                            max={40}
                            value={perBand}
                            style={{ width: 70 }}
                            onChange={(e) => setPerBand(Math.max(1, Math.min(40, Number(e.target.value) || 1)))}
                        />
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {t('tests.vocab_pseudo_share_label')}
                        <input
                            type="number"
                            min={0}
                            max={50}
                            value={pseudoPct}
                            style={{ width: 70 }}
                            onChange={(e) => setPseudoPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                        />
                    </label>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={bands.length === 0 || building}
                        onClick={() => void generate()}
                    >
                        {t(items.length > 0 ? 'tests.vocab_generate_replace' : 'tests.vocab_generate')}
                    </button>
                </div>
                <p className="text-muted text-xs" style={{ margin: '6px 0 0' }}>
                    {t('tests.vocab_generate_help')}
                </p>
            </fieldset>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                <WordsArea
                    id={`vocab-real-${id}`}
                    label={t('tests.vocab_real_label', { number: real.length })}
                    help={t('tests.vocab_real_help')}
                    stored={vocabWordLines(real)}
                    onChange={(text) =>
                        update({ vocabChecklistItems: withVocabWords(question, parseVocabWordLines(text), false) })
                    }
                />
                <WordsArea
                    id={`vocab-pseudo-${id}`}
                    label={t('tests.vocab_pseudo_label', { number: pseudo.length })}
                    help={t('tests.vocab_pseudo_help')}
                    stored={vocabWordLines(pseudo)}
                    onChange={(text) =>
                        update({
                            vocabChecklistItems: withVocabWords(
                                question,
                                parseVocabWordLines(text).map((line) => ({ word: line.word })),
                                true
                            ),
                        })
                    }
                />
            </div>
            <label htmlFor={`vocab-limit-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t('tests.vocab_false_alarm_limit_label')}
                <input
                    id={`vocab-limit-${id}`}
                    type="number"
                    min={0}
                    max={100}
                    value={
                        question.vocabFalseAlarmLimit === undefined
                            ? ''
                            : Math.round(question.vocabFalseAlarmLimit * 100)
                    }
                    placeholder={String(Math.round(VOCAB_FALSE_ALARM_LIMIT * 100))}
                    style={{ width: 80 }}
                    onChange={(e) => {
                        const value = Number(e.target.value);
                        update({
                            vocabFalseAlarmLimit:
                                e.target.value === '' || !Number.isFinite(value)
                                    ? undefined
                                    : Math.max(0, Math.min(100, value)) / 100,
                        });
                    }}
                />
                %
            </label>
        </div>
    );
}
