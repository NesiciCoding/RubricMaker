import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import i18n from 'i18next';
import type { DocumentComment } from '../../types';
import { knownCode, type ProofCode } from '../../utils/proofCode';

declare module '@tiptap/core' {
    interface Commands<ReturnType> {
        commentHighlight: {
            setDocumentComments: (comments: DocumentComment[]) => ReturnType;
            setActiveDocumentComment: (id: string | null) => ReturnType;
        };
    }
    interface Storage {
        commentHighlight: CommentHighlightStorage;
    }
}

interface CommentHighlightOptions {
    onCommentClick: (id: string) => void;
}

interface CommentHighlightStorage {
    comments: DocumentComment[];
    activeCommentId: string | null;
}

const commentPluginKey = new PluginKey<DecorationSet>('commentHighlight');

/**
 * Pure range computation, kept separate from DecorationSet construction so it's testable
 * without a real ProseMirror document — an out-of-bounds or zero-length anchor (e.g. from a
 * corrupted/hand-edited record) is silently dropped rather than throwing at render time.
 */
export function commentDecorationSpecs(comments: DocumentComment[], docSize: number, activeCommentId: string | null) {
    return comments
        .filter((c) => c.anchor.from >= 0 && c.anchor.to <= docSize && c.anchor.from < c.anchor.to)
        .map((c) => ({
            from: c.anchor.from,
            to: c.anchor.to,
            id: c.id,
            active: c.id === activeCommentId,
            code: knownCode(c.text),
        }));
}

/**
 * Keyboard-operable like the pill decorations elsewhere in this directory (see
 * `makePillAccessible` in pillPopover.ts): focusable and announced as a button. Mouse clicks still
 * go through the plugin's `handleClick` prop below (it walks up from `event.target`, so the chip
 * needs no click handler of its own), but that prop only runs through ProseMirror's own
 * mousedown/mouseup tracking — it is never reached by a synthetic `click()`, and `handleKeyDown`
 * is skipped entirely on a non-editable view (this one always is; see CommentableDocumentView), so
 * Enter/Space calls `onCommentClick` directly instead of trying to simulate a mouse click. Not
 * `aria-haspopup="dialog"` like those pills — this chip doesn't open a popover, it jumps focus to
 * the matching entry in the comment sidebar.
 */
export function createMarkChip(
    code: ProofCode,
    commentId: string,
    onCommentClick: (id: string) => void = () => {}
): HTMLElement {
    const chip = document.createElement('span');
    chip.className = 'comment-mark-chip';
    chip.textContent = code;
    chip.setAttribute('data-comment-id', commentId);
    chip.setAttribute('role', 'button');
    chip.tabIndex = 0;
    chip.setAttribute(
        'aria-label',
        i18n.t('proofMarks.mark_chip_label', { label: i18n.t(`proofMarks.codes.${code}`), code })
    );
    chip.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onCommentClick(commentId);
    });
    return chip;
}

/**
 * The code chip is a widget at the end of the range, not a `::after` on the inline decoration:
 * an inline decoration is split per text node, so a range crossing bold/italic/link would repeat
 * the chip on every fragment instead of drawing it once for the comment.
 */
function buildDecorationSet(
    doc: Parameters<typeof DecorationSet.create>[0],
    storage: CommentHighlightStorage,
    onCommentClick: (id: string) => void
) {
    const specs = commentDecorationSpecs(storage.comments, doc.content.size, storage.activeCommentId);
    const decorations = specs.flatMap((s) => {
        const highlight = Decoration.inline(s.from, s.to, {
            class: s.active ? 'comment-highlight comment-highlight-active' : 'comment-highlight',
            'data-comment-id': s.id,
        });
        const code = s.code;
        if (!code) return [highlight];
        const chip = Decoration.widget(s.to, () => createMarkChip(code, s.id, onCommentClick), {
            key: `comment-mark-${s.id}`,
            side: 1,
        });
        return [highlight, chip];
    });
    return DecorationSet.create(doc, decorations);
}

/**
 * Renders DocumentComment anchors as view-only decorations — never touches the document
 * schema/HTML, unlike a Mark-based approach. Comments are pushed in imperatively via the
 * setDocumentComments/setActiveDocumentComment commands (see CommentableDocumentView), not
 * reactive extension options, since TipTap only reads extension options at editor creation.
 */
export const CommentHighlight = Extension.create<CommentHighlightOptions, CommentHighlightStorage>({
    name: 'commentHighlight',

    addOptions() {
        return { onCommentClick: () => {} };
    },

    addStorage() {
        return { comments: [], activeCommentId: null };
    },

    addCommands() {
        return {
            setDocumentComments:
                (comments: DocumentComment[]) =>
                ({ editor }) => {
                    editor.storage.commentHighlight.comments = comments;
                    editor.view.dispatch(editor.state.tr.setMeta(commentPluginKey, true));
                    return true;
                },
            setActiveDocumentComment:
                (id: string | null) =>
                ({ editor }) => {
                    editor.storage.commentHighlight.activeCommentId = id;
                    editor.view.dispatch(editor.state.tr.setMeta(commentPluginKey, true));
                    return true;
                },
        };
    },

    addProseMirrorPlugins() {
        const extensionStorage = this.storage;
        const onCommentClick = this.options.onCommentClick;

        return [
            new Plugin({
                key: commentPluginKey,
                state: {
                    init: (_config, state) => buildDecorationSet(state.doc, extensionStorage, onCommentClick),
                    apply(tr, old, _oldState, newState) {
                        if (tr.docChanged || tr.getMeta(commentPluginKey)) {
                            return buildDecorationSet(newState.doc, extensionStorage, onCommentClick);
                        }
                        return old.map(tr.mapping, tr.doc);
                    },
                },
                props: {
                    decorations(state) {
                        return commentPluginKey.getState(state);
                    },
                    handleClick(_view, _pos, event) {
                        const target = (event.target as HTMLElement | null)?.closest('[data-comment-id]');
                        const id = target?.getAttribute('data-comment-id');
                        if (id) {
                            onCommentClick(id);
                            return true;
                        }
                        return false;
                    },
                },
            }),
        ];
    },
});
