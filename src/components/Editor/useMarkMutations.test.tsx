import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import { TextStyle } from '@tiptap/extension-text-style';
import type { DocumentMark } from '../../types';
import { useMarkMutations } from './useMarkMutations';
import { TextTransform } from './tiptapExtensions';
import { hashSnippet } from '../../utils/proofRail';

const mocks = vi.hoisted(() => ({
    updateDocumentMark: vi.fn(),
    deleteDocumentMark: vi.fn(),
    restoreDocumentMark: vi.fn(),
    setDocumentMarkStatus: vi.fn(),
    showToast: vi.fn(
        (_message?: string, _type?: string, _options?: { action?: { label: string; onClick: () => void } }) => 1
    ),
    // Mutable: a test pushes other marks it wants `accept`'s remap to see, the same way the real
    // store's `documentMarks` holds every mark on the page, not just the one being accepted.
    documentMarks: [] as DocumentMark[],
}));

vi.mock('../../context/AppContext', () => ({
    useAssessment: () => ({
        updateDocumentMark: mocks.updateDocumentMark,
        deleteDocumentMark: mocks.deleteDocumentMark,
        restoreDocumentMark: mocks.restoreDocumentMark,
        setDocumentMarkStatus: mocks.setDocumentMarkStatus,
        documentMarks: mocks.documentMarks,
    }),
}));

vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mocks.showToast, dismissToast: vi.fn() }),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const mark = (overrides: Partial<DocumentMark> = {}): DocumentMark => ({
    id: 'm1',
    attachmentId: 'a1',
    authorId: 't1',
    symbolId: 'sp',
    anchor: { from: 2, to: 6 },
    snippetHash: hashSnippet('hello'),
    status: 'noted',
    createdAt: '2024-01-01T00:00:00Z',
    ...overrides,
});

const editors: Editor[] = [];

function makeEditor(content = '<p>Hello world again</p>'): Editor {
    const editor = new Editor({
        extensions: [
            StarterKit.configure({ link: false, underline: false, undoRedo: {} }),
            Underline,
            TextStyle,
            TextTransform,
        ],
        content,
    });
    editors.push(editor);
    return editor;
}

afterEach(() => {
    for (const editor of editors.splice(0)) editor.destroy();
});

