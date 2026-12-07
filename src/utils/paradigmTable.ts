/**
 * Helpers for the paradigm-table question type around the shared scorer: row labels, the one-line
 * text of a response or of the key, a pasted spreadsheet block, and the per-column and per-row
 * error rates the results page shows.
 */

import type { ParadigmCell, ParadigmColumn, ParadigmRow, TestQuestion } from '../types';
import { paradigmCellCorrectness, paradigmCellKey, paradigmGaps } from '../../supabase/functions/_shared/testScoring';
import { importGrammarTag } from './grammarLinks';
import { nanoid } from './nanoid';

function parseRecord(response: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(response);
        return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

/** What names a row for a screen reader and in results: its first non-empty given cell ("go"). */
export function paradigmRowLabel(row: ParadigmRow, columns: ParadigmColumn[]): string {
    for (const column of columns) {
        const given = row.cells?.[column.id]?.given?.trim();
        if (given) return given;
    }
    return '';
}

/** The answers a gap cell accepts, as the editor shows them: alternatives separated by " | ". */
export function acceptText(cell: ParadigmCell | undefined): string {
    return (cell?.accept ?? []).join(' | ');
}

/** Splits "was | were" into accepted alternatives. */
export function parseAcceptText(text: string): string[] {
    return text
        .split('|')
        .map((part) => part.trim())
        .filter(Boolean);
}

/** One line per table, rows separated by "; ", cells by " | ", the student's gap answers in brackets. */
export function paradigmResponseText(question: TestQuestion, response: string): string {
    const answers = parseRecord(response);
    const columns = question.paradigmColumns ?? [];
    return (question.paradigmRows ?? [])
        .map((row) =>
            columns
                .map((column) => {
                    const given = row.cells?.[column.id]?.given;
                    if (given !== undefined) return given;
                    const raw = answers[paradigmCellKey(row.id, column.id)];
                    const typed = typeof raw === 'string' ? raw.trim() : '';
                    return `[${typed || '___'}]`;
                })
                .join(' | ')
        )
        .join('; ');
}

/** The key in the same shape: given cells as they are, each gap's accepted answers joined by " / ". */
export function paradigmKeyText(question: TestQuestion): string {
    const columns = question.paradigmColumns ?? [];
    return (question.paradigmRows ?? [])
        .map((row) =>
            columns
                .map((column) => {
                    const cell = row.cells?.[column.id];
                    if (cell?.given !== undefined) return cell.given;
                    return (cell?.accept ?? []).join(' / ') || '?';
                })
                .join(' | ')
        )
        .join('; ');
}

/**
 * A block pasted from a spreadsheet (tab- or comma-separated): the first line names the columns,
 * every later line is a row. The first column is given, the others become gaps that accept the
 * pasted text ("was|were" gives two alternatives); an empty pasted cell is shown blank.
 */
export function parseParadigmBlock(text: string): { columns: ParadigmColumn[]; rows: ParadigmRow[] } | null {
    const lines = text
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter((line) => line.trim() !== '');
    if (lines.length < 2) return null;
    const separator = lines[0].includes('\t') ? '\t' : ',';
    const split = (line: string) => line.split(separator).map((cell) => cell.trim());
    const headings = split(lines[0]);
    if (headings.length < 2) return null;
    const columns = headings.map((label) => ({ id: nanoid(), label }));
    const rows = lines.slice(1).map((line) => {
        const values = split(line);
        const cells: Record<string, ParadigmCell> = {};
        columns.forEach((column, i) => {
            const value = values[i] ?? '';
            cells[column.id] = i === 0 || value === '' ? { given: value } : { accept: parseAcceptText(value) };
        });
        return { id: nanoid(), cells };
    });
    return { columns, rows };
}

export interface ParadigmRate {
    id: string;
    label: string;
    /** Gap answers that were right, out of `total` gap answers in this column or row */
    correct: number;
    total: number;
}

/**
 * Right answers per column and per row across the given responses, counting every gap of every
 * response (an empty gap is wrong). Columns and rows without gaps are left out.
 */
export function paradigmRates(
    question: TestQuestion,
    responses: string[]
): { columns: ParadigmRate[]; rows: ParadigmRate[] } {
    const gaps = paradigmGaps(question);
    const columns = question.paradigmColumns ?? [];
    const byColumn = new Map<string, ParadigmRate>();
    const byRow = new Map<string, ParadigmRate>();
    columns.forEach((column, i) =>
        byColumn.set(column.id, { id: column.id, label: column.label || `${i + 1}`, correct: 0, total: 0 })
    );
    (question.paradigmRows ?? []).forEach((row, i) =>
        byRow.set(row.id, { id: row.id, label: paradigmRowLabel(row, columns) || `${i + 1}`, correct: 0, total: 0 })
    );
    for (const response of responses) {
        const correct = paradigmCellCorrectness(question, response);
        gaps.forEach((gap, i) => {
            for (const rate of [byColumn.get(gap.columnId), byRow.get(gap.rowId)]) {
                if (!rate) continue;
                rate.total++;
                if (correct[i]) rate.correct++;
            }
        });
    }
    return {
        columns: [...byColumn.values()].filter((rate) => rate.total > 0),
        rows: [...byRow.values()].filter((rate) => rate.total > 0),
    };
}

/**
 * Reads an imported paradigm table: columns `{ id?, label }` and rows `{ cells: { [columnId]: { given?, accept? } } }`.
 * Columns and rows get fresh ids and each cell moves to its column's new id; cells whose column
 * is unknown are dropped. Null when there are no columns.
 */
export function importParadigmTable(
    rawColumns: unknown,
    rawRows: unknown
): { columns: ParadigmColumn[]; rows: ParadigmRow[]; unknownColumn: boolean } | null {
    if (!Array.isArray(rawColumns) || rawColumns.length === 0) return null;
    const byRef = new Map<string, string>();
    const columns = rawColumns.map((raw, i): ParadigmColumn => {
        const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const id = nanoid();
        byRef.set(typeof record.id === 'string' ? record.id : String(i), id);
        const grammarItemId = importGrammarTag(record.grammarItemId);
        return {
            id,
            label: typeof record.label === 'string' ? record.label : '',
            ...(grammarItemId ? { grammarItemId } : {}),
        };
    });
    let unknownColumn = false;
    const rows = (Array.isArray(rawRows) ? rawRows : []).map((raw): ParadigmRow => {
        const cellsRaw =
            raw &&
            typeof raw === 'object' &&
            (raw as { cells?: unknown }).cells &&
            typeof (raw as { cells?: unknown }).cells === 'object'
                ? (raw as { cells: Record<string, unknown> }).cells
                : {};
        const cells: Record<string, ParadigmCell> = {};
        for (const [ref, value] of Object.entries(cellsRaw)) {
            const columnId = byRef.get(ref);
            if (!columnId) {
                unknownColumn = true;
                continue;
            }
            const cell = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
            if (typeof cell.given === 'string') cells[columnId] = { given: cell.given };
            else
                cells[columnId] = {
                    accept: Array.isArray(cell.accept)
                        ? cell.accept.filter((a): a is string => typeof a === 'string' && a.trim() !== '')
                        : [],
                };
        }
        return { id: nanoid(), cells };
    });
    return { columns, rows, unknownColumn };
}
