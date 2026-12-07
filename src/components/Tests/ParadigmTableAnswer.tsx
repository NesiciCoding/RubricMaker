import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { paradigmCellKey } from '../../../supabase/functions/_shared/testScoring';
import { withAnswer } from '../../utils/answerMap';
import { paradigmRowLabel } from '../../utils/paradigmTable';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    /** Effective content language of the question (BCP-47 base code). */
    lang?: string;
}

// Below 480px each row becomes a card with the column name beside every cell, so a four-column
// table never needs sideways scrolling on a phone.
const STACKED_STYLES = `
@media (max-width: 480px) {
    .rm-paradigm thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .rm-paradigm, .rm-paradigm tbody, .rm-paradigm tr, .rm-paradigm th, .rm-paradigm td { display: block; width: 100%; }
    .rm-paradigm tr { border: 1px solid var(--border); border-radius: 8px; margin-bottom: 8px; padding: 4px 0; }
    .rm-paradigm td, .rm-paradigm th { border-bottom: none !important; }
    .rm-paradigm td::before { content: attr(data-label); display: block; font-size: 0.8rem; color: var(--text-muted); }
}`;

/** Lexemes down the side, forms across the top; given cells are text, every other cell is a labelled input. */
export default function ParadigmTableAnswer({ question, value, onChange, lang }: Props) {
    const { t } = useTranslation();
    const answers: Record<string, string> = useMemo(() => {
        try {
            const parsed: unknown = value ? JSON.parse(value) : {};
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                ? (parsed as Record<string, string>)
                : {};
        } catch {
            return {};
        }
    }, [value]);
    const columns = question.paradigmColumns ?? [];
    const rows = question.paradigmRows ?? [];
    const cell = { padding: '6px 8px', borderBottom: '1px solid var(--border)', textAlign: 'left' as const };

    return (
        <div lang={lang ?? 'en'} style={{ overflowX: 'auto' }}>
            <style>{STACKED_STYLES}</style>
            <table className="rm-paradigm" style={{ borderCollapse: 'collapse', width: '100%', color: 'var(--text)' }}>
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
                    {rows.map((row, r) => {
                        const rowLabel =
                            paradigmRowLabel(row, columns) || t('tests.taking.paradigm_row', { number: r + 1 });
                        return (
                            <tr key={row.id}>
                                {columns.map((column, c) => {
                                    const label = column.label || t('tests.taking.paradigm_column', { number: c + 1 });
                                    const given = row.cells?.[column.id]?.given;
                                    if (given !== undefined) {
                                        return (
                                            <td key={column.id} data-label={label} style={{ ...cell, fontWeight: 600 }}>
                                                {given}
                                            </td>
                                        );
                                    }
                                    const key = paradigmCellKey(row.id, column.id);
                                    return (
                                        <td key={column.id} data-label={label} style={cell}>
                                            <input
                                                type="text"
                                                autoComplete="off"
                                                autoCapitalize="off"
                                                spellCheck={false}
                                                aria-label={t('tests.taking.paradigm_cell', {
                                                    column: label,
                                                    row: rowLabel,
                                                })}
                                                value={answers[key] ?? ''}
                                                onChange={(e) =>
                                                    onChange(JSON.stringify(withAnswer(answers, key, e.target.value)))
                                                }
                                                style={{ width: '100%', minWidth: 80 }}
                                            />
                                        </td>
                                    );
                                })}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
