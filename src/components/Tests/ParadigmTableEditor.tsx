import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ClipboardPaste, Plus, SquareDashed, Type, X } from 'lucide-react';
import { nanoid } from '../../utils/nanoid';
import { defaultParadigmRow } from '../../utils/questionTypeDefaults';
import { acceptText, paradigmRowLabel, parseAcceptText, parseParadigmBlock } from '../../utils/paradigmTable';
import type { ParadigmCell, ParadigmRow, TestQuestion } from '../../types';
import AnswerToleranceFields from './AnswerToleranceFields';
import HelpPopover from './HelpPopover';
import PartGrammarTags from './PartGrammarTags';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
    partialCreditToggle: React.ReactNode;
}

function move<T>(list: T[], from: number, to: number): T[] {
    if (to < 0 || to >= list.length) return list;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
}

export default function ParadigmTableEditor({ question, update, partialCreditToggle }: Props) {
    const { t } = useTranslation();
    const columns = question.paradigmColumns ?? [];
    const rows = question.paradigmRows ?? [];
    const [pasting, setPasting] = useState(false);
    const [block, setBlock] = useState('');
    const id = question.id;

    const setRows = (paradigmRows: ParadigmRow[]) => update({ paradigmRows });
    const setCell = (rowId: string, columnId: string, cell: ParadigmCell) =>
        setRows(rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [columnId]: cell } } : r)));
    const removeColumn = (columnId: string) =>
        update({
            paradigmColumns: columns.filter((c) => c.id !== columnId),
            paradigmRows: rows.map((r) => {
                const { [columnId]: _removed, ...cells } = r.cells;
                return { ...r, cells };
            }),
        });
    const addColumn = () => {
        const column = { id: nanoid(), label: '' };
        update({
            paradigmColumns: [...columns, column],
            paradigmRows: rows.map((r) => ({ ...r, cells: { ...r.cells, [column.id]: {} } })),
        });
    };
    const applyBlock = () => {
        const parsed = parseParadigmBlock(block);
        if (!parsed) return;
        update({ paradigmColumns: parsed.columns, paradigmRows: parsed.rows });
        setBlock('');
        setPasting(false);
    };
    const parsedBlock = block.trim() ? parseParadigmBlock(block) : null;
    const cellStyle = { padding: 4, verticalAlign: 'top' as const };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span>
                {t('tests.paradigm_table_label')}{' '}
                <HelpPopover title={t('tests.help.paradigm_table_teacher_title')}>
                    {t('tests.help.paradigm_table_teacher_body')}
                </HelpPopover>
            </span>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.paradigm_table_hint')}
            </p>
            <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', color: 'var(--text)' }}>
                    <thead>
                        <tr>
                            {columns.map((column, c) => (
                                <th key={column.id} scope="col" style={cellStyle}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                        <input
                                            type="text"
                                            value={column.label}
                                            onChange={(e) =>
                                                update({
                                                    paradigmColumns: columns.map((col) =>
                                                        col.id === column.id ? { ...col, label: e.target.value } : col
                                                    ),
                                                })
                                            }
                                            placeholder={t('tests.paradigm_column_placeholder')}
                                            aria-label={t('tests.paradigm_column_name', { number: c + 1 })}
                                            style={{ minWidth: 100, fontWeight: 600 }}
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-icon btn-sm"
                                            aria-label={t('tests.paradigm_move_column_left', { number: c + 1 })}
                                            disabled={c === 0}
                                            onClick={() => update({ paradigmColumns: move(columns, c, c - 1) })}
                                        >
                                            <ArrowLeft size={12} />
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-icon btn-sm"
                                            aria-label={t('tests.paradigm_move_column_right', { number: c + 1 })}
                                            disabled={c === columns.length - 1}
                                            onClick={() => update({ paradigmColumns: move(columns, c, c + 1) })}
                                        >
                                            <ArrowRight size={12} />
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-icon btn-sm"
                                            aria-label={t('tests.paradigm_remove_column', { number: c + 1 })}
                                            style={{ color: 'var(--red-text)' }}
                                            disabled={columns.length <= 2}
                                            onClick={() => removeColumn(column.id)}
                                        >
                                            <X size={12} />
                                        </button>
                                    </div>
                                </th>
                            ))}
                            <th scope="col" style={cellStyle}>
                                <span className="sr-only">{t('tests.paradigm_row_actions')}</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row, r) => {
                            const rowName = paradigmRowLabel(row, columns) || String(r + 1);
                            return (
                                <tr key={row.id}>
                                    {columns.map((column, c) => {
                                        const cell = row.cells?.[column.id];
                                        const given = cell?.given !== undefined;
                                        const where = {
                                            column: column.label || String(c + 1),
                                            row: rowName,
                                        };
                                        return (
                                            <td key={column.id} style={cellStyle}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                                    <CellInput
                                                        given={given}
                                                        cell={cell}
                                                        label={t(
                                                            given
                                                                ? 'tests.paradigm_given_cell'
                                                                : 'tests.paradigm_gap_cell',
                                                            where
                                                        )}
                                                        placeholder={
                                                            given ? undefined : t('tests.paradigm_gap_placeholder')
                                                        }
                                                        onChange={(next) => setCell(row.id, column.id, next)}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        aria-label={t(
                                                            given
                                                                ? 'tests.paradigm_make_gap'
                                                                : 'tests.paradigm_make_given',
                                                            where
                                                        )}
                                                        title={t(
                                                            given
                                                                ? 'tests.paradigm_make_gap'
                                                                : 'tests.paradigm_make_given',
                                                            where
                                                        )}
                                                        onClick={() =>
                                                            setCell(
                                                                row.id,
                                                                column.id,
                                                                given
                                                                    ? { accept: parseAcceptText(cell?.given ?? '') }
                                                                    : { given: (cell?.accept ?? [])[0] ?? '' }
                                                            )
                                                        }
                                                    >
                                                        {given ? <Type size={12} /> : <SquareDashed size={12} />}
                                                    </button>
                                                </div>
                                            </td>
                                        );
                                    })}
                                    <td style={cellStyle}>
                                        <div style={{ display: 'flex', gap: 2 }}>
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-icon btn-sm"
                                                aria-label={t('tests.paradigm_move_row_up', { row: rowName })}
                                                disabled={r === 0}
                                                onClick={() => setRows(move(rows, r, r - 1))}
                                            >
                                                <ArrowUp size={12} />
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-icon btn-sm"
                                                aria-label={t('tests.paradigm_move_row_down', { row: rowName })}
                                                disabled={r === rows.length - 1}
                                                onClick={() => setRows(move(rows, r, r + 1))}
                                            >
                                                <ArrowDown size={12} />
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-icon btn-sm"
                                                aria-label={t('tests.paradigm_remove_row', { row: rowName })}
                                                style={{ color: 'var(--red-text)' }}
                                                disabled={rows.length <= 1}
                                                onClick={() => setRows(rows.filter((x) => x.id !== row.id))}
                                            >
                                                <X size={12} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setRows([...rows, defaultParadigmRow(columns)])}
                >
                    <Plus size={14} /> {t('tests.paradigm_add_row')}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addColumn}>
                    <Plus size={14} /> {t('tests.paradigm_add_column')}
                </button>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    aria-expanded={pasting}
                    aria-controls={`paradigm-paste-${id}`}
                    onClick={() => setPasting(!pasting)}
                >
                    <ClipboardPaste size={14} /> {t('tests.paradigm_paste')}
                </button>
            </div>
            {pasting && (
                <div id={`paradigm-paste-${id}`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label htmlFor={`paradigm-paste-text-${id}`}>{t('tests.paradigm_paste_label')}</label>
                    <textarea
                        id={`paradigm-paste-text-${id}`}
                        rows={5}
                        value={block}
                        onChange={(e) => setBlock(e.target.value)}
                        placeholder={'infinitive\tpast simple\tpast participle\ngo\twent\tgone\nbe\twas|were\tbeen'}
                        aria-describedby={`paradigm-paste-hint-${id}`}
                    />
                    <p id={`paradigm-paste-hint-${id}`} className="text-muted text-xs" style={{ margin: 0 }}>
                        {t('tests.paradigm_paste_hint')}
                    </p>
                    <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ alignSelf: 'flex-start' }}
                        disabled={!parsedBlock}
                        onClick={applyBlock}
                    >
                        {parsedBlock
                            ? t('tests.paradigm_paste_apply', { count: parsedBlock.rows.length })
                            : t('tests.paradigm_paste_apply_empty')}
                    </button>
                </div>
            )}
            <label htmlFor={`paradigm-scoring-${id}`}>{t('tests.paradigm_scoring_label')}</label>
            <select
                id={`paradigm-scoring-${id}`}
                value={question.paradigmScoring ?? 'per-cell'}
                onChange={(e) => update({ paradigmScoring: e.target.value === 'per-row' ? 'per-row' : undefined })}
                style={{ width: 'auto' }}
            >
                <option value="per-cell">{t('tests.paradigm_scoring_per_cell')}</option>
                <option value="per-row">{t('tests.paradigm_scoring_per_row')}</option>
            </select>
            <PartGrammarTags
                question={question}
                title={t('tests.part_grammar_paradigm_title')}
                parts={columns.map((column, c) => ({
                    key: column.id,
                    label: column.label || String(c + 1),
                    grammarItemId: column.grammarItemId,
                }))}
                onChange={(columnId, grammarItemId) =>
                    update({
                        paradigmColumns: columns.map((col) => (col.id === columnId ? { ...col, grammarItemId } : col)),
                    })
                }
            />
            <AnswerToleranceFields
                value={question.answerTolerance}
                onChange={(answerTolerance) => update({ answerTolerance })}
            />
            {partialCreditToggle}
        </div>
    );
}

/**
 * A given cell holds its text; a gap holds its accepted answers as "was | were". The gap's text is
 * kept locally while typing, so a half-typed "was |" is not tidied away before the next answer.
 */
function CellInput({
    given,
    cell,
    label,
    placeholder,
    onChange,
}: {
    given: boolean;
    cell: ParadigmCell | undefined;
    label: string;
    placeholder?: string;
    onChange: (cell: ParadigmCell) => void;
}) {
    const stored = given ? (cell?.given ?? '') : acceptText(cell);
    const [draft, setDraft] = useState(stored);
    const [lastStored, setLastStored] = useState(stored);
    if (stored !== lastStored) {
        setLastStored(stored);
        if (given || acceptText({ accept: parseAcceptText(draft) }) !== stored) setDraft(stored);
    }
    return (
        <input
            type="text"
            value={draft}
            aria-label={label}
            placeholder={placeholder}
            onChange={(e) => {
                setDraft(e.target.value);
                onChange(given ? { given: e.target.value } : { accept: parseAcceptText(e.target.value) });
            }}
            style={{
                minWidth: 100,
                borderStyle: given ? 'solid' : 'dashed',
                fontWeight: given ? 600 : 400,
            }}
        />
    );
}
