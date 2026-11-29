import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Editor } from '@tiptap/core';
import type { DocumentMark } from '../../types';
import { useAssessment } from '../../context/AppContext';
import { useToast } from '../../hooks/useToast';
import { getSymbol } from '../../data/proofMarks';
import { editMark, markSnapshotPatch, moveMark, type MarkEditInput } from '../../utils/proofMarkEdit';
import {
    applyFormattingMark,
    applyFormattingMarks,
    FORMATTING_REFUSAL_KEYS,
    markStatusAfter,
} from '../../utils/markOperations';
import { popMarkUndo, pushMarkUndo, removeMarkUndoToken, type MarkUndoEntry } from '../../utils/markUndo';
import type { TextRange } from '../../utils/proofRail';

export interface MarkMutations {
    update: (mark: DocumentMark, input: MarkEditInput) => void;
    move: (mark: DocumentMark, selection: TextRange | null, text: string) => void;
    /** Deletes immediately and offers the undo in a toast — no confirmation dialog. */
    remove: (mark: DocumentMark) => void;
    /**
     * Applies a formatting mark to the document as one transaction and records the decision. True
     * when the document changed, so the caller knows there is new HTML to save.
     */
    accept: (editor: Editor | null, mark: DocumentMark) => boolean;
    reject: (mark: DocumentMark) => void;
    /**
     * The only batch action: every formatting mark on the page, one transaction each. Returns how
     * many marks it applied, so the caller only saves a document that actually changed.
     */
    acceptAllFormatting: (editor: Editor | null, marks: readonly DocumentMark[]) => number;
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
    const { updateDocumentMark, deleteDocumentMark, restoreDocumentMark, setDocumentMarkStatus } = useAssessment();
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

    /*
     * Accept/reject write the record's decision but deliberately not the mark undo stack: the essay
     * change is the editor's own transaction, so Ctrl+Z is what reverses it. A stack entry here could
     * only restore the status and would leave the text formatted — the mixed undo model to avoid.
     */
    const accept = useCallback(
        (editor: Editor | null, mark: DocumentMark): boolean => {
            if (!editor) return false;
            const before = editor.state.doc;
            const result = applyFormattingMark(editor, mark);
            if (!result.ok) {
                showToast(t(FORMATTING_REFUSAL_KEYS[result.reason]), 'warning');
                return false;
            }
            const status = markStatusAfter(mark.status, 'accept');
            if (status) setDocumentMarkStatus(mark.id, status);
            showToast(t('proofMarks.apply.accepted', { symbol: t(getSymbol(mark.symbolId).labelKey) }), 'success');
            // The command can "succeed" without changing anything — a double-accept, or a range
            // that already carries the formatting — so whether there is new HTML to save comes
            // from the doc itself, never from the command's own return value.
            return !before.eq(editor.state.doc);
        },
        [setDocumentMarkStatus, showToast, t]
    );

    const reject = useCallback(
        (mark: DocumentMark) => {
            const status = markStatusAfter(mark.status, 'reject');
            if (!status) return;
            setDocumentMarkStatus(mark.id, status);
            showToast(t('proofMarks.apply.rejected', { symbol: t(getSymbol(mark.symbolId).labelKey) }), 'info');
        },
        [setDocumentMarkStatus, showToast, t]
    );

    const acceptAllFormatting = useCallback(
        (editor: Editor | null, marks: readonly DocumentMark[]): number => {
            if (!editor) return 0;
            const before = editor.state.doc;
            const { applied, refused } = applyFormattingMarks(editor, marks);
            for (const mark of applied) {
                const status = markStatusAfter(mark.status, 'accept');
                if (status) setDocumentMarkStatus(mark.id, status);
            }
            if (applied.length === 0) {
                showToast(t('proofMarks.apply.noneApplied'), 'warning');
            } else {
                showToast(t('proofMarks.apply.acceptedAll', { total: applied.length }), 'success');
            }
            if (refused.length > 0) showToast(t(FORMATTING_REFUSAL_KEYS[refused[0]!.reason]), 'warning');
            // Same "did the document actually change" check as `accept`: a batch where every
            // applied mark was already idempotent must not tell the caller there is new HTML to
            // save.
            return before.eq(editor.state.doc) ? 0 : applied.length;
        },
        [setDocumentMarkStatus, showToast, t]
    );

    return { update, move, remove, accept, reject, acceptAllFormatting, undo, canUndo: undoDepth > 0 };
}
