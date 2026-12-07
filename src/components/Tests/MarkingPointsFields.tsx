import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { markingPointsCap } from '../../../supabase/functions/_shared/testScoring';
import type { MarkingPointSpec, TestQuestion } from '../../types';
import { nanoid } from '../../utils/nanoid';
import AnswerToleranceFields from './AnswerToleranceFields';
import HelpPopover from './HelpPopover';
import PartGrammarTags from './PartGrammarTags';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
    partialCreditToggle: React.ReactNode;
}

const phrasingsOf = (text: string) =>
    text
        .split('|')
        .map((phrase) => phrase.trim())
        .filter(Boolean);

/** Kept as typed so a trailing "| " being entered survives until the next keystroke. */
function PhrasingsInput({
    point,
    onChange,
    label,
}: {
    point: MarkingPointSpec;
    onChange: (accept: string[]) => void;
    label: string;
}) {
    const { t } = useTranslation();
    const stored = point.accept.join(' | ');
    const [draft, setDraft] = useState(stored);
    const shown = phrasingsOf(draft).join(' | ') === stored ? draft : stored;
    return (
        <input
            type="text"
            value={shown}
            aria-label={label}
            placeholder={t('tests.marking_point_phrasings_placeholder')}
            spellCheck={false}
            style={{ flex: 2, minWidth: 0 }}
            onChange={(e) => {
                setDraft(e.target.value);
                onChange(phrasingsOf(e.target.value));
            }}
        />
    );
}

/** Editor for a marking-points question: the points, each with its accepted phrasings, and "any N of these". */
export default function MarkingPointsFields({ question, update, partialCreditToggle }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const points = question.markingPoints ?? [];
    const setPoints = (next: MarkingPointSpec[]) => update({ markingPoints: next });
    const patchPoint = (pointId: string, patch: Partial<MarkingPointSpec>) =>
        setPoints(points.map((point) => (point.id === pointId ? { ...point, ...patch } : point)));
    const cap = markingPointsCap(question);
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 600 }}>{t('tests.marking_points_label')}</span>
                <HelpPopover title={t('tests.help.marking_points_teacher_title')}>
                    {t('tests.help.marking_points_teacher_body')}
                </HelpPopover>
            </div>
            <ol style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: 0, paddingLeft: 20 }}>
                {points.map((point, index) => (
                    <li key={point.id}>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                                type="text"
                                value={point.label ?? ''}
                                aria-label={t('tests.marking_point_label_aria', { number: index + 1 })}
                                placeholder={t('tests.marking_point_label_placeholder')}
                                style={{ flex: 1, minWidth: 0 }}
                                onChange={(e) => patchPoint(point.id, { label: e.target.value || undefined })}
                            />
                            <PhrasingsInput
                                point={point}
                                label={t('tests.marking_point_phrasings_aria', { number: index + 1 })}
                                onChange={(accept) => patchPoint(point.id, { accept })}
                            />
                            <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={t('tests.marking_point_remove', { number: index + 1 })}
                                style={{ color: 'var(--red-text)' }}
                                disabled={points.length <= 1}
                                onClick={() => setPoints(points.filter((p) => p.id !== point.id))}
                            >
                                <X size={14} />
                            </button>
                        </div>
                    </li>
                ))}
            </ol>
            <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setPoints([...points, { id: nanoid(), accept: [] }])}
            >
                <Plus size={14} /> {t('tests.marking_point_add')}
            </button>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.marking_points_help')}
            </p>
            <label htmlFor={`marking-max-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t('tests.marking_max_label')}
                <input
                    id={`marking-max-${id}`}
                    type="number"
                    min={1}
                    max={Math.max(1, points.length)}
                    value={question.markingMax ?? ''}
                    placeholder={String(points.length)}
                    style={{ width: 80 }}
                    onChange={(e) => {
                        const value = Number(e.target.value);
                        update({
                            markingMax: e.target.value === '' || !Number.isFinite(value) ? undefined : value,
                        });
                    }}
                />
            </label>
            {cap > 0 && (
                <p className="text-muted text-xs" style={{ margin: 0 }}>
                    {t('tests.marking_max_summary', { max: cap, total: points.length })}
                </p>
            )}
            <PartGrammarTags
                question={question}
                title={t('tests.part_grammar_marking_title')}
                parts={points.map((point, index) => ({
                    key: point.id,
                    label: point.label?.trim() || point.accept[0] || String(index + 1),
                    grammarItemId: point.grammarItemId,
                }))}
                onChange={(pointId, grammarItemId) => patchPoint(pointId, { grammarItemId })}
            />
            <AnswerToleranceFields
                value={question.answerTolerance}
                onChange={(answerTolerance) => update({ answerTolerance })}
            />
            {partialCreditToggle}
        </div>
    );
}
