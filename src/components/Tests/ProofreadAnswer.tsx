import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    PROOF_TEXT_SYMBOLS,
    parseProofPassage,
    parseProofResponse,
    type ProofMarkPlaced,
} from '../../../supabase/functions/_shared/testScoring';
import { getSymbol, type ProofMarkId } from '../../data/proofMarks';
import MarkGlyph from '../Editor/MarkGlyph';
import ProofMarkPalette from '../Editor/ProofMarkPalette';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    /** Effective content language of the question (BCP-47 base code). */
    lang?: string;
}

interface Token {
    text: string;
    from: number;
    to: number;
}

const TOKEN_PATTERN = /[\p{L}\p{N}'’-]+|\S/gu;

/** Mark the errors in the passage with the same symbols a teacher uses on an essay. */
export default function ProofreadAnswer({ question, value, onChange, lang }: Props) {
    const { t } = useTranslation();
    const text = useMemo(() => parseProofPassage(question.proofPassage ?? '').text, [question.proofPassage]);
    const tokens = useMemo<Token[]>(
        () =>
            [...text.matchAll(TOKEN_PATTERN)].map((m) => ({
                text: m[0],
                from: m.index ?? 0,
                to: (m.index ?? 0) + m[0].length,
            })),
        [text]
    );
    const marks = useMemo(() => parseProofResponse(value), [value]);
    const [anchor, setAnchor] = useState<number | null>(null);
    const [focus, setFocus] = useState<number | null>(null);
    const [rangeMode, setRangeMode] = useState(false);

    const selected = anchor === null || focus === null ? null : [Math.min(anchor, focus), Math.max(anchor, focus)];

    function save(next: ProofMarkPlaced[]) {
        onChange(next.length > 0 ? JSON.stringify({ marks: next, text }) : '');
    }

    function pick(index: number, extend: boolean) {
        if (extend && anchor !== null) setFocus(index);
        else {
            setAnchor(index);
            setFocus(index);
        }
    }

    function place(symbolId: ProofMarkId) {
        if (!selected) return;
        const from = tokens[selected[0]].from;
        const to = tokens[selected[1]].to;
        save([...marks, { from, to, symbolId }]);
        setAnchor(null);
        setFocus(null);
    }

    function marksOn(token: Token): number {
        return marks.filter((m) => m.from < token.to && m.to > token.from).length;
    }

    let cursor = 0;
    const body: React.ReactNode[] = [];
    tokens.forEach((token, index) => {
        if (token.from > cursor) body.push(<span key={`gap-${index}`}>{text.slice(cursor, token.from)}</span>);
        cursor = token.to;
        const isSelected = !!selected && index >= selected[0] && index <= selected[1];
        const count = marksOn(token);
        body.push(
            <button
                key={`t-${index}`}
                type="button"
                aria-pressed={isSelected}
                data-proof-token={index}
                data-marked={count > 0 ? '' : undefined}
                onClick={(event) => pick(index, event.shiftKey || rangeMode)}
                style={{
                    padding: '1px 1px',
                    margin: 0,
                    borderRadius: 3,
                    border: isSelected ? '1px solid var(--accent)' : '1px solid transparent',
                    background: isSelected ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : 'transparent',
                    color: 'var(--text)',
                    textDecoration: count > 0 ? 'underline wavy var(--red-text)' : 'none',
                    font: 'inherit',
                    cursor: 'pointer',
                }}
            >
                {token.text}
            </button>
        );
    });
    if (cursor < text.length) body.push(<span key="tail">{text.slice(cursor)}</span>);

    return (
        <div>
            <p className="text-muted text-sm" style={{ margin: '0 0 8px' }}>
                {t('tests.taking.proofread_instruction')}
            </p>
            <p
                lang={lang ?? 'en'}
                style={{ margin: '0 0 10px', lineHeight: 2.2, color: 'var(--text)', whiteSpace: 'pre-wrap' }}
            >
                {body}
            </p>
            <div style={{ margin: '0 0 8px' }}>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    aria-pressed={rangeMode}
                    onClick={() => setRangeMode((on) => !on)}
                >
                    {t('tests.taking.proofread_range_mode')}
                </button>
            </div>
            <ProofMarkPalette
                onPlaceMark={place}
                enabled={selected !== null}
                disabledReason={t('tests.taking.proofread_need_selection')}
            />
            {marks.length > 0 && (
                <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 6 }}>
                    {marks.map((mark, i) => {
                        const symbol = getSymbol(mark.symbolId);
                        const label = t(symbol.labelKey);
                        const needsText = PROOF_TEXT_SYMBOLS.includes(mark.symbolId);
                        const fragment = text.slice(mark.from, mark.to);
                        return (
                            <li
                                key={i}
                                data-proof-mark
                                style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
                            >
                                <MarkGlyph id={symbol.glyph} size={18} />
                                <span>
                                    {label}: <q lang={lang ?? 'en'}>{fragment}</q>
                                </span>
                                {needsText && (
                                    <input
                                        type="text"
                                        value={mark.text ?? ''}
                                        lang={lang ?? 'en'}
                                        aria-label={t('tests.taking.proofread_correction', { text: fragment })}
                                        placeholder={t('tests.taking.proofread_correction_placeholder')}
                                        onChange={(e) =>
                                            save(
                                                marks.map((m, j) =>
                                                    j === i ? { ...m, text: e.target.value || undefined } : m
                                                )
                                            )
                                        }
                                        style={{ width: 160, padding: '2px 6px' }}
                                    />
                                )}
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => save(marks.filter((_, j) => j !== i))}
                                    aria-label={t('tests.taking.proofread_remove', { text: fragment })}
                                >
                                    {t('tests.taking.proofread_remove_short')}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
