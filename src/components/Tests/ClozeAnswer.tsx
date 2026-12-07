import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isRichClozePrompt, renderClozeSegments } from '../../utils/clozeParse';
import ClozeRichAnswer from './ClozeRichAnswer';
import { seededShuffle } from '../../utils/seededShuffle';
import {
    activeGapWordLimit,
    clozeGapsOverLimit,
    gapAnswerOverLimit,
} from '../../../supabase/functions/_shared/testScoring';
import { clozeLines, clozeTableRows, effectiveClozeLayout } from '../../utils/clozeLayout';
import type { ClozeSegment } from '../../utils/clozeParse';
import { GapWordCount, GapWordLimitAnnouncer, GapWordLimitRule } from './GapWordLimit';
import { gapWordLimitRuleId } from '../../utils/gapWordLimit';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    code: string;
    /** Effective content language of the question (BCP-47 base code). */
    lang?: string;
}

/** Fill each gap inline; the word-bank variant adds draggable tiles above the text. */
export default function ClozeAnswer(props: Props) {
    const limit = activeGapWordLimit(props.question);
    if (!limit) return <ClozeSurface {...props} />;
    const overGaps = clozeGapsOverLimit(props.question, props.value).flatMap((over, i) => (over ? [i + 1] : []));
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <GapWordLimitRule limit={limit} questionId={props.question.id} />
            <ClozeSurface {...props} />
            <GapWordLimitAnnouncer overGaps={overGaps} />
        </div>
    );
}

function ClozeSurface({ question, value, onChange, code, lang }: Props) {
    if (isRichClozePrompt(question.prompt))
        return <ClozeRichAnswer question={question} value={value} onChange={onChange} code={code} lang={lang} />;
    if (question.type === 'cloze-bank')
        return <ClozeBankAnswer question={question} value={value} onChange={onChange} code={code} lang={lang} />;
    return <ClozeInlineAnswer question={question} value={value} onChange={onChange} code={code} lang={lang} />;
}

function ClozeBankAnswer({ question, value, onChange, code, lang }: Props) {
    const { t } = useTranslation();
    const segments = useMemo(() => renderClozeSegments(question.prompt), [question.prompt]);
    const tiles = useMemo(
        () =>
            seededShuffle(
                [
                    ...segments.flatMap((s) => (s.type === 'gap' ? s.gap.alternatives : [])),
                    ...(question.bankDistractors ?? []),
                ].filter(Boolean),
                `${code}-${question.id}-bank`
            ),
        [segments, question.bankDistractors, code, question.id]
    );
    const answers: Record<string, string> = useMemo(() => {
        try {
            return value ? (JSON.parse(value) as Record<string, string>) : {};
        } catch {
            return {};
        }
    }, [value]);
    const [selected, setSelected] = useState<number | null>(null);
    const unique = question.bankUniqueUse ?? true;

    const usedCounts = new Map<string, number>();
    Object.values(answers).forEach((text) => usedCounts.set(text, (usedCounts.get(text) ?? 0) + 1));
    const seenSoFar = new Map<string, number>();
    const tileUsed = tiles.map((text) => {
        const rank = seenSoFar.get(text) ?? 0;
        seenSoFar.set(text, rank + 1);
        return unique && rank < (usedCounts.get(text) ?? 0);
    });

    function place(gapIndex: number, tileIndex: number) {
        if (tileUsed[tileIndex]) return;
        onChange(JSON.stringify({ ...answers, [gapIndex]: tiles[tileIndex] }));
        setSelected(null);
    }

    function clear(gapIndex: number) {
        const next = { ...answers };
        delete next[gapIndex];
        onChange(JSON.stringify(next));
    }

    return (
        <div lang={lang ?? 'en'} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
                role="group"
                aria-label={t('tests.taking.cloze_bank_tiles_label')}
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: 10,
                    border: '1px dashed var(--border)',
                    borderRadius: 8,
                }}
            >
                {tiles.map((tile, i) => (
                    <button
                        key={`${tile}-${i}`}
                        type="button"
                        draggable={!tileUsed[i]}
                        disabled={tileUsed[i]}
                        aria-pressed={selected === i}
                        onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
                        onClick={() => setSelected(selected === i ? null : i)}
                        style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: selected === i ? '2px solid var(--accent)' : '1px solid var(--border)',
                            background: 'var(--bg-elevated)',
                            color: 'var(--text)',
                            opacity: tileUsed[i] ? 0.4 : 1,
                            cursor: tileUsed[i] ? 'default' : 'grab',
                        }}
                    >
                        {tile}
                    </button>
                ))}
            </div>
            <p style={{ margin: 0, fontSize: '1rem', lineHeight: 2.4, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>
                {segments.map((segment, i) => {
                    if (segment.type === 'text') return <span key={i}>{segment.text}</span>;
                    const gapIndex = segment.gap.index;
                    const current = answers[gapIndex];
                    return (
                        <button
                            key={i}
                            type="button"
                            aria-label={
                                current
                                    ? t('tests.taking.cloze_bank_gap_filled', { number: gapIndex + 1, answer: current })
                                    : t('tests.taking.cloze_bank_gap_label', { number: gapIndex + 1 })
                            }
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                                e.preventDefault();
                                const dragged = Number(e.dataTransfer.getData('text/plain'));
                                if (Number.isInteger(dragged) && tiles[dragged] !== undefined) place(gapIndex, dragged);
                            }}
                            onClick={() => {
                                if (selected !== null) place(gapIndex, selected);
                                else if (current) clear(gapIndex);
                            }}
                            style={{
                                margin: '0 4px',
                                minWidth: 80,
                                padding: '2px 10px',
                                borderRadius: 6,
                                border: '1px solid var(--border)',
                                borderBottom: '2px solid var(--accent)',
                                background: current
                                    ? 'color-mix(in srgb, var(--accent) 10%, transparent)'
                                    : 'var(--bg)',
                                color: 'var(--text)',
                            }}
                        >
                            {current || `(${gapIndex + 1})`}
                        </button>
                    );
                })}
            </p>
        </div>
    );
}

