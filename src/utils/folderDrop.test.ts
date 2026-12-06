import { describe, expect, it } from 'vitest';
import type { DropResult } from '@hello-pangea/dnd';
import { FOLDER_DROP_PREFIX, FOLDER_DROP_ROOT, resolveListDrop } from './folderDrop';

function result(partial: Partial<DropResult> & { to?: { droppableId: string; index: number } | null }): DropResult {
    const { to, ...rest } = partial;
    return {
        draggableId: 'x',
        type: 'DEFAULT',
        mode: 'FLUID',
        reason: 'DROP',
        source: { droppableId: 'list', index: 2 },
        destination: to === undefined ? { droppableId: 'list', index: 2 } : to,
        combine: null,
        ...rest,
    };
}

describe('resolveListDrop', () => {
    it('files into the folder under the pointer, whatever the library thinks the destination is', () => {
        expect(resolveListDrop(result({ to: { droppableId: 'list', index: 0 } }), 'f1', 'list')).toEqual({
            kind: 'file',
            index: 2,
            folderId: 'f1',
        });
    });

    it('takes the item out of every folder when dropped on the "All" crumb', () => {
        expect(resolveListDrop(result({}), FOLDER_DROP_ROOT, 'list')).toEqual({
            kind: 'file',
            index: 2,
            folderId: undefined,
        });
        expect(
            resolveListDrop(
                result({ to: { droppableId: FOLDER_DROP_PREFIX + FOLDER_DROP_ROOT, index: 0 } }),
                null,
                'list'
            )
        ).toEqual({ kind: 'file', index: 2, folderId: undefined });
    });

    it('files through a keyboard drop on a folder droppable', () => {
        expect(
            resolveListDrop(result({ to: { droppableId: `${FOLDER_DROP_PREFIX}f2`, index: 0 } }), null, 'list')
        ).toEqual({ kind: 'file', index: 2, folderId: 'f2' });
    });

    it('ignores the pointer folder when the drag was cancelled', () => {
        expect(resolveListDrop(result({ reason: 'CANCEL', to: null }), 'f1', 'list')).toBeNull();
    });

    it('reorders within the list and ignores a drop back in place or on another list', () => {
        expect(resolveListDrop(result({ to: { droppableId: 'list', index: 0 } }), null, 'list')).toEqual({
            kind: 'reorder',
            from: 2,
            to: 0,
        });
        expect(resolveListDrop(result({}), null, 'list')).toBeNull();
        expect(resolveListDrop(result({ to: { droppableId: 'other', index: 0 } }), null, 'list')).toBeNull();
    });
});
