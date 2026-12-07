import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
    paradigmCellKey,
    paradigmGapStates,
    paradigmGaps,
    type ParadigmGapState,
} from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';
import type { PartCreditChoices } from '../../utils/answerKeyParts';
import PartCreditButton from './PartCreditButton';

const TONES: Record<ParadigmGapState, string> = {
    right: 'var(--green)',
    wrong: 'var(--red)',
    'near-miss': 'var(--yellow)',
    empty: 'var(--border)',
};

interface Props {
    question: TestQuestion;
    /** The stored student response; omit it to show the key instead. */
    response?: string;
    /** Credit (0 or 1) the teacher chose per cell key, shown instead of the auto-score for that cell. */
    partCredits?: PartCreditChoices;
    /** Makes answered cells the auto-score did not accept clickable, so the teacher can accept them. */
    onPartClick?: (partId: string, currentCredit: number) => void;
}

/**
 * A paradigm-table answer as a table: given cells plain, each gap with what the student wrote,
 * tinted by its verdict. A near miss, the reason the answer was queued, is also marked in text, so
 * the teacher sees which cells to check without relying on colour.
 */
export default function ParadigmResponseTable({ question, response, partCredits, onPartClick }: Props) {
    const { t } = useTranslation();
    const columns = question.paradigmColumns ?? [];
    const gaps = paradigmGaps(question);
    const states = response === undefined ? [] : paradigmGapStates(question, response);
    const stateByKey = new Map(gaps.map((gap, i) => [gap.key, { state: states[i], accept: gap.accept }]));
    let answers: Record<string, unknown> = {};
    if (response !== undefined) {
        try {
            const parsed: unknown = JSON.parse(response);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
                answers = parsed as Record<string, unknown>;
        } catch {
            answers = {};
        }
    }
    const cell: CSSProperties = { padding: '3px 8px', border: '1px solid var(--border)', textAlign: 'left' };

    return (
        <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem', color: 'var(--text)' }}>
                <thead>
                    <tr>
                        {columns.map((column, i) => (
                            <th key={column.id} scope="col" style={cell}>
                                {column.label || t('tests.taking.paradigm_column', { number: i + 1 })}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {(question.paradigmRows ?? []).map((row) => (
                        <tr key={row.id}>
                            {columns.map((column) => {
                                const given = row.cells?.[column.id]?.given;
                                if (given !== undefined) {
                                    return (
                                        <td key={column.id} style={{ ...cell, color: 'var(--text-muted)' }}>
                                            {given}
                                        </td>
                                    );
                                }
                                const key = paradigmCellKey(row.id, column.id);
                                const info = stateByKey.get(key);
                                if (response === undefined) {
                                    return (
                                        <td key={column.id} style={{ ...cell, fontWeight: 600 }}>
                                            {info?.accept.join(' / ') || '?'}
                                        </td>
                                    );
                                }
                                const raw = answers[key];
                                const typed = typeof raw === 'string' ? raw.trim() : '';
                                const autoState = info?.state ?? 'empty';
                                const chosen = partCredits?.[key];
                                const state: ParadigmGapState =
                                    chosen === undefined ? autoState : chosen >= 1 ? 'right' : 'wrong';
                                const clickable = !!onPartClick && typed !== '' && autoState !== 'right';
                                const answer = (
                                    <>
                                        {typed || '___'}
                                        {state === 'near-miss' && (
                                            <span style={{ fontWeight: 400 }}>
                                                {' '}
                                                ({t('tests.queue.cell_near_miss')})
                                            </span>
                                        )}
                                    </>
                                );
                                return (
                                    <td
                                        key={column.id}
                                        data-cell-state={state}
                                        style={{
                                            ...cell,
                                            fontWeight: 600,
                                            background: `color-mix(in srgb, ${TONES[state]} 22%, transparent)`,
                                            borderStyle: state === 'empty' ? 'dashed' : 'solid',
                                        }}
                                    >
                                        {clickable ? (
                                            <PartCreditButton
                                                credit={chosen ?? 0}
                                                hint={t('tests.queue.cell_click_hint')}
                                                style={{
                                                    background: 'transparent',
                                                    border: 'none',
                                                    padding: 0,
                                                    color: 'inherit',
                                                    textAlign: 'left',
                                                }}
                                                onClick={() => onPartClick(key, chosen ?? 0)}
                                            >
                                                {answer}
                                            </PartCreditButton>
                                        ) : (
                                            answer
                                        )}
                                        {(state === 'wrong' || state === 'near-miss' || state === 'empty') &&
                                            info &&
                                            info.accept.length > 0 && (
                                                <span
                                                    className="text-xs"
                                                    style={{
                                                        display: 'block',
                                                        fontWeight: 400,
                                                        color: 'var(--text-muted)',
                                                    }}
                                                >
                                                    {t('tests.queue.cell_expected', {
                                                        answer: info.accept.join(' / '),
                                                    })}
                                                </span>
                                            )}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
