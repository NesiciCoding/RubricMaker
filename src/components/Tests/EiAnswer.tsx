import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMediaRecorder } from '../../hooks/useMediaRecorder';
import { useTTS } from '../../hooks/useTTS';
import { encodeAudioResponse } from '../../utils/audioResponseCode';
import { fileToDataUrl } from '../../utils/fileToDataUrl';
import { eiRecordSeconds } from '../../utils/eiImport';
import { safeAudioSrc } from '../../utils/safeMediaSrc';
import { parseEiRecordings } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
    onRecordingChange?: (recording: boolean) => void;
}

type Phase = 'ready' | 'listening' | 'recording' | 'saving';

/**
 * Elicited imitation: each sentence is played once, then recording starts by itself with a visible and
 * spoken-word cue, and stops on its own after a few seconds (or when the student presses Done). There is
 * no replay and no way back to a sentence that has a recording.
 */
export default function EiAnswer({ question, value, onChange, lang, onRecordingChange }: Props) {
    const { t } = useTranslation();
    const sentences = (question.eiSentences ?? []).filter((sentence) => sentence.audioUrl || sentence.text);
    const recordings = parseEiRecordings(value);
    const index = sentences.findIndex((sentence) => !recordings[sentence.id]);
    const current = index >= 0 ? sentences[index] : undefined;
    const recorder = useMediaRecorder();
    const tts = useTTS({ lang: lang ?? 'en', rate: 0.95 });
    const [phase, setPhase] = useState<Phase>('ready');
    const [micError, setMicError] = useState(false);
    const [left, setLeft] = useState(0);
    const latest = useRef({ recordings, onChange, current });
    const elapsed = useRef(0);
    const timer = useRef<ReturnType<typeof setInterval> | null>(null);
    const spoken = useRef(false);
    useEffect(() => {
        latest.current = { recordings, onChange, current };
    });
    const clipRef = useRef<HTMLAudioElement | null>(null);
    const disposed = useRef(false);
    useEffect(() => {
        onRecordingChange?.(phase !== 'ready');
    }, [phase, onRecordingChange]);
    const releaseRecordingFlag = useRef(onRecordingChange);
    useEffect(() => {
        releaseRecordingFlag.current = onRecordingChange;
    });
    useEffect(() => {
        disposed.current = false;
        return () => {
            disposed.current = true;
            const clip = clipRef.current;
            if (clip) {
                clip.pause();
                clip.onended = null;
                clip.onerror = null;
            }
            releaseRecordingFlag.current?.(false);
        };
    }, []);

    const finish = useCallback(async () => {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setPhase('saving');
        const target = latest.current.current;
        const result = await recorder.stop();
        if (result && target) {
            try {
                const dataUri = await fileToDataUrl(result.blob);
                const { recordings: now, onChange: save } = latest.current;
                save(
                    JSON.stringify({
                        ...now,
                        [target.id]: JSON.parse(
                            encodeAudioResponse({ dataUri, mimeType: result.mimeType, durationSec: elapsed.current })
                        ),
                    })
                );
            } catch (err) {
                console.error('Failed to encode the recording', err);
            }
        }
        setPhase('ready');
    }, [recorder]);

    const record = useCallback(async () => {
        const target = latest.current.current;
        if (!target || disposed.current) return;
        const ok = await recorder.start();
        if (disposed.current) {
            await recorder.stop();
            return;
        }
        if (!ok) {
            setMicError(true);
            setPhase('ready');
            return;
        }
        setMicError(false);
        const limit = eiRecordSeconds(target);
        elapsed.current = 0;
        setLeft(limit);
        setPhase('recording');
        timer.current = setInterval(() => {
            elapsed.current += 1;
            setLeft(Math.max(0, limit - elapsed.current));
            if (elapsed.current >= limit) void finish();
        }, 1000);
    }, [recorder, finish]);

    useEffect(
        () => () => {
            if (timer.current) clearInterval(timer.current);
        },
        []
    );

    // Text-to-speech has no "ended" callback of its own: recording starts when it goes from speaking back to idle.
    useEffect(() => {
        if (phase !== 'listening' || current?.audioUrl) return;
        if (tts.status === 'speaking') spoken.current = true;
        else if (tts.status === 'idle' && spoken.current) {
            spoken.current = false;
            void record();
        }
    }, [phase, tts.status, current, record]);

    function begin() {
        if (!current || phase !== 'ready') return;
        const clip = safeAudioSrc(current.audioUrl);
        setPhase('listening');
        if (clip) {
            const audio = new Audio(clip);
            clipRef.current = audio;
            let started = false;
            const startOnce = () => {
                if (started || disposed.current) return;
                started = true;
                void record();
            };
            audio.onended = startOnce;
            audio.onerror = startOnce;
            void audio.play().catch(startOnce);
        } else if (tts.status === 'unsupported' || !current.text) {
            void record();
        } else {
            spoken.current = false;
            tts.speak(current.text);
        }
    }

    if (sentences.length === 0) return null;
    if (!current) {
        return (
            <p style={{ margin: 0 }} role="status" data-ei-phase="done">
                {t('tests.taking.ei_done')}
            </p>
        );
    }
    return (
        <div data-ei-phase={phase} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p className="text-sm" style={{ margin: 0 }}>
                {t('tests.taking.ei_item_of', { number: index + 1, total: sentences.length })}
            </p>
            {phase === 'ready' && (
                <>
                    <p className="text-muted text-sm" style={{ margin: 0 }}>
                        {t('tests.taking.ei_help')}
                    </p>
                    {micError && (
                        <p role="alert" style={{ margin: 0, color: 'var(--red-text)' }}>
                            {t('tests.taking.ei_mic_error')}
                        </p>
                    )}
                    <div>
                        <button type="button" className="btn btn-primary" onClick={begin}>
                            {t('tests.taking.ei_listen')}
                        </button>
                    </div>
                </>
            )}
            {phase === 'listening' && (
                <p role="status" style={{ margin: 0, fontWeight: 600 }}>
                    {t('tests.taking.ei_listening')}
                </p>
            )}
            {phase === 'recording' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <p role="status" data-ei-cue style={{ margin: 0, fontWeight: 700, color: 'var(--red-text)' }}>
                        <span aria-hidden="true">● </span>
                        {t('tests.taking.ei_recording', { seconds: left })}
                    </p>
                    <div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void finish()}>
                            {t('tests.taking.ei_done_button')}
                        </button>
                    </div>
                </div>
            )}
            {phase === 'saving' && (
                <p role="status" style={{ margin: 0 }}>
                    {t('tests.taking.ei_saving')}
                </p>
            )}
        </div>
    );
}
