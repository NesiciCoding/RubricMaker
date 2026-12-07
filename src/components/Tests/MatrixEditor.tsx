import { Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { nanoid } from '../../utils/nanoid';
import { defaultMatrixColumns, defaultMatrixRows } from '../../utils/questionTypeDefaults';
import { withMatrixMultiSelect } from '../../utils/matrixMultiSelect';
import type { MatrixRow, TestQuestion } from '../../types';
import HelpPopover from './HelpPopover';

export { defaultMatrixColumns, defaultMatrixRows };

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
    partialCreditToggle: React.ReactNode;
}

export default function MatrixEditor({ question, update, partialCreditToggle }: Props) {
    const { t } = useTranslation();
    const columns = question.matrixColumns ?? [];
    const rows = question.matrixRows ?? [];
    const multi = !!question.matrixMultiSelect;
    const toggleKey = (row: MatrixRow, columnId: string) => {
        const key = row.correctColumnIds ?? [];
        setRow(row.id, {
            correctColumnIds: key.includes(columnId) ? key.filter((id) => id !== columnId) : [...key, columnId],
        });
    };

    const setColumn = (id: string, text: string) =>
        update({ matrixColumns: columns.map((c) => (c.id === id ? { ...c, text } : c)) });
    const removeColumn = (id: string) => {
        const remaining = columns.filter((c) => c.id !== id);
        update({
            matrixColumns: remaining,
            matrixRows: rows.map((r) => {
                const next = r.correctColumnId === id ? { ...r, correctColumnId: remaining[0].id } : r;
                return next.correctColumnIds
                    ? { ...next, correctColumnIds: next.correctColumnIds.filter((c) => c !== id) }
                    : next;
            }),
        });
    };
    const setRow = (id: string, patch: Partial<MatrixRow>) =>
        update({ matrixRows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label>
                    {t('tests.matrix_columns_label')}{' '}
                    <HelpPopover title={t('tests.help.matrix_teacher_title')}>
                        {t('tests.help.matrix_teacher_body')}
                    </HelpPopover>
                </label>
                {columns.map((col) => (
                    <div key={col.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                            type="text"
                            value={col.text}
                            onChange={(e) => setColumn(col.id, e.target.value)}
                            placeholder={t('tests.matrix_column_placeholder')}
                            aria-label={t('tests.matrix_column_placeholder')}
                            style={{ flex: 1 }}
                        />
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={t('tests.remove_option')}
                            style={{ color: 'var(--red-text)' }}
                            disabled={columns.length <= 2}
                            onClick={() => removeColumn(col.id)}
                        >
                            <X size={14} />
                        </button>
                    </div>
                ))}
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => update({ matrixColumns: [...columns, { id: nanoid(), text: '' }] })}
                >
                    <Plus size={14} /> {t('tests.matrix_add_column')}
                </button>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <input
                    type="checkbox"
                    checked={multi}
                    onChange={(e) => update(withMatrixMultiSelect(question, e.target.checked))}
                    style={{ accentColor: 'var(--accent)' }}
                />
                {t('tests.matrix_multi_select')}
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label>{t(multi ? 'tests.matrix_rows_multi_label' : 'tests.matrix_rows_label')}</label>
                {rows.map((row) => (
                    <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                            type="text"
                            value={row.text}
                            onChange={(e) => setRow(row.id, { text: e.target.value })}
                            placeholder={t('tests.matrix_row_placeholder')}
                            aria-label={t('tests.matrix_row_placeholder')}
                            style={{ flex: 1, minWidth: 0 }}
                        />
                        {multi ? (
                            <div
                                role="group"
                                aria-label={t('tests.matrix_row_answers_label')}
                                style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxWidth: '50%', flexShrink: 0 }}
                            >
                                {columns.map((col, i) => (
                                    <label
                                        key={col.id}
                                        style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.85rem' }}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={(row.correctColumnIds ?? []).includes(col.id)}
                                            onChange={() => toggleKey(row, col.id)}
                                            style={{ accentColor: 'var(--accent)' }}
                                        />
                                        {col.text || `#${i + 1}`}
                                    </label>
                                ))}
                            </div>
                        ) : (
                            <select
                                value={row.correctColumnId}
                                onChange={(e) => setRow(row.id, { correctColumnId: e.target.value })}
                                aria-label={t('tests.matrix_row_answer_label')}
                                style={{ width: 'auto', maxWidth: '40%', flexShrink: 0 }}
                            >
                                {columns.map((col, i) => (
                                    <option key={col.id} value={col.id}>
                                        {col.text || `#${i + 1}`}
                                    </option>
                                ))}
                            </select>
                        )}
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={t('tests.remove_option')}
                            style={{ color: 'var(--red-text)' }}
                            disabled={rows.length <= 1}
                            onClick={() => update({ matrixRows: rows.filter((r) => r.id !== row.id) })}
                        >
                            <X size={14} />
                        </button>
                    </div>
                ))}
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                        update({
                            matrixRows: [
                                ...rows,
                                {
                                    id: nanoid(),
                                    text: '',
                                    correctColumnId: columns[0]?.id ?? '',
                                    ...(multi ? { correctColumnIds: [] } : {}),
                                },
                            ],
                        })
                    }
                >
                    <Plus size={14} /> {t('tests.matrix_add_row')}
                </button>
            </div>
            {multi && question.partialCredit !== false && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor={`matrix-scoring-${question.id}`}>{t('tests.matrix_scoring_label')}</label>
                    <select
                        id={`matrix-scoring-${question.id}`}
                        value={question.matrixScoring ?? 'per-cell'}
                        onChange={(e) =>
                            update({ matrixScoring: e.target.value === 'per-row' ? 'per-row' : undefined })
                        }
                    >
                        <option value="per-cell">{t('tests.matrix_scoring_per_cell')}</option>
                        <option value="per-row">{t('tests.matrix_scoring_per_row')}</option>
                    </select>
                </div>
            )}
            {partialCreditToggle}
        </div>
    );
}
