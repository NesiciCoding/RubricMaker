import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isSentenceCombining, keyWordChunks, keyWordLimit } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';
import AnswerToleranceFields from './AnswerToleranceFields';
import ChipListEditor from './ChipListEditor';
import HelpPopover from './HelpPopover';
import PipeListInput from './PipeListInput';
import RawTextToggle from './RawTextToggle';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
    partialCreditToggle: React.ReactNode;
}

export default function KeyWordTransformationFields({ question, update, partialCreditToggle }: Props) {
    const { t } = useTranslation();
    const combining = isSentenceCombining(question);
    const activeLimit = keyWordLimit(question);
    const limit = activeLimit ?? COMBINE_LIMIT;
    const answers = question.expectedAnswers ?? [];
    const badChunkCount = answers.some((a) => keyWordChunks(a).length > 2);
    const id = question.id;
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                    type="checkbox"
                    checked={combining}
                    onChange={(e) =>
                        update(
                            e.target.checked
                                ? { combineSources: ['', ''], answerWordLimit: undefined }
                                : { combineSources: undefined, answerWordLimit: undefined }
                        )
                    }
                />
                {t('tests.kwt_combine_toggle')}{' '}
                <HelpPopover title={t('tests.help.sentence_combining_title')}>
                    {t('tests.help.sentence_combining_body')}
                </HelpPopover>
            </label>
            {combining && (
                <CombineSourcesEditor
                    id={id}
                    sources={question.combineSources ?? []}
                    onChange={(combineSources) => update({ combineSources })}
                />
            )}
            <div>
                <label htmlFor={`kwt-key-${id}`}>
                    {t(combining ? 'tests.kwt_combine_linker_label' : 'tests.kwt_key_word_label')}{' '}
                    <HelpPopover title={t('tests.help.key_word_transformation_teacher_title')}>
                        {t('tests.help.key_word_transformation_teacher_body')}
                    </HelpPopover>
                </label>
                <input
                    id={`kwt-key-${id}`}
                    type="text"
                    value={question.keyWord ?? ''}
                    onChange={(e) => update({ keyWord: e.target.value || undefined })}
                    style={{ width: 200 }}
                />
            </div>
            <div>
                <label htmlFor={`kwt-gapped-${id}`}>
                    {t(combining ? 'tests.kwt_combine_frame_label' : 'tests.kwt_gapped_label')}
                </label>
                <textarea
                    id={`kwt-gapped-${id}`}
                    rows={2}
                    value={question.gappedSentence ?? ''}
                    onChange={(e) => update({ gappedSentence: e.target.value })}
                    placeholder={t('tests.kwt_gapped_placeholder')}
                />
                <KwtPreview sentence={question.gappedSentence ?? ''} keyWord={question.keyWord ?? ''} />
            </div>
            <div>
                <span style={{ display: 'block', marginBottom: 4 }}>{t('tests.kwt_answers_label')}</span>
                <RawTextToggle
                    visual={
                        <KwtAnswerCards
                            id={id}
                            answers={answers}
                            onChange={(next) =>
                                update({ expectedAnswers: next.length ? next : undefined, expectedAnswer: undefined })
                            }
                        />
                    }
                    raw={
                        <PipeListInput
                            id={`kwt-answers-${id}`}
                            aria-label={t('tests.kwt_answers_label')}
                            placeholder={t('tests.kwt_answers_placeholder')}
                            value={answers}
                            onChange={(next) =>
                                update({ expectedAnswers: next.length ? next : undefined, expectedAnswer: undefined })
                            }
                        />
                    }
                />
                <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                    {badChunkCount ? t('tests.kwt_answers_too_many_chunks') : t('tests.kwt_answers_help')}
                </p>
            </div>
            {combining && (
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                        type="checkbox"
                        checked={activeLimit !== undefined}
                        onChange={(e) => update({ answerWordLimit: e.target.checked ? COMBINE_LIMIT : undefined })}
                    />
                    {t('tests.kwt_combine_limit_toggle')}
                </label>
            )}
            {activeLimit !== undefined && (
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <label htmlFor={`kwt-min-${id}`}>{t('tests.kwt_word_limit_label')}</label>
                    <input
                        id={`kwt-min-${id}`}
                        type="number"
                        min={1}
                        value={limit.min}
                        aria-label={t('tests.kwt_word_limit_min')}
                        onChange={(e) => {
                            const min = Math.max(1, Math.floor(Number(e.target.value)) || 1);
                            update({ answerWordLimit: { min, max: Math.max(min, limit.max) } });
                        }}
                        style={{ width: 70 }}
                    />
                    <span>–</span>
                    <input
                        type="number"
                        min={limit.min}
                        value={limit.max}
                        aria-label={t('tests.kwt_word_limit_max')}
                        onChange={(e) =>
                            update({
                                answerWordLimit: {
                                    ...limit,
                                    max: Math.max(limit.min, Math.floor(Number(e.target.value)) || limit.min),
                                },
                            })
                        }
                        style={{ width: 70 }}
                    />
                </div>
            )}
            <AnswerToleranceFields
                value={question.answerTolerance}
                onChange={(answerTolerance) => update({ answerTolerance })}
            />
            {partialCreditToggle}
        </div>
    );
}

