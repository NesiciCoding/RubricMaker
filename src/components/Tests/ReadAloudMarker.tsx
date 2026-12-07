import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MiscueCode, ReadingMark, TestQuestion } from '../../types';
import {
    READ_ALOUD_DEFAULT_SECONDS,
    readAloudMeasures,
    readAloudWords,
} from '../../../supabase/functions/_shared/testScoring';
import { parseAudioResponse } from '../../utils/audioResponseCode';
import { withReadingMark } from '../../utils/readAloud';
import { safeAudioSrc } from '../../utils/safeMediaSrc';
import { PART_TONES } from './partVerdict';

interface Props {
    question: TestQuestion;
    response?: string;
    marks: ReadingMark[];
    lastWordIndex?: number;
    /** Leave out to show the marks read-only. */
    onChange?: (marks: ReadingMark[], lastWordIndex: number | undefined) => void;
}

type Action = MiscueCode | 'clear' | 'stop';

const ACTIONS: { action: Action; key: string }[] = [
    { action: 'sub', key: 's' },
    { action: 'omit', key: 'o' },
    { action: 'insert', key: 'i' },
    { action: 'self-correct', key: 'c' },
    { action: 'clear', key: 'x' },
    { action: 'stop', key: 'e' },
];

const LABEL_KEYS: Record<Action, string> = {
    sub: 'tests.read_aloud.code_sub',
    omit: 'tests.read_aloud.code_omit',
    insert: 'tests.read_aloud.code_insert',
    'self-correct': 'tests.read_aloud.code_self_correct',
    clear: 'tests.read_aloud.code_clear',
    stop: 'tests.read_aloud.code_stop',
};

/**
 * The passage as words the teacher marks while listening back: substitution, omission, insertion after
 * a word, self-correction, and where the student stopped. Arrow keys move between words and a letter
 * per code marks the selected one; accuracy and words correct per minute follow by rule.
 */
