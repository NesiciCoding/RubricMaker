import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { RatingScalePoints, RatingScaleSpec, TestQuestion } from '../../types';
import { useAssessment } from '../../context/AppContext';
import { nanoid } from '../../utils/nanoid';
import {
    RATING_MIN_COHORT,
    RATING_SCALE_POINTS,
    defaultRatingScale,
    questionHasResponses,
} from '../../utils/ratingScale';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Editor for a rating-scale questionnaire: the statements, the scale and its anchor words, comments and anonymity. */
export default function RatingScaleFields({ question, update }: Props) {
    const { t } = useTranslation();
    const { studentTests } = useAssessment();
    const spec = question.ratingScale ?? defaultRatingScale();
    const id = question.id;
    const set = (patch: Partial<RatingScaleSpec>) => update({ ratingScale: { ...spec, ...patch } });
    // Students were told their answers are only seen as class totals: that promise cannot be withdrawn.
    const anonymityLocked = !!spec.anonymous && questionHasResponses(id, studentTests ?? []);
    const odd = spec.points % 2 === 1;
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <fieldset
                style={{ border: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}
            >
                <legend style={{ padding: 0, marginBottom: 4, fontWeight: 600 }}>
                    {t('tests.rating_statements_label')}{' '}
                    <HelpPopover title={t('tests.help.rating_scale_teacher_title')}>
                        {t('tests.help.rating_scale_teacher_body')}
                    </HelpPopover>
                </legend>
                {spec.statements.map((statement, i) => (
                    <div key={statement.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                            id={i === 0 ? `rating-statement-${id}` : undefined}
                            type="text"
                            value={statement.text}
                            aria-label={t('tests.rating_statement', { number: i + 1 })}
                            onChange={(e) =>
                                set({
                                    statements: spec.statements.map((s) =>
                                        s.id === statement.id ? { ...s, text: e.target.value } : s
                                    ),
                                })
                            }
                            style={{ flex: 1 }}
                        />
                        <label style={{ display: 'flex', gap: 4, alignItems: 'center', whiteSpace: 'nowrap' }}>
                            <input
                                type="checkbox"
                                checked={!!statement.reverse}
                                onChange={(e) =>
                                    set({
                                        statements: spec.statements.map((s) =>
                                            s.id === statement.id ? { ...s, reverse: e.target.checked || undefined } : s
                                        ),
                                    })
                                }
                            />
                            {t('tests.rating_reverse')}
                            <span className="sr-only">{t('tests.rating_statement', { number: i + 1 })}</span>
                        </label>
                        {spec.statements.length > 1 && (
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-label={t('tests.rating_remove_statement', { number: i + 1 })}
                                onClick={() =>
                                    set({ statements: spec.statements.filter((s) => s.id !== statement.id) })
                                }
                            >
                                <Trash2 size={14} />
                            </button>
                        )}
                    </div>
                ))}
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => set({ statements: [...spec.statements, { id: nanoid(), text: '' }] })}
                >
                    <Plus size={14} /> {t('tests.rating_add_statement')}
                </button>
            </fieldset>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div>
                    <label htmlFor={`rating-points-${id}`} style={{ display: 'block' }}>
                        {t('tests.rating_points_label')}
                    </label>
                    <select
                        id={`rating-points-${id}`}
                        value={spec.points}
                        onChange={(e) => {
                            const points = Number(e.target.value) as RatingScalePoints;
                            set({
                                points,
                                anchors:
                                    points % 2 === 1
                                        ? spec.anchors
                                        : { low: spec.anchors.low, high: spec.anchors.high },
                            });
                        }}
                    >
                        {RATING_SCALE_POINTS.map((points) => (
                            <option key={points} value={points}>
                                {t('tests.rating_points_option', { points })}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label htmlFor={`rating-low-${id}`} style={{ display: 'block' }}>
                        {t('tests.rating_anchor_low')}
                    </label>
                    <input
                        id={`rating-low-${id}`}
                        type="text"
                        value={spec.anchors.low}
                        placeholder={t('tests.rating_anchor_low_placeholder')}
                        onChange={(e) => set({ anchors: { ...spec.anchors, low: e.target.value } })}
                    />
                </div>
                {odd && (
                    <div>
                        <label htmlFor={`rating-mid-${id}`} style={{ display: 'block' }}>
                            {t('tests.rating_anchor_mid')}
                        </label>
                        <input
                            id={`rating-mid-${id}`}
                            type="text"
                            value={spec.anchors.mid ?? ''}
                            placeholder={t('tests.rating_anchor_mid_placeholder')}
                            onChange={(e) => set({ anchors: { ...spec.anchors, mid: e.target.value || undefined } })}
                        />
                    </div>
                )}
                <div>
                    <label htmlFor={`rating-high-${id}`} style={{ display: 'block' }}>
                        {t('tests.rating_anchor_high')}
                    </label>
                    <input
                        id={`rating-high-${id}`}
                        type="text"
                        value={spec.anchors.high}
                        placeholder={t('tests.rating_anchor_high_placeholder')}
                        onChange={(e) => set({ anchors: { ...spec.anchors, high: e.target.value } })}
                    />
                </div>
            </div>

            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                    type="checkbox"
                    checked={!!spec.allowComment}
                    onChange={(e) => set({ allowComment: e.target.checked || undefined })}
                />
                {t('tests.rating_allow_comment')}
            </label>
            <div>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                        type="checkbox"
                        checked={!!spec.anonymous}
                        disabled={anonymityLocked}
                        aria-describedby={`rating-anonymous-help-${id}`}
                        onChange={(e) => set({ anonymous: e.target.checked || undefined })}
                    />
                    {t('tests.rating_anonymous')}
                </label>
                <p id={`rating-anonymous-help-${id}`} className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                    {anonymityLocked
                        ? t('tests.rating_anonymous_locked')
                        : t('tests.rating_anonymous_help', { min: RATING_MIN_COHORT })}
                </p>
            </div>
        </div>
    );
}
