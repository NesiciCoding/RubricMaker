import { useTranslation } from 'react-i18next';
import {
    EI_MAX_MARK,
    eiPoints,
    parseEiRecordings,
    scorableEiSentences,
} from '../../../supabase/functions/_shared/testScoring';
import { safeAudioSrc } from '../../utils/safeMediaSrc';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    response?: string;
    marks: Record<string, number>;
    /** Leave out to show the marks read-only. */
    onChange?: (marks: Record<string, number>) => void;
}

/** One row per sentence: the target, the recording to replay, and Ortega's 0–4 mark; the points follow by rule. */
export default function EiMarker({ question, response, marks, onChange }: Props) {
    const { t } = useTranslation();
    const recordings = parseEiRecordings(response ?? '');
    const sentences = scorableEiSentences(question);
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sentences.map((sentence, i) => {
                const recording = recordings[sentence.id];
                const src = recording ? safeAudioSrc(recording.dataUri) : undefined;
                return (
                    <div
                        key={sentence.id}
                        role="group"
                        aria-label={t('tests.results.ei_sentence_group', { number: i + 1 })}
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                    >
                        <span style={{ flex: '1 1 220px' }}>
                            {i + 1}. {sentence.text}
                        </span>
                        {src ? (
                            <audio controls src={src} aria-label={t('tests.results.ei_recording', { number: i + 1 })} />
                        ) : (
                            <span className="text-muted text-sm">{t('tests.results.ei_no_recording')}</span>
                        )}
                        {onChange ? (
                            <select
                                aria-label={t('tests.results.ei_mark_label', { number: i + 1 })}
                                value={marks[sentence.id] ?? ''}
                                onChange={(e) => {
                                    const next = { ...marks };
                                    if (e.target.value === '') delete next[sentence.id];
                                    else next[sentence.id] = Number(e.target.value);
                                    onChange(next);
                                }}
                            >
                                <option value="">{t('tests.results.ei_mark_unset')}</option>
                                {Array.from({ length: EI_MAX_MARK + 1 }, (_, mark) => (
                                    <option key={mark} value={mark}>
                                        {mark} – {t(`tests.results.ei_scale_${mark}`)}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <span>
                                {marks[sentence.id] !== undefined ? `${marks[sentence.id]} / ${EI_MAX_MARK}` : '—'}
                            </span>
                        )}
                    </div>
                );
            })}
            <p className="text-sm" style={{ margin: 0 }}>
                {t('tests.results.ei_points', { points: eiPoints(question, marks), max: question.points })}
            </p>
        </div>
    );
}
