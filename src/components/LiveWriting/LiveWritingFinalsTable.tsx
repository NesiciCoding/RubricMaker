import { useState, type CSSProperties } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { liveWritingSelfRatingKey } from '../../utils/liveWriting';
import {
    sortTableRows,
    type FinalsColumn,
    type FinalsTableSort,
    type LiveWritingFinalRow,
} from '../../utils/liveWritingFinals';

export interface LiveWritingFinalsTableProps {
    rows: LiveWritingFinalRow[];
    /** What the student column shows: "Text n" until names are revealed. */
    labelFor: (row: LiveWritingFinalRow) => string;
    revealNames: boolean;
    sendingParticipantIds: Set<string>;
    /** Id of the heading that names the table. */
    labelledBy: string;
}

const NUMERIC: ReadonlySet<FinalsColumn> = new Set(['words', 'sentences', 'votes']);

const sortButtonStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    width: '100%',
    minHeight: 44,
    margin: '-10px 0',
    background: 'none',
    border: 'none',
    padding: 0,
    font: 'inherit',
    color: 'inherit',
    cursor: 'pointer',
    textTransform: 'inherit',
    letterSpacing: 'inherit',
};

// The student column stays put while the numbers scroll sideways on a narrow screen.
const stickyCell: CSSProperties = { position: 'sticky', left: 0, zIndex: 1, background: 'var(--bg-card)' };

// A row header, so it reads like a body cell rather than inheriting the column headers' caps.
const rowHeaderCell: CSSProperties = {
    ...stickyCell,
    padding: '11px 14px',
    color: 'var(--text)',
    fontSize: 'inherit',
    fontWeight: 500,
    textTransform: 'none',
    letterSpacing: 'normal',
    whiteSpace: 'nowrap',
};

/**
 * The dense, sortable view of every participant — handed in or not, hidden or not — with its columns
 * grouped into Writing, Engagement and Grading. Reads the same rows as the gallery cards.
 */
export default function LiveWritingFinalsTable({
    rows,
    labelFor,
    revealNames,
    sendingParticipantIds,
    labelledBy,
}: LiveWritingFinalsTableProps) {
    const { t } = useTranslation();
    const [sort, setSort] = useState<FinalsTableSort>({ column: 'student', direction: 'asc' });
    const sorted = sortTableRows(rows, sort, labelFor);

    const columnLabel: Record<FinalsColumn, string> = {
        student: t('liveWriting.finals_student'),
        words: t('liveWriting.finals_words'),
        sentences: t('liveWriting.finals_sentences'),
        cefr: t('liveWriting.finals_cefr'),
        votes: t('liveWriting.finals_votes'),
        selfCheck: t('liveWriting.finals_self_check'),
        handedIn: t('liveWriting.finals_handed_in'),
        grading: t('liveWriting.finals_grading_status'),
    };

    function toggle(column: FinalsColumn) {
        setSort((current) =>
            current.column === column
                ? { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
                : // Counts read best biggest-first; names and levels alphabetically.
                  { column, direction: NUMERIC.has(column) ? 'desc' : 'asc' }
        );
    }

    function header(column: FinalsColumn, extra: { rowSpan?: number; style?: CSSProperties } = {}) {
        const active = sort.column === column;
        const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
        const numeric = NUMERIC.has(column);
        return (
            <th
                scope="col"
                rowSpan={extra.rowSpan}
                aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                style={{ textAlign: numeric ? 'end' : 'start', ...extra.style }}
            >
                <button
                    type="button"
                    style={{ ...sortButtonStyle, justifyContent: numeric ? 'flex-end' : 'flex-start' }}
                    onClick={() => toggle(column)}
                >
                    {columnLabel[column]}
                    <Icon size={12} aria-hidden="true" style={{ opacity: active ? 1 : 0.45, flexShrink: 0 }} />
                </button>
            </th>
        );
    }

    const group = (label: string, span: number) => (
        <th scope="colgroup" colSpan={span} style={{ textAlign: 'center', borderBottom: '1px solid var(--border)' }}>
            {label}
        </th>
    );
    const numericCell: CSSProperties = { textAlign: 'end', fontVariantNumeric: 'tabular-nums' };

    return (
        <table className="data-table" aria-labelledby={labelledBy} style={{ minWidth: 760 }}>
            <thead>
                <tr>
                    {header('student', { rowSpan: 2, style: { ...stickyCell, background: 'var(--bg-elevated)' } })}
                    {group(t('liveWriting.finals_group_writing'), 3)}
                    {group(t('liveWriting.finals_group_engagement'), 3)}
                    {group(t('liveWriting.finals_group_grading'), 1)}
                </tr>
                <tr>
                    {header('words')}
                    {header('sentences')}
                    {header('cefr')}
                    {header('votes')}
                    {header('selfCheck')}
                    {header('handedIn')}
                    {header('grading')}
                </tr>
            </thead>
            <tbody>
                {sorted.map((row, index) => {
                    const { text } = row;
                    const sending = sendingParticipantIds.has(text.participantId);
                    return (
                        <tr key={text.participantId} style={{ whiteSpace: 'nowrap' }}>
                            <th
                                scope="row"
                                style={
                                    index === sorted.length - 1
                                        ? { ...rowHeaderCell, borderBottom: 'none' }
                                        : rowHeaderCell
                                }
                            >
                                {revealNames ? (
                                    <Link to={`/students/${text.studentId}`}>{labelFor(row)}</Link>
                                ) : (
                                    labelFor(row)
                                )}
                            </th>
                            <td style={numericCell}>{text.wordCount}</td>
                            <td style={numericCell}>{text.wordCount > 0 ? row.sentenceCount : '—'}</td>
                            <td>{text.cefrEstimate ?? '—'}</td>
                            <td style={numericCell}>{text.votesReceived}</td>
                            <td>{text.selfRating ? t(liveWritingSelfRatingKey(text.selfRating)) : '—'}</td>
                            <td>
                                {text.handedInAt ? t('liveWriting.finals_yes') : t('liveWriting.finals_no')}
                                {text.hidden ? ` · ${t('liveWriting.finals_hidden')}` : ''}
                            </td>
                            <td>
                                {text.gradingSubmissionId
                                    ? t('liveWriting.finals_sent')
                                    : sending
                                      ? t('liveWriting.finals_sending')
                                      : t('liveWriting.finals_not_sent')}
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}
