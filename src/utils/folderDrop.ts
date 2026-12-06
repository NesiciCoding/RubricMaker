import type { DropResult } from '@hello-pangea/dnd';

/** Droppable id prefix of a folder drop target (a folder tile or a breadcrumb crumb). */
export const FOLDER_DROP_PREFIX = 'folder-drop:';

/** The folder id the "All" crumb stands for: dropping there takes an item out of every folder. */
export const FOLDER_DROP_ROOT = '__root__';

export type ListDrop =
    | { kind: 'file'; index: number; folderId: string | undefined }
    | { kind: 'reorder'; from: number; to: number }
    | null;

function folderFromTarget(id: string): string | undefined {
    return id === FOLDER_DROP_ROOT ? undefined : id;
}

/**
 * What a drag on a folder-aware list amounts to.
 *
 * The folder under the pointer (from `useFolderDropTarget`) wins over @hello-pangea/dnd's own
 * destination, which only follows the dragged card's centre. `reason` guards Escape: a cancelled
 * drag still reports where the pointer was resting.
 */
export function resolveListDrop(result: DropResult, pointerFolderId: string | null, listId: string): ListDrop {
    const index = result.source.index;
    if (pointerFolderId && result.reason === 'DROP') {
        return { kind: 'file', index, folderId: folderFromTarget(pointerFolderId) };
    }
    const destination = result.destination;
    if (!destination) return null;
    if (destination.droppableId.startsWith(FOLDER_DROP_PREFIX)) {
        return {
            kind: 'file',
            index,
            folderId: folderFromTarget(destination.droppableId.slice(FOLDER_DROP_PREFIX.length)),
        };
    }
    if (destination.droppableId !== listId || destination.index === index) return null;
    return { kind: 'reorder', from: index, to: destination.index };
}
