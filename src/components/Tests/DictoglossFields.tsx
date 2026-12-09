import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

const wholeOrUndefined = (raw: string, min: number, max: number) => {
    const value = Number(raw);
    return raw === '' || !Number.isFinite(value) ? undefined : Math.max(min, Math.min(max, Math.round(value)));
};

/**
 * Editor for a dictogloss: the text the browser reads aloud (a recording under Media takes its place),
 * how often it may be played and how long the notes phase lasts. The content ideas are marking points.
 */
export default function DictoglossFields({ question, update }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const mediation = question.dictoglossSource === 'text';
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label htmlFor={`dictogloss-source-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t('tests.dictogloss_source_label')}
                <select
                    id={`dictogloss-source-${id}`}
                    value={mediation ? 'text' : 'audio'}
                    onChange={(e) => update({ dictoglossSource: e.target.value === 'text' ? 'text' : undefined })}
                >
                    <option value="audio">{t('tests.dictogloss_source_audio')}</option>
                    <option value="text">{t('tests.dictogloss_source_text')}</option>
                </select>
            </label>
            {mediation ? (
                <div>
                    <label htmlFor={`dictogloss-task-${id}`}>{t('tests.mediation_task_label')}</label>
                    <textarea
                        id={`dictogloss-task-${id}`}
                        rows={3}
                        value={question.mediationTask ?? ''}
                        placeholder={t('tests.mediation_task_placeholder')}
                        onChange={(e) => update({ mediationTask: e.target.value || undefined })}
                    />
                    <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                        {t('tests.mediation_help')}
                    </p>
                </div>
            ) : (
                <>
                    <div>
                        <label htmlFor={`dictogloss-text-${id}`}>
                            {t('tests.dictogloss_text_label')}{' '}
                            <HelpPopover title={t('tests.help.dictogloss_teacher_title')}>
                                {t('tests.help.dictogloss_teacher_body')}
                            </HelpPopover>
                        </label>
                        <textarea
                            id={`dictogloss-text-${id}`}
                            rows={5}
                            value={question.spokenText ?? ''}
                            onChange={(e) => update({ spokenText: e.target.value || undefined })}
                        />
                        <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                            {question.audioUrl ? t('tests.dictogloss_recording_used') : t('tests.dictogloss_text_help')}
                        </p>
                    </div>
                    <label htmlFor={`dictogloss-plays-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {t('tests.max_plays_label')}
                        <input
                            id={`dictogloss-plays-${id}`}
                            type="number"
                            min={1}
                            max={10}
                            value={question.maxPlays ?? ''}
                            placeholder={t('tests.max_plays_placeholder')}
                            style={{ width: 100 }}
                            onChange={(e) => update({ maxPlays: wholeOrUndefined(e.target.value, 1, 10) })}
                        />
                    </label>
                    <label htmlFor={`dictogloss-notes-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {t('tests.dictogloss_notes_seconds_label')}
                        <input
                            id={`dictogloss-notes-${id}`}
                            type="number"
                            min={30}
                            max={1800}
                            value={question.dictoglossNotesSeconds ?? ''}
                            placeholder={t('tests.dictogloss_notes_seconds_placeholder')}
                            style={{ width: 100 }}
                            onChange={(e) =>
                                update({ dictoglossNotesSeconds: wholeOrUndefined(e.target.value, 30, 1800) })
                            }
                        />
                    </label>
                </>
            )}
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.dictogloss_points_help')}
            </p>
        </div>
    );
}
