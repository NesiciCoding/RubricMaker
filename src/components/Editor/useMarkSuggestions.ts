import { useCallback, useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { DocumentMark } from '../../types';
import { suggestionFor, type MarkSuggestion } from '../../utils/markTextOperations';

const EMPTY: Record<string, MarkSuggestion> = {};

function sameSuggestions(a: Record<string, MarkSuggestion>, b: Record<string, MarkSuggestion>): boolean {
    if (a === b) return true;
    const aKeys = Object.keys(a);
    if (aKeys.length !== Object.keys(b).length) return false;
    return aKeys.every((key) => {
        const left = a[key];
        const right = b[key];
        return left === right || JSON.stringify(left) === JSON.stringify(right);
    });
}

/**
 * The sentence each text-operation mark would carry out, derived from the live document. It is a
 * hook rather than a call inside the panel because a suggestion depends on the editor state, and
 * the panel only receives records.
 *
 * `editor` itself never changes reference once the view is ready, and a same-height edit (a
 * transpose, a same-length replace) never changes `marks`' own array reference either, so a plain
 * `useMemo` keyed on `[editor, marks]` would keep a stale suggestion — pointing at text that has
 * since moved — until something unrelated forced a re-render. Recomputing on the editor's own
 * `update` event (the doc-changed signal PM-04's rail remeasure listens for too) closes that gap.
 *
 * `marks` is often passed as a fresh array literal on every render (the panel only has the
 * convenience of `useMemo`, not a guarantee of it), so recomputing on every render this causes is
 * expected — but writing a *new* result object on every one of those renders is not: `setState`
 * only skips a render when a result is `Object.is`-equal to the last one, and a freshly built
 * object never is, however identical its contents. Comparing contents before writing breaks that
 * loop instead of chasing it with a render.
 */
export function useMarkSuggestions(
    editor: Editor | null,
    marks: readonly DocumentMark[]
): Record<string, MarkSuggestion> {
    const compute = useCallback((): Record<string, MarkSuggestion> => {
        const doc = editor?.state.doc;
        if (!doc || marks.length === 0) return EMPTY;
        const suggestions: Record<string, MarkSuggestion> = {};
        for (const mark of marks) {
            const suggestion = suggestionFor(doc, mark);
            if (suggestion) suggestions[mark.id] = suggestion;
        }
        return suggestions;
    }, [editor, marks]);

    const [suggestions, setSuggestions] = useState(compute);

    const recompute = useCallback(() => {
        setSuggestions((previous) => {
            const next = compute();
            return sameSuggestions(previous, next) ? previous : next;
        });
    }, [compute]);

    useEffect(() => {
        recompute();
    }, [recompute]);

    useEffect(() => {
        if (!editor) return;
        editor.on('update', recompute);
        return () => {
            editor.off('update', recompute);
        };
    }, [editor, recompute]);

    return suggestions;
}
