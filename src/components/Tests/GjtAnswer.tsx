import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TestQuestion, TimeAccommodation } from '../../types';
import { accommodatedSeconds } from '../../utils/timeAccommodation';
import { parseGjtResponse, type GjtResponse } from '@shared/testScoring';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
    timeAccommodation?: TimeAccommodation;
    extraTimePercent?: number;
}

const encode = (response: GjtResponse) => JSON.stringify(response);

const textareaStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 14px',
    borderRadius: 8,
    border: '1px solid var(--border)',
    fontSize: '0.95rem',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontFamily: 'inherit',
};

/**
 * Grammaticality judgement: one sentence at a time, "correct" or "incorrect", within the per-sentence time
 * when there is one (a sentence that runs out is recorded as timed out). With the correction step on, the
 * sentences judged incorrect are then rewritten without a time limit.
 */
export default function GjtAnswer({ question, value, onChange, lang, timeAccommodation, extraTimePercent }: Props) {
    const { t } = useTranslation();
    const id = useId();
    const items = (question.gjtItems ?? []).filter((item) => item.sentence.trim() !== '');
    const response = parseGjtResponse(value);
    const seconds = accommodatedSeconds(question.gjtSecondsPerItem ?? 0, timeAccommodation, extraTimePercent);
    const index = items.findIndex((item) => !(item.id in response.judgements));
    const current = index >= 0 ? items[index] : undefined;
    const [started, setStarted] = useState(false);
    const [left, setLeft] = useState(seconds);
    const deadline = useRef(0);
    const latest = useRef({ response, onChange });
    useEffect(() => {
        latest.current = { response, onChange };
    });

    const judge = useCallback(
        (itemId: string, verdict: boolean | null) => {
            const { response: now, onChange: save } = latest.current;
            if (itemId in now.judgements) return;
            const expired = seconds > 0 && started && deadline.current > 0 && Date.now() >= deadline.current;
            save(encode({ ...now, judgements: { ...now.judgements, [itemId]: expired ? null : verdict } }));
        },
        [seconds, started]
    );

    const currentId = current?.id;
    useEffect(() => {
        if (!currentId || seconds <= 0 || !started) return;
        deadline.current = Date.now() + seconds * 1000;
        setLeft(seconds);
        const timer = setInterval(() => {
            const remaining = Math.ceil((deadline.current - Date.now()) / 1000);
            if (remaining <= 0) {
                clearInterval(timer);
                judge(currentId, null);
            } else setLeft(remaining);
        }, 200);
        return () => clearInterval(timer);
    }, [currentId, seconds, started, judge]);

    if (items.length === 0) return null;

    if (current) {
        if (seconds > 0 && !started) {
            return (
                <div data-gjt-phase="start" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <p className="text-muted text-sm" style={{ margin: 0 }}>
                        {t('tests.taking.gjt_timed_help', { seconds, total: items.length })}
                    </p>
                    <div>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setStarted(true)}>
                            {t('tests.taking.gjt_start')}
                        </button>
                    </div>
                </div>
            );
        }
        return (
            <div data-gjt-phase="judge" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p className="text-sm" style={{ margin: 0 }} role="status">
                    {t('tests.taking.gjt_item_of', { number: index + 1, total: items.length })}
                </p>
                {seconds > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="text-sm" role="timer" aria-live="off" data-gjt-timer>
                            {t('tests.taking.gjt_time_left', { seconds: left })}
                        </span>
                        <progress max={seconds} value={left} aria-hidden="true" style={{ flex: 1, maxWidth: 200 }} />
                        <span className="sr-only" aria-live="polite" data-gjt-warning>
                            {left <= 3 ? t('tests.taking.gjt_time_left', { seconds: left }) : ''}
                        </span>
                    </div>
                )}
                <p lang={lang ?? 'en'} style={{ margin: 0, fontSize: '1.1rem' }} data-gjt-sentence>
                    {current.sentence}
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary" onClick={() => judge(current.id, true)}>
                        {t('tests.taking.gjt_correct')}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => judge(current.id, false)}>
                        {t('tests.taking.gjt_incorrect')}
                    </button>
                </div>
            </div>
        );
    }

    const toRewrite = question.gjtCorrect ? items.filter((item) => response.judgements[item.id] === false) : [];
    return (
        <div data-gjt-phase="done" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ margin: 0 }} role="status">
                {t('tests.taking.gjt_done')}
            </p>
            {toRewrite.length > 0 && (
                <>
                    <p className="text-muted text-sm" style={{ margin: 0 }}>
                        {t('tests.taking.gjt_rewrite_intro')}
                    </p>
                    {toRewrite.map((item) => (
                        <div key={item.id}>
                            <label htmlFor={`${id}-${item.id}`} lang={lang ?? 'en'} style={{ fontWeight: 600 }}>
                                {item.sentence}
                            </label>
                            <textarea
                                id={`${id}-${item.id}`}
                                rows={2}
                                lang={lang ?? 'en'}
                                value={response.corrections[item.id] ?? ''}
                                onChange={(e) =>
                                    onChange(
                                        encode({
                                            ...response,
                                            corrections: { ...response.corrections, [item.id]: e.target.value },
                                        })
                                    )
                                }
                                style={textareaStyle}
                            />
                        </div>
                    ))}
                </>
            )}
        </div>
    );
}
