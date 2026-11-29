import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DocumentMark } from '../../types';
import { useAssessment } from '../../context/AppContext';
import { useToast } from '../../hooks/useToast';
import { getSymbol } from '../../data/proofMarks';
import { editMark, markSnapshotPatch, moveMark, type MarkEditInput } from '../../utils/proofMarkEdit';
import { popMarkUndo, pushMarkUndo, removeMarkUndoToken, type MarkUndoEntry } from '../../utils/markUndo';
import type { TextRange } from '../../utils/proofRail';

export interface MarkMutations {
    update: (mark: DocumentMark, input: MarkEditInput) => void;
    move: (mark: DocumentMark, selection: TextRange | null, text: string) => void;
    /** Deletes immediately and offers the undo in a toast — no confirmation dialog. */
    remove: (mark: DocumentMark) => void;
    undo: () => void;
    canUndo: boolean;
}

/**
 * Every mark mutation a teacher can make after placing one, plus the undo that reverses it. The
 * stack lives in a ref (nothing needs to render its contents) with a depth counter so the undo
 * button can enable itself.
 *
 * The stack is shared (one "undo last action" button covers every mutation), but a toast's own
 * undo action must not inherit that "last action" meaning — delete A, then move B, then press
 * undo on A's toast must restore A, never revert B just because B is now on top. Every entry is
 * tagged with a token at push time, and a toast closes over its own token instead of the
 * generic `undo`, so it always reverses the mutation it was created for, wherever that entry
 * now sits in the stack.
 */
export function useMarkMutations(): MarkMutations {
    const { t } = useTranslation();
    const { updateDocumentMark, deleteDocumentMark, restoreDocumentMark } = useAssessment();
    const { showToast } = useToast();

    const undoStack = useRef<MarkUndoEntry[]>([]);
    const [undoDepth, setUndoDepth] = useState(0);
    const nextToken = useRef(0);

    const remember = useCallback((entry: Omit<MarkUndoEntry, 'token'>) => {
        const token = (nextToken.current += 1);
        undoStack.current = pushMarkUndo(undoStack.current, { ...entry, token } as MarkUndoEntry);
        setUndoDepth(undoStack.current.length);
        return token;
    }, []);

    const applyUndoEntry = useCallback(
        (entry: MarkUndoEntry) => {
            if (entry.kind === 'delete') restoreDocumentMark(entry.mark);
            else updateDocumentMark(entry.mark.id, markSnapshotPatch(entry.mark));
            showToast(t('proofMarks.edit.undone'), 'info');
        },
        [restoreDocumentMark, updateDocumentMark, showToast, t]
    );

    const undo = useCallback(() => {
        const { entry, stack } = popMarkUndo(undoStack.current);
        undoStack.current = stack;
        setUndoDepth(stack.length);
        if (!entry) return;
        applyUndoEntry(entry);
    }, [applyUndoEntry]);

    /** Undoes exactly the entry `token` names, regardless of its position in the stack. */
    const undoToken = useCallback(
        (token: number) => {
            const { entry, stack } = removeMarkUndoToken(undoStack.current, token);
            undoStack.current = stack;
            setUndoDepth(stack.length);
            if (!entry) return;
            applyUndoEntry(entry);
        },
        [applyUndoEntry]
    );

    const update = useCallback(
        (mark: DocumentMark, input: MarkEditInput) => {
            const result = editMark(mark, input);
            if (!result.ok) return;
            updateDocumentMark(mark.id, result.patch);
            remember({ kind: 'update', mark });
        },
        [remember, updateDocumentMark]
    );

    const move = useCallback(
        (mark: DocumentMark, selection: TextRange | null, text: string) => {
            const result = moveMark(mark, selection, text);
            if (!result.ok) return;
            updateDocumentMark(mark.id, result.patch);
            remember({ kind: 'update', mark });
        },
        [remember, updateDocumentMark]
    );

    const remove = useCallback(
        (mark: DocumentMark) => {
            deleteDocumentMark(mark.id);
            const token = remember({ kind: 'delete', mark });
            showToast(t('proofMarks.edit.deleted', { symbol: t(getSymbol(mark.symbolId).labelKey) }), 'info', {
                action: { label: t('proofMarks.edit.undo'), onClick: () => undoToken(token) },
            });
        },
        [deleteDocumentMark, remember, showToast, t, undoToken]
    );

    return { update, move, remove, undo, canUndo: undoDepth > 0 };
}
