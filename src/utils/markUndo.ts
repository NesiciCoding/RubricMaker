import type { DocumentMark } from '../types';

/**
 * Mark mutations get their own bounded undo stack, deliberately separate from the editor's history:
 * marks are app-state sidecar records, so Ctrl+Z can never bring one back, and a second Ctrl+Z
 * binding next to the editor's would be a trap. The stack is scoped to the review surface (the
 * toast action and the mark panel call it, nothing binds it to a global shortcut) and records whole
 * mark snapshots, so undoing never has to reverse a patch field by field.
 */
export const MARK_UNDO_LIMIT = 20;

type MarkUndoAction =
    /** `mark` is the record as it was before the update. */
    | { kind: 'update'; mark: DocumentMark }
    /** The deleted record, restored with its own id so references stay intact. */
    | { kind: 'delete'; mark: DocumentMark };

/**
 * `token` identifies this entry so a toast created for one mutation can undo exactly that
 * mutation even after a later mutation has pushed its own entry on top of the shared stack —
 * never "whatever is currently on top". Optional so callers that only exercise the generic
 * last-action undo (the panel's Undo button, and this module's own tests) don't need one.
 */
export type MarkUndoEntry = MarkUndoAction & { token?: number };

export function pushMarkUndo(
    stack: readonly MarkUndoEntry[],
    entry: MarkUndoEntry,
    limit = MARK_UNDO_LIMIT
): MarkUndoEntry[] {
    const next = [...stack, entry];
    return next.length > limit ? next.slice(next.length - limit) : next;
}

export function popMarkUndo(stack: readonly MarkUndoEntry[]): {
    entry: MarkUndoEntry | null;
    stack: MarkUndoEntry[];
} {
    if (stack.length === 0) return { entry: null, stack: [] };
    return { entry: stack[stack.length - 1]!, stack: stack.slice(0, -1) };
}

/**
 * Removes one specific entry by token, wherever it sits in the stack, and hands it back. This is
 * what a per-mutation toast's own undo button calls: it must reverse exactly the mutation that
 * created it, not the most recent one, so a later mutation landing on top of the stack must not
 * change what this call undoes. A missing token (already undone, or trimmed off by the limit)
 * resolves to `entry: null` rather than falling back to the stack top.
 */
export function removeMarkUndoToken(
    stack: readonly MarkUndoEntry[],
    token: number
): { entry: MarkUndoEntry | null; stack: MarkUndoEntry[] } {
    const index = stack.findIndex((entry) => entry.token === token);
    if (index === -1) return { entry: null, stack: [...stack] };
    return { entry: stack[index]!, stack: [...stack.slice(0, index), ...stack.slice(index + 1)] };
}