/** The limit a teacher starts from when switching one on for a combined sentence. */
const COMBINE_LIMIT = { min: 5, max: 30 };

const MAX_COMBINE_SOURCES = 4;

function CombineSourcesEditor({
    id,
    sources,
    onChange,
}: {
    id: string;
    sources: string[];
    onChange: (sources: string[]) => void;
}) {
    const { t } = useTranslation();
    return (
        <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <legend style={{ padding: 0, marginBottom: 4 }}>{t('tests.kwt_combine_sources_label')}</legend>
            {sources.map((source, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                        id={i === 0 ? `kwt-combine-${id}` : undefined}
                        type="text"
                        value={source}
                        aria-label={t('tests.kwt_combine_source', { number: i + 1 })}
                        onChange={(e) => onChange(sources.map((s, j) => (j === i ? e.target.value : s)))}
                        style={{ flex: 1 }}
                    />
                    {sources.length > 2 && (
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-label={t('tests.kwt_combine_remove', { number: i + 1 })}
                            onClick={() => onChange(sources.filter((_, j) => j !== i))}
                        >
                            <Trash2 size={14} />
                        </button>
                    )}
                </div>
            ))}
            {sources.length < MAX_COMBINE_SOURCES && (
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => onChange([...sources, ''])}
                >
                    <Plus size={14} /> {t('tests.kwt_combine_add')}
                </button>
            )}
        </fieldset>
    );
}

function KwtPreview({ sentence, keyWord }: { sentence: string; keyWord: string }) {
    const { t } = useTranslation();
    if (!sentence.trim() && !keyWord.trim()) return null;
    const parts = sentence.split(/_{3,}/);
    return (
        <p className="text-muted text-xs" style={{ margin: '6px 0 0' }} aria-label={t('tests.kwt_preview_label')}>
            {keyWord.trim() && (
                <strong
                    style={{ border: '1px solid var(--border)', borderRadius: 4, padding: '0 6px', marginRight: 8 }}
                >
                    {keyWord.toUpperCase()}
                </strong>
            )}
            {parts.map((part, i) => (
                <span key={i}>
                    {part}
                    {i < parts.length - 1 && (
                        <span style={{ display: 'inline-block', minWidth: 90, borderBottom: '1px solid var(--text)' }}>
                            &nbsp;
                        </span>
                    )}
                </span>
            ))}
        </p>
    );
}

function KwtAnswerCards({
    id,
    answers,
    onChange,
}: {
    id: string;
    answers: string[];
    onChange: (answers: string[]) => void;
}) {
    const { t } = useTranslation();
    // Local so a freshly added, still-empty card survives until its first part is typed.
    const [cards, setCards] = useState<string[][]>(() => (answers.length ? answers.map(keyWordChunks) : [[]]));
    const commit = (next: string[][]) => {
        setCards(next);
        onChange(next.filter((c) => c.length > 0).map((c) => c.join(' // ')));
    };
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {cards.map((parts, i) => (
                <div key={i} className="te-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="text-muted text-xs">{t('tests.kwt_answer_card', { number: i + 1 })}</span>
                        {cards.length > 1 && (
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-label={t('tests.kwt_remove_answer', { number: i + 1 })}
                                onClick={() => commit(cards.filter((_, j) => j !== i))}
                            >
                                <Trash2 size={14} />
                            </button>
                        )}
                    </div>
                    <ChipListEditor
                        id={i === 0 ? `kwt-answers-${id}` : undefined}
                        values={parts}
                        separators={[]}
                        plain
                        ariaLabel={t('tests.kwt_part_label', { number: i + 1 })}
                        placeholder={t('tests.kwt_part_placeholder')}
                        removeLabel={(value) => t('tests.chip_remove', { value })}
                        onChange={(next) => commit(cards.map((c, j) => (j === i ? next : c)))}
                    />
                </div>
            ))}
            <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setCards([...cards, []])}
            >
                <Plus size={14} /> {t('tests.kwt_add_answer')}
            </button>
        </div>
    );
}