export default function ReadAloudMarker({ question, response, marks, lastWordIndex, onChange }: Props) {
    const { t } = useTranslation();
    const words = readAloudWords(question.readAloudPassage ?? '');
    const audio = parseAudioResponse(response);
    const [selected, setSelected] = useState(0);
    const [playingIndex, setPlayingIndex] = useState<number | null>(null);
    const wordRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const measures = readAloudMeasures(question.readAloudPassage ?? '', marks, {
        lastWordIndex,
        durationSec: audio?.durationSec,
        timeLimitSec: question.readAloudTimeLimit ?? READ_ALOUD_DEFAULT_SECONDS,
    });
    const last = lastWordIndex ?? words.length - 1;
    const codeAt = new Map(marks.filter((m) => m.code !== 'insert').map((m) => [m.wordIndex, m.code]));
    const insertAfter = new Set(marks.filter((m) => m.code === 'insert').map((m) => m.wordIndex));

    const apply = (action: Action, index = selected) => {
        if (!onChange) return;
        if (action === 'stop') {
            onChange(marks, index >= words.length - 1 ? undefined : index);
            return;
        }
        onChange(withReadingMark(marks, index, action), lastWordIndex);
    };
    const focus = (index: number) => {
        const next = Math.max(0, Math.min(words.length - 1, index));
        setSelected(next);
        wordRefs.current[next]?.focus();
    };
    const onKeyDown = (event: React.KeyboardEvent, index: number) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault();
            focus(index + 1);
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault();
            focus(index - 1);
        } else if (event.key === 'Home') {
            event.preventDefault();
            focus(0);
        } else if (event.key === 'End') {
            event.preventDefault();
            focus(words.length - 1);
        } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
            const hit = ACTIONS.find((a) => a.key === event.key.toLowerCase());
            if (hit && onChange) {
                event.preventDefault();
                apply(hit.action, index);
            }
        }
    };
    const levelTone = {
        independent: PART_TONES.correct,
        instructional: PART_TONES.partial,
        frustration: PART_TONES.wrong,
    };

    return (
        <div data-read-aloud-marker style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {safeAudioSrc(audio?.dataUri) ? (
                <audio
                    controls
                    src={safeAudioSrc(audio?.dataUri)}
                    style={{ width: '100%' }}
                    aria-label={t('tests.read_aloud.recording_label')}
                    onTimeUpdate={(e) => {
                        const el = e.currentTarget;
                        const span = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : audio?.durationSec;
                        setPlayingIndex(span ? Math.min(last, Math.floor((el.currentTime / span) * (last + 1))) : null);
                    }}
                    onEnded={() => setPlayingIndex(null)}
                />
            ) : (
                <p className="text-muted text-sm" style={{ margin: 0 }}>
                    {t('tests.read_aloud.no_recording')}
                </p>
            )}
            {onChange && (
                <div
                    role="toolbar"
                    aria-label={t('tests.read_aloud.toolbar_label')}
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}
                >
                    {ACTIONS.map(({ action, key }) => (
                        <button
                            key={action}
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-keyshortcuts={key.toUpperCase()}
                            onClick={() => apply(action)}
                        >
                            {t(LABEL_KEYS[action])} <kbd>{key.toUpperCase()}</kbd>
                        </button>
                    ))}
                </div>
            )}
            <div
                lang={question.contentLanguage ?? 'en'}
                aria-label={t('tests.read_aloud.passage_label')}
                role="group"
                style={{ lineHeight: 2.2, border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px' }}
            >
                {words.map((word, index) => {
                    const code = codeAt.get(index);
                    const beyond = index > last;
                    const describe = [
                        code ? t(LABEL_KEYS[code]) : '',
                        insertAfter.has(index) ? t('tests.read_aloud.inserted_after') : '',
                        index === last && lastWordIndex !== undefined ? t('tests.read_aloud.stopped_here') : '',
                    ].filter(Boolean);
                    return (
                        <span key={index}>
                            {index === 0 && insertAfter.has(-1) && <span aria-hidden="true">^ </span>}
                            <button
                                ref={(el) => {
                                    wordRefs.current[index] = el;
                                }}
                                type="button"
                                data-word-index={index}
                                data-miscue={code}
                                tabIndex={index === selected ? 0 : -1}
                                aria-pressed={index === selected}
                                aria-label={describe.length > 0 ? `${word} (${describe.join(', ')})` : word}
                                onClick={() => setSelected(index)}
                                onKeyDown={(e) => onKeyDown(e, index)}
                                style={{
                                    border: 'none',
                                    background: index === selected ? 'var(--accent-soft)' : 'transparent',
                                    color: 'var(--text)',
                                    opacity: beyond ? 0.45 : 1,
                                    padding: '0 2px',
                                    font: 'inherit',
                                    cursor: 'pointer',
                                    borderRadius: 4,
                                    textDecoration:
                                        code === 'omit'
                                            ? 'line-through'
                                            : code === 'sub'
                                              ? 'underline wavy'
                                              : undefined,
                                    textDecorationColor:
                                        code === 'omit' || code === 'sub' ? PART_TONES.wrong : undefined,
                                    boxShadow: playingIndex === index ? 'inset 0 -2px 0 var(--accent)' : undefined,
                                }}
                            >
                                {word}
                                {code === 'self-correct' && (
                                    <sup aria-hidden="true" style={{ color: PART_TONES.correct, fontWeight: 700 }}>
                                        SC
                                    </sup>
                                )}
                            </button>
                            {insertAfter.has(index) && (
                                <span aria-hidden="true" style={{ color: PART_TONES.wrong, fontWeight: 700 }}>
                                    {' '}
                                    ^
                                </span>
                            )}
                            {index === last && lastWordIndex !== undefined && (
                                <span aria-hidden="true" style={{ fontWeight: 700 }}>
                                    {' '}
                                    ‖
                                </span>
                            )}{' '}
                        </span>
                    );
                })}
            </div>
            <dl
                data-read-aloud-measures
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                    gap: 8,
                    margin: 0,
                }}
            >
                {[
                    ['tests.read_aloud.words_read', String(measures.attempted)],
                    ['tests.read_aloud.errors', String(measures.errors)],
                    ['tests.read_aloud.self_corrections', String(measures.selfCorrections)],
                    ['tests.read_aloud.accuracy', `${Math.round(measures.accuracy * 100)}%`],
                    ['tests.read_aloud.wcpm', measures.wcpm === null ? '—' : String(Math.round(measures.wcpm))],
                ].map(([label, value]) => (
                    <div key={label}>
                        <dt className="text-muted text-xs">{t(label)}</dt>
                        <dd style={{ margin: 0, fontWeight: 700 }}>{value}</dd>
                    </div>
                ))}
                <div>
                    <dt className="text-muted text-xs">{t('tests.read_aloud.level')}</dt>
                    <dd
                        style={{ margin: 0, fontWeight: 700, color: levelTone[measures.level] }}
                        data-reading-level={measures.level}
                    >
                        {t(`tests.read_aloud.level_${measures.level}`)}
                    </dd>
                </div>
            </dl>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.read_aloud.norms_note')}
            </p>
        </div>
    );
}
