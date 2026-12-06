import type { ReactNode } from 'react';

export interface FolderDropPlaceholderProps {
    /** The droppable's `provided.placeholder`. */
    placeholder: ReactNode;
    /** A table row is being dragged, so the placeholder is a `<tr>` (from `useFolderDropTarget`). */
    draggingRow: boolean;
    /** Keep the placeholder out of the layout, so a hovering card does not stretch the target. */
    hidden?: boolean;
}

/**
 * Where a folder drop target puts @hello-pangea/dnd's placeholder. The library builds it with the
 * dragged element's own tag; a dragged list-view row would put a `<tr>` straight into the tile or
 * crumb, which is invalid HTML, so a row's placeholder goes into a table that is never shown.
 */
export default function FolderDropPlaceholder({
    placeholder,
    draggingRow,
    hidden = false,
}: FolderDropPlaceholderProps) {
    if (draggingRow) {
        return (
            <table hidden>
                <tbody>{placeholder}</tbody>
            </table>
        );
    }
    return hidden ? <span hidden>{placeholder}</span> : <>{placeholder}</>;
}
