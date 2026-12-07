import { Plus, Wand2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TestOption, TestQuestion, TwoPartQuestion } from '../../types';
import { nanoid } from '../../utils/nanoid';
import { defaultTwoPart } from '../../utils/questionTypeDefaults';
import { markSentences } from '../../utils/twoPart';
import HelpPopover from './HelpPopover';
import HotTextEditor from './HotTextEditor';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

interface OptionsProps {
    part: 'a' | 'b';
    options: TestOption[];
    multi: boolean;
    onChange: (options: TestOption[]) => void;
}

/** The options of one part: text, which are right (one, or several when the part takes several picks). */
function PartOptions({ part, options, multi, onChange }: OptionsProps) {
    const { t } = useTranslation();
    const patch = (id: string, change: Partial<TestOption>) =>
        onChange(options.map((o) => (o.id === id ? { ...o, ...change } : o)));
    const markRight = (id: string) =>
        onChange(
            options.map((o) =>
                multi ? (o.id === id ? { ...o, isCorrect: !o.isCorrect } : o) : { ...o, isCorrect: o.id === id }
            )
        );
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {options.map((option, index) => (
                <div key={option.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                        type={multi ? 'checkbox' : 'radio'}
                        name={`two-part-${part}-correct`}
                        checked={option.isCorrect}
                        onChange={() => markRight(option.id)}
                        aria-label={t('tests.two_part_option_correct', { number: index + 1 })}
                        style={{ accentColor: 'var(--accent)' }}
                    />
                    <input
                        className="input"
                        style={{ flex: 1 }}
                        value={option.text}
                        placeholder={t('tests.two_part_option_placeholder', { number: index + 1 })}
                        aria-label={t('tests.two_part_option_text', { number: index + 1 })}
                        onChange={(e) => patch(option.id, { text: e.target.value })}
                    />
                    <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={t('tests.two_part_option_remove', { number: index + 1 })}
                        disabled={options.length <= 1}
                        style={{ color: 'var(--red-text)' }}
                        onClick={() => onChange(options.filter((o) => o.id !== option.id))}
                    >
                        <X size={14} />
                    </button>
                </div>
            ))}
            <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => onChange([...options, { id: nanoid(), text: '', isCorrect: false }])}
            >
                <Plus size={14} /> {t('tests.two_part_option_add')}
            </button>
        </div>
    );
}

