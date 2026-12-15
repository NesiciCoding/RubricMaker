/**
 * An inline anchored comment on a graded document (essay or DOCX attachment, both
 * rendered read-only through CommentableDocumentView). anchor positions are raw
 * ProseMirror ints captured at creation time — stable because the underlying
 * document content never changes after this comment is created (essays lock after
 * submission; uploaded attachments are never edited).
 */
export interface DocumentComment {
    id: string;
    attachmentId: string;
    authorId: string;
    text: string;
    createdAt: string;
    updatedAt?: string;
    resolved: boolean;
    anchor: { from: number; to: number };
}

/**
 * The whole set of changes a proofreading mark may execute. Closed on purpose: the apply flow
 * (PM-11) and the registry both switch on it, so a free-text operation could silently do nothing.
 */
export type MarkOperation =
    | 'deleteRange'
    | 'insertText'
    | 'splitBlock'
    | 'transposeRanges'
    | 'replaceRange'
    | 'setMark'
    | 'setBlockAttr'
    | 'setTextCase';

/**
 * What the teacher has decided about a mark. `noted` is a mark that has merely been placed — like
 * a pen stroke on paper — and is the only status that leaves the essay text untouched.
 */
export type MarkStatus = 'noted' | 'proposed' | 'accepted' | 'rejected';

/**
 * Operation arguments, all optional so one shape serves the whole vocabulary: the spelling mark
 * carries the corrected word, the bold/italic/underline marks the TipTap mark name, the case marks
 * the upper/lower change, the alignment marks the block attribute. Which field an operation reads
 * is fixed by the operation, never by the payload.
 */
export interface MarkPayload {
    /** Text the operation writes: the corrected word, the inserted space, the punctuation. */
    text?: string;
    mark?: 'bold' | 'italic' | 'underline';
    /** The case the `caps`/`lc` marks set; HTML has no case mark, so it is a text-transform style. */
    textTransform?: 'uppercase' | 'lowercase';
    blockAttr?: { name: 'textAlign'; value: 'left' | 'center' | 'right' };
    /** setTextCase's argument: caps and lc change letter case, not a ProseMirror mark. */
    textCase?: 'upper' | 'lower';
}

/**
 * A proofreading mark anchored to a document — the sidecar counterpart to DocumentComment, and
 * deliberately not a ProseMirror mark: the essay's schema, HTML and export stay free of marks, and
 * an unaccepted mark can never leak into a submitted text.
 */
export interface DocumentMark {
    id: string;
    /** The document the mark is drawn on — the same key DocumentComment uses. */
    attachmentId: string;
    /** Set when the marked document is an essay body rather than an uploaded attachment. */
    essayId?: string;
    authorId: string;
    /** Registry id from `src/data/proofMarks.ts`; unknown ids read as advisory, never throw. */
    symbolId: string;
    anchor: { from: number; to: number };
    /** The other range for operations that act on two ranges — the partner in a transpose. */
    extraAnchor?: { from: number; to: number };
    payload?: MarkPayload;
    status: MarkStatus;
    /** The teacher's own words, shown in the popover beside the symbol's label. */
    note?: string;
    /** Hash of the anchored text at creation, so a mark survives edits that shift its positions. */
    snippetHash?: string;
    /**
     * Set once a text-operation mark's edit (delete/replace/insert/transpose/split/align) has
     * actually been written to the document. `reject` only flips `status` back — it never reverts
     * the edit — so without this trace a later `accept` on the same mark could re-derive and
     * re-apply the operation a second time against whatever text now happens to sit at the
     * anchor (e.g. a duplicate word), silently corrupting the document. Cleared by `editMark`/
     * `moveMark` whenever the symbol or anchor actually changes, since a redraft is a fresh edit.
     */
    appliedEdit?: boolean;
    createdAt: string;
    updatedAt?: string;
}

/**
 * A mark as a student may see it: the field-level projection of `get_my_marked_documents()`. No `note`,
 * no `authorId` — the database never sends them, and this type has no place for them.
 */
export type StudentVisibleMark = Pick<
    DocumentMark,
    'id' | 'attachmentId' | 'symbolId' | 'anchor' | 'extraAnchor' | 'snippetHash' | 'payload' | 'status'
>;

export interface StudentMarkedDocument {
    attachmentId: string;
    studentId: string;
    name: string;
    correctedHtml: string;
    marks: StudentVisibleMark[];
}