/** Dropdown options keep their authored order but never repeat: one option, one `<option>`. */
function uniqueOptions(options: string[]): string[] {
    const seen = new Set<string>();
    return options.filter((option) => {
        const key = option.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function ClozeInlineAnswer({ question, value, onChange, code, lang }: Props) {
    const { t } = useTranslation();
    const segments = useMemo(() => renderClozeSegments(question.prompt), [question.prompt]);
    const answers: Record<string, string> = useMemo(() => {
        try {
            return value ? (JSON.parse(value) as Record<string, string>) : {};
        } catch {
            return {};
        }
    }, [value]);

    function setGapAnswer(gapIndex: number, gapValue: string) {
        onChange(JSON.stringify({ ...answers, [gapIndex]: gapValue }));
    }

    const limit = activeGapWordLimit(question);
    const layout = effectiveClozeLayout(question.clozeLayout);

    const renderSegment = (segment: ClozeSegment, i: number | string): ReactNode => {
        if (segment.type === 'text') {
            return <span key={i}>{segment.text}</span>;
        }
        const gap = segment.gap;
        const current = answers[gap.index] ?? '';
        if (question.type === 'cloze-dropdown') {
            const choices = seededShuffle(uniqueOptions(gap.alternatives), `${code}-${question.id}-${gap.index}`);
            return (
                <select
                    key={i}
                    value={current}
                    aria-label={t('tests.taking.cloze_bank_gap_label', { number: gap.index + 1 })}
                    onChange={(e) => setGapAnswer(gap.index, e.target.value)}
                    style={{
                        margin: '0 4px',
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                        background: 'var(--bg)',
                        color: 'var(--text)',
                        fontSize: '0.95rem',
                    }}
                >
                    <option value="">{t('tests.taking.cloze_dropdown_placeholder')}</option>
                    {choices.map((choice) => (
                        <option key={choice} value={choice}>
                            {choice}
                        </option>
                    ))}
                </select>
            );
        }
        const over = !!limit && gapAnswerOverLimit(limit, current);
        return (
            <span key={i}>
                <input
                    type="text"
                    value={current}
                    onChange={(e) => setGapAnswer(gap.index, e.target.value)}
                    placeholder={t('tests.taking.cloze_gap_placeholder')}
                    aria-label={t('tests.taking.cloze_bank_gap_label', { number: gap.index + 1 })}
                    aria-invalid={over || undefined}
                    aria-describedby={limit ? gapWordLimitRuleId(question.id) : undefined}
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    style={{
                        margin: '0 4px',
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                        background: 'var(--bg)',
                        color: 'var(--text)',
                        fontSize: '0.95rem',
                        // The global `input[type=text] { width: 100% }` rule would otherwise stretch
                        // every gap across the whole passage, which is unreadable mid-sentence.
                        width: '10ch',
                        maxWidth: 220,
                        ...({ fieldSizing: 'content' } as object),
                        minWidth: 110,
                    }}
                />
                {limit && <GapWordCount limit={limit} text={current} />}
            </span>
        );
    };
    const line = (segments: ClozeSegment[], key: string) =>
        segments.map((segment, i) => renderSegment(segment, `${key}.${i}`));

    if (layout === 'table') {
        const [head, ...rows] = clozeTableRows(segments);
        const cellStyle: React.CSSProperties = {
            border: '1px solid var(--border)',
            padding: '4px 8px',
            verticalAlign: 'top',
        };
        return (
            <table
                lang={lang ?? 'en'}
                data-cloze-layout="table"
                style={{ borderCollapse: 'collapse', lineHeight: 2.2, color: 'var(--text)' }}
            >
                {head && rows.length > 0 && (
                    <thead>
                        <tr>
                            {head.map((cell, c) => (
                                <th
                                    key={c}
                                    scope="col"
                                    style={{ ...cellStyle, textAlign: 'left', background: 'var(--bg-panel)' }}
                                >
                                    {line(cell, `h${c}`)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                )}
                <tbody>
                    {(rows.length > 0 ? rows : head ? [head] : []).map((row, r) => (
                        <tr key={r}>
                            {row.map((cell, c) => (
                                <td key={c} style={cellStyle}>
                                    {line(cell, `${r}.${c}`)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    if (layout === 'notes') {
        return (
            <div
                lang={lang ?? 'en'}
                data-cloze-layout="notes"
                style={{
                    borderLeft: '3px solid var(--accent)',
                    background: 'var(--bg-panel)',
                    borderRadius: 6,
                    padding: '6px 14px',
                    lineHeight: 2.4,
                    color: 'var(--text)',
                }}
            >
                {clozeLines(segments).map((segmentsOnLine, l) => (
                    <div key={l}>{line(segmentsOnLine, String(l))}</div>
                ))}
            </div>
        );
    }

    return (
        <p
            lang={lang ?? 'en'}
            style={{ margin: 0, fontSize: '1rem', lineHeight: 2.4, color: 'var(--text)', whiteSpace: 'pre-wrap' }}
        >
            {segments.map((segment, i) => renderSegment(segment, i))}
        </p>
    );
}