/** Editor for a two-part item: part A's choice, part B's reason or evidence, and how the parts combine. */
export default function TwoPartFields({ question, update }: Props) {
    const { t } = useTranslation();
    const spec = question.twoPart ?? defaultTwoPart();
    const set = (next: TwoPartQuestion) => update({ twoPart: next });
    const setA = (patch: Partial<TwoPartQuestion['a']>) => set({ ...spec, a: { ...spec.a, ...patch } });
    const setB = (patch: Partial<TwoPartQuestion['b']>) => set({ ...spec, b: { ...spec.b, ...patch } });
    const weightPercent = Math.round((spec.partAWeight ?? 0.5) * 100);
    const box = { border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', margin: 0 } as const;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 600 }}>{t('tests.two_part_label')}</span>
                <HelpPopover title={t('tests.help.two_part_teacher_title')}>
                    {t('tests.help.two_part_teacher_body')}
                </HelpPopover>
            </div>

            <fieldset style={box}>
                <legend style={{ fontWeight: 700, padding: '0 4px' }}>{t('tests.taking.two_part_a')}</legend>
                <div className="form-group">
                    <label htmlFor={`two-part-a-prompt-${question.id}`}>{t('tests.two_part_prompt')}</label>
                    <input
                        id={`two-part-a-prompt-${question.id}`}
                        className="input"
                        value={spec.a.prompt}
                        onChange={(e) => setA({ prompt: e.target.value })}
                    />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', marginBottom: 8 }}>
                    <input
                        type="checkbox"
                        checked={!!spec.a.multi}
                        onChange={(e) => setA({ multi: e.target.checked || undefined })}
                        style={{ accentColor: 'var(--accent)' }}
                    />
                    {t('tests.two_part_multi')}
                </label>
                <PartOptions
                    part="a"
                    options={spec.a.options}
                    multi={!!spec.a.multi}
                    onChange={(options) => setA({ options })}
                />
            </fieldset>

            <fieldset style={box}>
                <legend style={{ fontWeight: 700, padding: '0 4px' }}>{t('tests.taking.two_part_b')}</legend>
                <div className="form-group">
                    <label htmlFor={`two-part-b-mode-${question.id}`}>{t('tests.two_part_mode')}</label>
                    <select
                        id={`two-part-b-mode-${question.id}`}
                        value={spec.b.mode}
                        onChange={(e) => setB({ mode: e.target.value as 'reason' | 'evidence' })}
                    >
                        <option value="reason">{t('tests.two_part_mode_reason')}</option>
                        <option value="evidence">{t('tests.two_part_mode_evidence')}</option>
                    </select>
                </div>
                <div className="form-group">
                    <label htmlFor={`two-part-b-prompt-${question.id}`}>{t('tests.two_part_prompt')}</label>
                    <input
                        id={`two-part-b-prompt-${question.id}`}
                        className="input"
                        value={spec.b.prompt}
                        onChange={(e) => setB({ prompt: e.target.value })}
                    />
                </div>
                {spec.b.mode === 'reason' ? (
                    <>
                        <label
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.85rem',
                                marginBottom: 8,
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={!!spec.b.multi}
                                onChange={(e) => setB({ multi: e.target.checked || undefined })}
                                style={{ accentColor: 'var(--accent)' }}
                            />
                            {t('tests.two_part_multi')}
                        </label>
                        <PartOptions
                            part="b"
                            options={spec.b.options ?? []}
                            multi={!!spec.b.multi}
                            onChange={(options) => setB({ options })}
                        />
                    </>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <p className="text-muted text-xs" style={{ margin: 0 }}>
                            {t('tests.two_part_evidence_help')}
                        </p>
                        <HotTextEditor
                            passage={spec.b.hotTextPassage ?? ''}
                            correctIndices={spec.b.hotTextCorrectIndices ?? []}
                            onChange={(hotTextPassage, hotTextCorrectIndices) =>
                                setB({ hotTextPassage, hotTextCorrectIndices })
                            }
                            insertFragmentLabel={t('tests.hot_text_insert_fragment')}
                        />
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ alignSelf: 'flex-start' }}
                            disabled={!(spec.b.hotTextPassage ?? '').trim()}
                            onClick={() =>
                                setB({
                                    hotTextPassage: markSentences(spec.b.hotTextPassage ?? ''),
                                    hotTextCorrectIndices: [],
                                })
                            }
                        >
                            <Wand2 size={14} /> {t('tests.two_part_mark_sentences')}
                        </button>
                    </div>
                )}
            </fieldset>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor={`two-part-scoring-${question.id}`}>{t('tests.two_part_scoring')}</label>
                    <select
                        id={`two-part-scoring-${question.id}`}
                        value={spec.scoring ?? 'dependent'}
                        onChange={(e) =>
                            set({
                                ...spec,
                                scoring:
                                    e.target.value === 'dependent'
                                        ? undefined
                                        : (e.target.value as 'independent' | 'all-or-nothing'),
                            })
                        }
                    >
                        <option value="dependent">{t('tests.two_part_scoring_dependent')}</option>
                        <option value="independent">{t('tests.two_part_scoring_independent')}</option>
                        <option value="all-or-nothing">{t('tests.two_part_scoring_all')}</option>
                    </select>
                </div>
                {spec.scoring !== 'all-or-nothing' && (
                    <div className="form-group" style={{ marginBottom: 0 }}>
                        <label htmlFor={`two-part-weight-${question.id}`}>{t('tests.two_part_weight')}</label>
                        <input
                            id={`two-part-weight-${question.id}`}
                            type="number"
                            className="input"
                            min={0}
                            max={100}
                            step={5}
                            style={{ width: 90 }}
                            value={weightPercent}
                            onChange={(e) => {
                                const value = Number(e.target.value);
                                if (!Number.isFinite(value)) return;
                                const weight = Math.min(100, Math.max(0, value)) / 100;
                                set({ ...spec, partAWeight: weight === 0.5 ? undefined : weight });
                            }}
                        />
                    </div>
                )}
            </div>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t(`tests.two_part_scoring_${(spec.scoring ?? 'dependent').replace('all-or-nothing', 'all')}_help`)}
            </p>
        </div>
    );
}
