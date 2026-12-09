import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { parseDictoglossResponse, type DictoglossResponse } from '../../../supabase/functions/_shared/testScoring';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    /** Seed of the attempt; keeps the notes timer running when the student leaves the question and returns. */
    code?: string;
    lang?: string;
    /** Called once when the student moves from notes to writing, so the runner can log it. */
    onStartWriting?: () => void;
}

// Survives leaving the question and coming back within the page; a reload restarts it, like the play limit.
const notesStartedAt = new Map<string, number>();

export function encodeDictogloss(response: DictoglossResponse): string {
    return JSON.stringify(response);
}

const textareaStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 14px',
    borderRadius: 8,
    border: '1px solid var(--border)',
    fontSize: '0.95rem',
    resize: 'vertical',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontFamily: 'inherit',
};

function clock(seconds: number): string {
    const s = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Dictogloss: the student listens (the question's audio) and takes notes, then moves on — once, without a
 * way back — to writing the text from memory. The notes are kept for the teacher; only the text is scored.
 */
export default function DictoglossAnswer({ question, value, onChange, code, lang, onStartWriting }: Props) {
    const { t } = useTranslation();
    const id = useId();
    const response = parseDictoglossResponse(value);
    const mediation = question.dictoglossSource === 'text';
    const [confirming, setConfirming] = useState(false);
    const limit =
        !mediation && question.dictoglossNotesSeconds && question.dictoglossNotesSeconds > 0
            ? question.dictoglossNotesSeconds
            : 0;
    const timerKey = `${code ?? ''}:${question.id}`;
    const [now, setNow] = useState(() => Date.now());

    if (!response.writing && limit > 0 && !notesStartedAt.has(timerKey)) notesStartedAt.set(timerKey, now);
    const remaining = limit > 0 ? limit - (now - (notesStartedAt.get(timerKey) ?? now)) / 1000 : null;

    const startWriting = () => {
        if (response.writing) return;
        onChange(encodeDictogloss({ ...response, writing: true }));
        onStartWriting?.();
        setConfirming(false);
    };

    useEffect(() => {
        if (response.writing || limit <= 0) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [response.writing, limit]);

    useEffect(() => {
        if (remaining !== null && remaining <= 0 && !response.writing) startWriting();
    });

    if (mediation) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-dictogloss-phase="mediation">
                {question.mediationTask?.trim() && (
                    <p style={{ margin: 0 }} data-mediation-task>
                        {question.mediationTask}
                    </p>
                )}
                <label htmlFor={`${id}-text`} style={{ fontWeight: 600 }}>
                    {t('tests.taking.mediation_text_label')}
                </label>
                <textarea
                    id={`${id}-text`}
                    value={response.text}
                    onChange={(e) => onChange(encodeDictogloss({ notes: '', text: e.target.value, writing: true }))}
                    lang={lang ?? 'en'}
                    rows={8}
                    style={textareaStyle}
                />
            </div>
        );
    }

    if (response.writing) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-dictogloss-phase="write">
                <p className="text-muted text-sm" style={{ margin: 0 }}>
                    {t('tests.taking.dictogloss_notes_hidden')}
                </p>
                <label htmlFor={`${id}-text`} style={{ fontWeight: 600 }}>
                    {t('tests.taking.dictogloss_text_label')}
                </label>
                <textarea
                    id={`${id}-text`}
                    value={response.text}
                    onChange={(e) => onChange(encodeDictogloss({ ...response, text: e.target.value }))}
                    lang={lang ?? 'en'}
                    rows={8}
                    style={textareaStyle}
                />
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-dictogloss-phase="notes">
            <p className="text-muted text-sm" style={{ margin: 0 }}>
                {t('tests.taking.dictogloss_notes_help')}
            </p>
            <label htmlFor={`${id}-notes`} style={{ fontWeight: 600 }}>
                {t('tests.taking.dictogloss_notes_label')}
            </label>
            <textarea
                id={`${id}-notes`}
                value={response.notes}
                onChange={(e) => onChange(encodeDictogloss({ ...response, notes: e.target.value }))}
                lang={lang ?? 'en'}
                rows={5}
                style={textareaStyle}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {remaining !== null && (
                    <span className="text-sm" role="timer" aria-live="off" data-dictogloss-timer>
                        {t('tests.taking.dictogloss_time_left', { time: clock(remaining) })}
                    </span>
                )}
                {confirming ? (
                    <div
                        role="group"
                        aria-labelledby={`${id}-confirm`}
                        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
                    >
                        <span id={`${id}-confirm`} className="text-sm">
                            {t('tests.taking.dictogloss_confirm')}
                        </span>
                        <button type="button" className="btn btn-primary btn-sm" onClick={startWriting}>
                            {t('tests.taking.dictogloss_start_writing')}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>
                            {t('tests.taking.dictogloss_not_yet')}
                        </button>
                    </div>
                ) : (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(true)}>
                        {t('tests.taking.dictogloss_start_writing')}
                    </button>
                )}
            </div>
        </div>
    );
}
