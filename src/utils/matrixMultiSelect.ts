import type { TestQuestion } from '../types';
import { matrixRowKey } from '../../supabase/functions/_shared/testScoring.ts';

/**
 * The patch that switches a matrix between one answer per row and every column that applies. Turning
 * it on carries each row's single answer over into its list; turning it off keeps the first listed
 * column (or the old single answer when the list is empty) as the one answer.
 */
export function withMatrixMultiSelect(question: TestQuestion, multi: boolean): Partial<TestQuestion> {
    const rows = question.matrixRows ?? [];
    if (multi) {
        return {
            matrixMultiSelect: true,
            matrixRows: rows.map((row) => ({ ...row, correctColumnIds: matrixRowKey(row) })),
        };
    }
    return {
        matrixMultiSelect: undefined,
        matrixScoring: undefined,
        matrixRows: rows.map(({ correctColumnIds, ...row }) => ({
            ...row,
            correctColumnId: correctColumnIds?.[0] ?? row.correctColumnId,
        })),
    };
}
