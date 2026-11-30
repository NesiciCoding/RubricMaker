import type { DocumentMark, MarkPayload } from '../types';
import { isProofMarkId } from './proofMarkDraft';
import { hashSnippet, type TextRange } from './proofRail';

/**
 * The editable part of a placed mark. Identity (`id`, `createdAt`, author) never moves, and status
 * belongs to the apply flow (PM-11), so an edit is a patch on exactly what a teacher can change
 * after the mark was placed.
 */
export interface MarkEditInput {
    symbolId?: string;
    /** The teacher's own words; an empty note clears it. */
    note?: string;
    /** The corrected word/sign for the symbols that write text; an empty value clears it. */
    text?: string;
}

export type MarkEditPatch = Pick<DocumentMark, 'symbolId' | 'note' | 'payload' | 'status' | 'appliedEdit'>;

export type MarkEditResult =
    { ok: true; patch: Partial<MarkEditPatch> } | { ok: false; reason: 'unknown-symbol' | 'unchanged' };

export type MarkMoveResult =
    | {
          ok: true;
          patch: Pick<DocumentMark, 'anchor' | 'snippetHash'> & Partial<Pick<DocumentMark, 'status' | 'appliedEdit'>>;
      }
    | { ok: false; reason: 'empty-selection' | 'unchanged' };

/**
 * Editing the symbol or moving the anchor invalidates whatever was already decided — an accepted
 * mark whose range was never actually re-applied, or a reject that no longer describes the current
 * target — so either change drops the mark back to `noted`, the pre-decision status every mark
 * starts at. Without this an "accepted" mark can keep showing that status (and a disabled Accept
 * button) for a change that was never applied.
 */
function statusAfterRedraft(status: DocumentMark['status']): DocumentMark['status'] | undefined {
    return status === 'noted' ? undefined : 'noted';
}

function withText(payload: MarkPayload | undefined, text: string): MarkPayload | undefined {
    const next: MarkPayload = { ...payload };
    if (text) next.text = text;
    else delete next.text;
    return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * Computes the patch for a mark edit, refusing a symbol this build does not ship and returning
 * `unchanged` rather than writing a no-op record. Trimming happens here so the panel can hand over
 * raw field values.
 */
export function editMark(mark: DocumentMark, input: MarkEditInput): MarkEditResult {
    const patch: Partial<MarkEditPatch> = {};

    if (input.symbolId !== undefined && input.symbolId !== mark.symbolId) {
        if (!isProofMarkId(input.symbolId)) return { ok: false, reason: 'unknown-symbol' };
        patch.symbolId = input.symbolId;
        const status = statusAfterRedraft(mark.status);
        if (status) patch.status = status;
        // A different symbol derives a different operation, so whatever text edit the old symbol
        // already wrote is no longer what this mark describes — the next accept must be free to
        // derive and apply the new symbol's own edit.
        if (mark.appliedEdit) patch.appliedEdit = false;
    }

    if (input.note !== undefined) {
        const note = input.note.trim() || undefined;
        if (note !== (mark.note || undefined)) patch.note = note;
    }

    if (input.text !== undefined) {
        const payload = withText(mark.payload, input.text.trim());
        if ((payload?.text ?? '') !== (mark.payload?.text ?? '')) patch.payload = payload;
    }

    return Object.keys(patch).length > 0 ? { ok: true, patch } : { ok: false, reason: 'unchanged' };
}

/**
 * Re-anchors a mark to the teacher's current selection. A mark already on that range is refused —
 * but only when the stored snippet hash also still matches, since the range coordinates alone
 * don't tell a genuinely current anchor from a stale one that happens to cover the same range
 * (e.g. the text under it changed and changed back). A selection that is empty or backwards is
 * refused too — moving a mark onto nothing would draw it nowhere.
 */
export function moveMark(mark: DocumentMark, selection: TextRange | null | undefined, text: string): MarkMoveResult {
    const from = selection?.from;
    const to = selection?.to;
    if (typeof from !== 'number' || typeof to !== 'number' || from < 0 || to <= from) {
        return { ok: false, reason: 'empty-selection' };
    }
    const snippetHash = hashSnippet(text);
    if (from === mark.anchor.from && to === mark.anchor.to && snippetHash === mark.snippetHash) {
        return { ok: false, reason: 'unchanged' };
    }
    const status = statusAfterRedraft(mark.status);
    return {
        ok: true,
        patch: {
            anchor: { from, to },
            snippetHash,
            ...(status ? { status } : {}),
            // Re-anchoring points the mark at different text, so whatever edit was applied against
            // the old anchor is no longer this mark's edit — the next accept must be free to derive
            // and apply fresh against the new target.
            ...(mark.appliedEdit ? { appliedEdit: false } : {}),
        },
    };
}

/**
 * The patch that puts a mark back the way a stored snapshot had it. Used by undo, which records the
 * whole mark before a change instead of reversing a patch field by field.
 */
export function markSnapshotPatch(mark: DocumentMark): Partial<Omit<DocumentMark, 'id' | 'createdAt' | 'updatedAt'>> {
    return {
        symbolId: mark.symbolId,
        anchor: { ...mark.anchor },
        snippetHash: mark.snippetHash,
        note: mark.note || undefined,
        payload: mark.payload ? { ...mark.payload } : undefined,
        status: mark.status,
        appliedEdit: mark.appliedEdit,
    };
}