describe('useMarkMutations', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.documentMarks.length = 0;
    });

    it('writes an edit and undoes it from the stored snapshot', () => {
        const original = mark();
        const { result } = renderHook(() => useMarkMutations());

        expect(result.current.canUndo).toBe(false);
        act(() => result.current.update(original, { note: '  wrong tense ' }));

        expect(mocks.updateDocumentMark).toHaveBeenCalledWith('m1', { note: 'wrong tense' });
        expect(result.current.canUndo).toBe(true);

        act(() => result.current.undo());
        expect(mocks.updateDocumentMark).toHaveBeenLastCalledWith('m1', {
            symbolId: 'sp',
            anchor: { from: 2, to: 6 },
            snippetHash: original.snippetHash,
            note: undefined,
            payload: undefined,
            status: 'noted',
        });
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.edit.undone', 'info');
        expect(result.current.canUndo).toBe(false);
    });

    it('drops an accepted mark back to noted when its symbol is edited', () => {
        const accepted = mark({ status: 'accepted' });
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.update(accepted, { symbolId: 'ital' }));

        expect(mocks.updateDocumentMark).toHaveBeenCalledWith('m1', { symbolId: 'ital', status: 'noted' });
    });

    it('drops an accepted mark back to noted when it is moved', () => {
        const accepted = mark({ status: 'accepted' });
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.move(accepted, { from: 10, to: 15 }, 'better'));

        expect(mocks.updateDocumentMark).toHaveBeenCalledWith('m1', {
            anchor: { from: 10, to: 15 },
            snippetHash: hashSnippet('better'),
            status: 'noted',
        });
    });

    it('writes nothing for an edit that changes nothing', () => {
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.update(mark({ note: 'same' }), { note: 'same' }));

        expect(mocks.updateDocumentMark).not.toHaveBeenCalled();
        expect(result.current.canUndo).toBe(false);
    });

    it('moves a mark to the selection and restores the old anchor on undo', () => {
        const original = mark();
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.move(original, { from: 10, to: 15 }, 'better'));

        expect(mocks.updateDocumentMark).toHaveBeenCalledWith('m1', {
            anchor: { from: 10, to: 15 },
            snippetHash: hashSnippet('better'),
        });

        act(() => result.current.undo());
        expect(mocks.updateDocumentMark).toHaveBeenLastCalledWith(
            'm1',
            expect.objectContaining({ anchor: { from: 2, to: 6 } })
        );
    });

    it('refuses to move without a usable selection', () => {
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.move(mark(), null, ''));

        expect(mocks.updateDocumentMark).not.toHaveBeenCalled();
        expect(result.current.canUndo).toBe(false);
    });

    it('deletes immediately and offers the restore in a toast', () => {
        const original = mark();
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.remove(original));
        expect(mocks.deleteDocumentMark).toHaveBeenCalledWith('m1');
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.edit.deleted', 'info', {
            action: { label: 'proofMarks.edit.undo', onClick: expect.any(Function) },
        });

        const action = mocks.showToast.mock.calls[0]![2]!.action!;
        act(() => action.onClick());
        expect(mocks.restoreDocumentMark).toHaveBeenCalledWith(original);
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.edit.undone', 'info');
    });

    it('undoes a deletion before an earlier edit, newest first', () => {
        const original = mark();
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.update(original, { note: 'first' }));
        act(() => result.current.update({ ...original, note: 'first' }, { note: 'second' }));
        act(() => result.current.remove(original));

        act(() => result.current.undo());
        expect(mocks.restoreDocumentMark).toHaveBeenCalledWith(original);

        act(() => result.current.undo());
        expect(mocks.updateDocumentMark).toHaveBeenLastCalledWith('m1', expect.objectContaining({ note: 'first' }));
    });

    it('applies a formatting mark and records the acceptance', () => {
        const editor = makeEditor();
        const formatting = mark({ symbolId: 'ital', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('world') });
        const { result } = renderHook(() => useMarkMutations());

        let applied!: boolean;
        act(() => {
            applied = result.current.accept(editor, formatting);
        });

        expect(applied).toBe(true);
        expect(editor.getHTML()).toContain('<em>world</em>');
        expect(mocks.setDocumentMarkStatus).toHaveBeenCalledWith('m1', 'accepted');
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.accepted', 'success');
    });

    it('does not report a saveable change when the formatting was already applied', () => {
        const editor = makeEditor();
        const formatting = mark({ symbolId: 'ital', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('world') });
        const { result } = renderHook(() => useMarkMutations());

        act(() => {
            result.current.accept(editor, formatting);
        });
        const once = editor.getHTML();

        let appliedAgain!: boolean;
        act(() => {
            appliedAgain = result.current.accept(editor, { ...formatting, status: 'accepted' });
        });

        expect(appliedAgain).toBe(false);
        expect(editor.getHTML()).toBe(once);
    });

    it('refuses to apply a formatting mark whose text changed', () => {
        const editor = makeEditor();
        const original = editor.getHTML();
        const stale = mark({ symbolId: 'bf', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('gone') });
        const { result } = renderHook(() => useMarkMutations());

        let applied!: boolean;
        act(() => {
            applied = result.current.accept(editor, stale);
        });

        expect(applied).toBe(false);
        expect(editor.getHTML()).toBe(original);
        expect(mocks.setDocumentMarkStatus).not.toHaveBeenCalled();
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.refused.stale-anchor', 'warning');
    });

    it('applies nothing without an editor', () => {
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.accept(null, mark({ symbolId: 'ital' })));

        expect(result.current.accept(null, mark({ symbolId: 'ital' }))).toBe(false);
        expect(mocks.setDocumentMarkStatus).not.toHaveBeenCalled();
        expect(mocks.showToast).not.toHaveBeenCalled();
    });

    it('applies a text-operation mark and records the acceptance', () => {
        const editor = makeEditor('<p>Hello recieve again</p>');
        const spelling = mark({
            symbolId: 'sp',
            anchor: { from: 7, to: 14 },
            snippetHash: hashSnippet('recieve'),
            payload: { text: 'receive' },
        });
        const { result } = renderHook(() => useMarkMutations());

        let applied!: boolean;
        act(() => {
            applied = result.current.accept(editor, spelling);
        });

        expect(applied).toBe(true);
        expect(editor.state.doc.textContent).toBe('Hello receive again');
        expect(mocks.setDocumentMarkStatus).toHaveBeenCalledWith('m1', 'accepted');
        expect(mocks.updateDocumentMark).toHaveBeenCalledWith('m1', { appliedEdit: true });
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.accepted', 'success');
    });

    it("remaps every other mark on the document through the accepted edit's own transaction", () => {
        const editor = makeEditor('<p>Hello world again</p>');
        // "Hello " (including its trailing space) is what gets deleted — see the existing
        // markTextOperations test for the same anchor/plan.
        const deleted = mark({
            id: 'deleted',
            symbolId: 'del',
            anchor: { from: 1, to: 6 },
            snippetHash: hashSnippet('Hello'),
        });
        const downstream = mark({ id: 'downstream', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('world') });
        mocks.documentMarks.push(deleted, downstream);
        const { result } = renderHook(() => useMarkMutations());

        act(() => {
            result.current.accept(editor, deleted);
        });

        expect(editor.state.doc.textContent).toBe('world again');
        // "world" sat right after the deleted "Hello ", so it shifts back by exactly what was
        // removed — the mapping this mark's own anchor never saw because it is not the one being
        // accepted.
        expect(mocks.updateDocumentMark).toHaveBeenCalledWith('downstream', { anchor: { from: 1, to: 6 } });
    });

    it('never remaps a mark on a different document', () => {
        const editor = makeEditor('<p>Hello world again</p>');
        const deleted = mark({
            id: 'deleted',
            symbolId: 'del',
            anchor: { from: 1, to: 6 },
            snippetHash: hashSnippet('Hello'),
        });
        const other = mark({ id: 'other-doc', attachmentId: 'a2', anchor: { from: 7, to: 12 } });
        mocks.documentMarks.push(deleted, other);
        const { result } = renderHook(() => useMarkMutations());

        act(() => {
            result.current.accept(editor, deleted);
        });

        expect(mocks.updateDocumentMark).not.toHaveBeenCalledWith('other-doc', expect.anything());
    });

    it('refuses to re-apply a delete after accept, reject, then accept again — even when the leftover text happens to match the original', () => {
        // A realistic case this exact mechanism has to catch: deleting the first "the" of a
        // duplicate leaves a second "the" sitting at the very same anchor. A check that only
        // compares text (not whether this edit was already carried out) would wrongly treat that
        // coincidence as still anchored and delete again, destroying the surviving word.
        const editor = makeEditor('<p>the the cat</p>');
        const duplicate = mark({
            id: 'dup',
            symbolId: 'del',
            anchor: { from: 1, to: 4 },
            snippetHash: hashSnippet('the'),
        });
        const { result } = renderHook(() => useMarkMutations());

        let firstAccept!: boolean;
        act(() => {
            firstAccept = result.current.accept(editor, duplicate);
        });
        expect(firstAccept).toBe(true);
        expect(editor.state.doc.textContent).toBe('the cat');

        // `reject` only flips status — the document stays exactly as the accept left it.
        act(() => result.current.reject({ ...duplicate, status: 'accepted' }));
        expect(editor.state.doc.textContent).toBe('the cat');

        let secondAccept!: boolean;
        act(() => {
            secondAccept = result.current.accept(editor, { ...duplicate, status: 'rejected', appliedEdit: true });
        });

        expect(secondAccept).toBe(false);
        expect(editor.state.doc.textContent).toBe('the cat');
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.advisory', 'warning');
    });

    it('refuses an ambiguous text-operation mark and explains why', () => {
        const editor = makeEditor('<p>Hello recieve again</p>');
        const original = editor.getJSON();
        const spelling = mark({
            symbolId: 'sp',
            anchor: { from: 7, to: 14 },
            snippetHash: hashSnippet('recieve'),
        });
        const { result } = renderHook(() => useMarkMutations());

        let applied!: boolean;
        act(() => {
            applied = result.current.accept(editor, spelling);
        });

        expect(applied).toBe(false);
        expect(editor.getJSON()).toEqual(original);
        expect(mocks.setDocumentMarkStatus).not.toHaveBeenCalled();
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.advisory', 'warning');
    });

    it('proposes a correction without touching the document', () => {
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.propose(mark({ symbolId: 'sp' })));

        expect(mocks.setDocumentMarkStatus).toHaveBeenCalledWith('m1', 'proposed');
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.proposed', 'info');
    });

    it('rejects a mark without touching the document', () => {
        const editor = makeEditor();
        const original = editor.getHTML();
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.reject(mark({ symbolId: 'ital' })));

        expect(editor.getHTML()).toBe(original);
        expect(mocks.setDocumentMarkStatus).toHaveBeenCalledWith('m1', 'rejected');
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.rejected', 'info');
    });

    it('writes nothing when the mark is already rejected', () => {
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.reject(mark({ symbolId: 'ital', status: 'rejected' })));

        expect(mocks.setDocumentMarkStatus).not.toHaveBeenCalled();
        expect(mocks.showToast).not.toHaveBeenCalled();
    });

    it('accepts every formatting mark on the page in one action', () => {
        const editor = makeEditor();
        const italic = mark({ symbolId: 'ital', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('world') });
        const bold = mark({
            id: 'm2',
            symbolId: 'bf',
            anchor: { from: 13, to: 18 },
            snippetHash: hashSnippet('again'),
        });
        const { result } = renderHook(() => useMarkMutations());

        let applied!: number;
        act(() => {
            applied = result.current.acceptAllFormatting(editor, [italic, bold]);
        });

        expect(applied).toBe(2);
        expect(editor.getHTML()).toContain('<em>world</em>');
        expect(editor.getHTML()).toContain('<strong>again</strong>');
        expect(mocks.setDocumentMarkStatus).toHaveBeenCalledWith('m1', 'accepted');
        expect(mocks.setDocumentMarkStatus).toHaveBeenCalledWith('m2', 'accepted');
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.acceptedAll', 'success');
    });

    it('keeps the applicable marks when one in the batch is stale', () => {
        const editor = makeEditor();
        const italic = mark({ symbolId: 'ital', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('world') });
        const stale = mark({ id: 'm2', symbolId: 'bf', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('gone') });
        const { result } = renderHook(() => useMarkMutations());

        let applied!: number;
        act(() => {
            applied = result.current.acceptAllFormatting(editor, [italic, stale]);
        });

        expect(applied).toBe(1);
        expect(mocks.setDocumentMarkStatus).toHaveBeenCalledTimes(1);
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.acceptedAll', 'success');
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.refused.stale-anchor', 'warning');
    });

    it('reports when the page had nothing it could apply', () => {
        const editor = makeEditor();
        const { result } = renderHook(() => useMarkMutations());

        let applied!: number;
        act(() => {
            applied = result.current.acceptAllFormatting(editor, [mark({ symbolId: 'sp' })]);
        });

        expect(applied).toBe(0);
        expect(mocks.setDocumentMarkStatus).not.toHaveBeenCalled();
        expect(mocks.showToast).toHaveBeenCalledWith('proofMarks.apply.noneApplied', 'warning');
    });

    it('reports no saveable change when every mark in the batch was already applied', () => {
        const editor = makeEditor();
        const italic = mark({ symbolId: 'ital', anchor: { from: 7, to: 12 }, snippetHash: hashSnippet('world') });
        const { result } = renderHook(() => useMarkMutations());

        act(() => {
            result.current.acceptAllFormatting(editor, [italic]);
        });
        const once = editor.getHTML();

        let appliedAgain!: number;
        act(() => {
            appliedAgain = result.current.acceptAllFormatting(editor, [{ ...italic, status: 'accepted' }]);
        });

        expect(appliedAgain).toBe(0);
        expect(editor.getHTML()).toBe(once);
    });

    it("undoes a deleted mark's own toast correctly after a later mutation lands on top", () => {
        const markA = mark({ id: 'a', anchor: { from: 0, to: 4 } });
        const markB = mark({ id: 'b', anchor: { from: 20, to: 24 } });
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.remove(markA));
        const deleteAction = mocks.showToast.mock.calls[0]![2]!.action!;

        act(() => result.current.move(markB, { from: 30, to: 34 }, 'moved'));

        // Clicking A's own toast must restore A, not undo B's move even though B is now on top.
        act(() => deleteAction.onClick());
        expect(mocks.restoreDocumentMark).toHaveBeenCalledWith(markA);
        expect(mocks.updateDocumentMark).not.toHaveBeenCalledWith(
            'b',
            expect.objectContaining({ anchor: markB.anchor })
        );

        // B's move is still on the stack and reachable through the generic undo.
        expect(result.current.canUndo).toBe(true);
        act(() => result.current.undo());
        expect(mocks.updateDocumentMark).toHaveBeenLastCalledWith(
            'b',
            expect.objectContaining({ anchor: { from: 20, to: 24 } })
        );
        expect(result.current.canUndo).toBe(false);
    });

    it("no-ops a toast's undo once its own entry has already been undone", () => {
        const original = mark();
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.remove(original));
        const deleteAction = mocks.showToast.mock.calls[0]![2]!.action!;

        act(() => deleteAction.onClick());
        expect(mocks.restoreDocumentMark).toHaveBeenCalledTimes(1);

        mocks.restoreDocumentMark.mockClear();
        act(() => deleteAction.onClick());
        expect(mocks.restoreDocumentMark).not.toHaveBeenCalled();
    });

    it('does nothing when there is no history', () => {
        const { result } = renderHook(() => useMarkMutations());

        act(() => result.current.undo());

        expect(mocks.updateDocumentMark).not.toHaveBeenCalled();
        expect(mocks.restoreDocumentMark).not.toHaveBeenCalled();
        expect(mocks.showToast).not.toHaveBeenCalled();
    });
});
